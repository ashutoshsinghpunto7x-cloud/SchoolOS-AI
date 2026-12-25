import { Teacher } from '../teachers/teacher.model';
import { LeaveRequest } from '../leave-requests/leave-request.model';
import { Timetable } from '../timetable/timetable.model';
import { PeriodSlot } from '../timetable/timetable.period.model';
import { TimetableSubstitute } from '../timetable/timetable.substitute.model';
import { StaffAttendanceRecord } from '../staff-attendance/staff-attendance.model';
import { Employee } from '../employees/employee.model';
import { attendanceRepository } from '../attendance/attendance.repository';
import { AuthContext } from '../../lib/auth-context';
import { loadSubstituteDay } from '../timetable/substitute-day';
import { isNonSchoolDay } from '../attendance/attendance-reminder.job';
import { classKey } from '../timetable/substitute-ranking';
import { extractQueryParams, escapeRegex, dayOfWeekFor, addDaysISO } from './query-params';

// ── Teachers & staff: leave, timetable, free periods, substitutes, late ──────

async function resolveDate(ctx: AuthContext, message: string, fallback?: 'today' | 'tomorrow') {
  const p = await extractQueryParams(message, ctx);
  const today = attendanceRepository.todayString();
  const date = p.date ?? (fallback === 'tomorrow' ? addDaysISO(today, 1) : today);
  return { p, date };
}

async function getTeachersOnLeave(ctx: AuthContext, message = '') {
  const { date } = await resolveDate(ctx, message);
  const today = attendanceRepository.todayString();
  // Without an explicit date, show today AND tomorrow so "who is on leave" is never silently half-answered.
  // A question that says "today" gets today only: with two days in the data the reply has mislabelled tomorrow as today.
  const saysToday = date === today && /\btoday\b|\baaj\b|आज/i.test(message);
  const dates = saysToday ? [today] : message && date !== today ? [date] : [today, addDaysISO(today, 1)];
  const out = [];
  for (const d of dates) {
    const leaves = await LeaveRequest.find({
      schoolId: ctx.schoolId, status: 'approved', dateFrom: { $lte: d }, dateTo: { $gte: d },
    }).select('teacherName leaveType dateFrom dateTo reason').lean<{ teacherName: string; leaveType: string; dateFrom: string; dateTo: string; reason: string }[]>();
    out.push({
      date: d,
      day: d === today ? 'today' : d === addDaysISO(today, 1) ? 'tomorrow' : 'the date asked about',
      onLeave: leaves.map((l) => ({
        name: l.teacherName, type: l.leaveType === 'half_day' ? 'half day' : 'full day',
        from: l.dateFrom, to: l.dateTo, reason: l.reason,
      })),
    });
  }
  return { days: out };
}

async function getPendingLeaves(ctx: AuthContext) {
  const pending = await LeaveRequest.find({ schoolId: ctx.schoolId, status: 'pending' })
    .sort({ createdAt: 1 }).limit(40)
    .lean<{ teacherName: string; leaveType: string; dateFrom: string; dateTo: string; reason: string; createdAt: Date }[]>();
  return {
    pendingCount: pending.length,
    requests: pending.map((l) => ({
      teacher: l.teacherName, type: l.leaveType === 'half_day' ? 'half day' : 'full day',
      from: l.dateFrom, to: l.dateTo, reason: l.reason, requestedOn: l.createdAt.toISOString().slice(0, 10),
    })),
  };
}

// ── Timetable-based answers ──────────────────────────────────────────────────

interface Slot { _id: unknown; name: string; orderIndex: number; startTime: string; endTime: string; isBreak: boolean }

async function loadSchedule(ctx: AuthContext) {
  const [slots, tables] = await Promise.all([
    PeriodSlot.find({ schoolId: ctx.schoolId, isDeleted: false }).sort({ orderIndex: 1 }).lean<Slot[]>(),
    Timetable.find({ schoolId: ctx.schoolId, isDeleted: false, status: 'published' })
      .select('class section entries').lean<{ class: string; section: string; entries: { dayOfWeek: number; slotId: string; subjectName: string; teacherName?: string; teacherId?: string }[] }[]>(),
  ]);
  return { slots: slots.filter((s) => !s.isBreak), tables };
}

async function getTeacherSchedule(ctx: AuthContext, message = '') {
  const { p, date } = await resolveDate(ctx, message);
  // The extractor sometimes files a staff name under studentName; a real Teacher match settles it.
  const name = p.teacherName ?? p.studentName;
  if (!name) return { found: false, note: "No teacher name was found in the question." };
  const dow = dayOfWeekFor(date);
  const { slots, tables } = await loadSchedule(ctx);
  const words = name.split(/\s+/).filter(Boolean).slice(0, 4);

  const teachers = await Teacher.find({ schoolId: ctx.schoolId, isDeleted: false, $and: words.map((w) => ({ fullName: new RegExp(escapeRegex(w), 'i') })) })
    .select('fullName').limit(3).lean<{ fullName: string }[]>();
  if (!teachers.length) return { found: false, note: `No teacher matching "${name}" was found.` };
  const t = teachers[0];

  const busy = new Map<string, string>();
  for (const tt of tables) {
    for (const e of tt.entries) {
      if (e.dayOfWeek === dow && e.teacherName && e.teacherName.toLowerCase() === t.fullName.toLowerCase()) {
        busy.set(e.slotId, `${e.subjectName} — Class ${tt.class}-${tt.section}`);
      }
    }
  }
  const periods = slots.map((s) => ({
    period: s.name, time: `${s.startTime}-${s.endTime}`, teaching: busy.get(String(s._id)) ?? null,
  }));
  return {
    found: true, teacher: t.fullName, date, isSchoolDay: dow !== 0,
    otherMatches: teachers.slice(1).map((x) => x.fullName),
    periodsTeaching: periods.filter((x) => x.teaching).length,
    freePeriods: periods.filter((x) => !x.teaching).map((x) => `${x.period} (${x.time})`),
    schedule: periods,
  };
}

async function getFreeTeachers(ctx: AuthContext, message = '') {
  const { p, date } = await resolveDate(ctx, message);
  const dow = dayOfWeekFor(date);
  const { slots, tables } = await loadSchedule(ctx);
  const slot = p.period ? slots[p.period - 1] : undefined;
  if (!slot) return { found: false, note: `Period ${p.period ?? '?'} does not exist. This school has ${slots.length} periods.` };

  const [teachers, leaves] = await Promise.all([
    Teacher.find({ schoolId: ctx.schoolId, isDeleted: false, employmentStatus: 'active' }).select('fullName subjects').lean<{ fullName: string; subjects?: string[] }[]>(),
    LeaveRequest.find({ schoolId: ctx.schoolId, status: 'approved', dateFrom: { $lte: date }, dateTo: { $gte: date } }).select('teacherName').lean<{ teacherName: string }[]>(),
  ]);
  const busy = new Set<string>();
  for (const tt of tables) {
    for (const e of tt.entries) {
      if (e.dayOfWeek === dow && String(e.slotId) === String(slot._id) && e.teacherName) busy.add(e.teacherName.toLowerCase());
    }
  }
  const away = new Set(leaves.map((l) => l.teacherName.toLowerCase()));
  const free = teachers.filter((t) => !busy.has(t.fullName.toLowerCase()) && !away.has(t.fullName.toLowerCase()));
  return {
    found: true, date, period: slot.name, time: `${slot.startTime}-${slot.endTime}`,
    freeCount: free.length,
    freeTeachers: free.slice(0, 60).map((t) => ({ name: t.fullName, subjects: t.subjects ?? [] })),
    note: 'Teachers on approved leave are excluded.',
  };
}

async function getSubstituteLeaderboard(ctx: AuthContext) {
  const since = new Date(Date.now() - 30 * 86400000);
  const agg = await TimetableSubstitute.aggregate<{ _id: string; periods: number }>([
    { $match: { schoolId: ctx.schoolId, isDeleted: false, status: 'active', date: { $gte: since } } },
    { $group: { _id: '$substituteTeacherName', periods: { $sum: 1 } } },
    { $sort: { periods: -1 } },
    { $limit: 15 },
  ]);
  return {
    windowDays: 30,
    totalSubstitutePeriods: agg.reduce((s, a) => s + a.periods, 0),
    teachers: agg.map((a) => ({ name: a._id, substitutePeriods: a.periods })),
  };
}

/** Periods whose teacher is on leave / absent on a day, with who covers each
 *  (or nobody yet) — "who needs a substitute today", "who is covering 8B". */
async function getSubstitutionsToday(ctx: AuthContext, message = '') {
  const { p, date } = await resolveDate(ctx, message);
  const [day, closed, slots] = await Promise.all([
    loadSubstituteDay(ctx.schoolId, date),
    isNonSchoolDay(ctx.schoolId, date),
    PeriodSlot.find({ schoolId: ctx.schoolId, isDeleted: false }).select('name orderIndex').lean<{ _id: unknown; name: string; orderIndex: number }[]>(),
  ]);
  const slotName = new Map(slots.map((s) => [String(s._id), s]));
  const want = p.className ? classKey(p.className, p.section ?? '') : null;
  const inScope = (c: string, s: string) => !want || classKey(c, s) === want || (!p.section && classKey(c) === classKey(p.className!));
  const active = day.substitutes.filter((s) => s.status === 'active' && !s.isDeleted);
  const coverBy = new Map(active.map((s) => [`${classKey(s.class, s.section)}|${s.slotId}`, s.substituteTeacherName]));
  const order = (id: string) => slotName.get(id)?.orderIndex ?? 99;

  const periods = day.periods
    .filter((x) => day.absent.has(x.teacherId) && inScope(x.class, x.section))
    .sort((a, b) => order(a.slotId) - order(b.slotId) || a.class.localeCompare(b.class))
    .map((x) => ({
      period: slotName.get(x.slotId)?.name ?? 'Period',
      class: `${x.class}-${x.section}`,
      subject: x.subjectName,
      teacher: day.absent.get(x.teacherId)!.teacherName,
      reason: day.absent.get(x.teacherId)!.reason === 'leave' ? 'on leave' : 'absent',
      substitute: coverBy.get(`${classKey(x.class, x.section)}|${x.slotId}`) ?? null,
    }));
  // Substitutions entered for periods not tied to an absent teacher still answer "who is covering 8B".
  const extra = active
    .filter((s) => inScope(s.class, s.section) && !periods.some((x) => x.class === `${s.class}-${s.section}` && x.substitute === s.substituteTeacherName))
    .map((s) => ({ period: slotName.get(s.slotId)?.name ?? 'Period', class: `${s.class}-${s.section}`, subject: s.subjectName, teacher: s.originalTeacherName ?? '—', reason: 'substitution', substitute: s.substituteTeacherName }));
  const all = [...periods, ...extra];
  return {
    date, isSchoolDay: !closed,
    scope: want ? `Class ${p.className}${p.section ? `-${p.section}` : ''}` : 'whole school',
    teachersAway: [...day.absent.values()].map((a) => ({ name: a.teacherName, reason: a.reason === 'leave' ? 'on leave' : 'absent' })),
    periodsNeedingCover: all.length,
    uncovered: all.filter((x) => !x.substitute).length,
    periods: all.slice(0, 60),
  };
}

async function getLateStaff(ctx: AuthContext, message = '') {
  const { date } = await resolveDate(ctx, message);
  const records = await StaffAttendanceRecord.find({ schoolId: ctx.schoolId, date, status: 'late' })
    .select('employeeId checkIn').lean<{ employeeId: string; checkIn?: { time: Date } }[]>();
  const emps = records.length
    ? await Employee.find({ schoolId: ctx.schoolId, employeeId: { $in: records.map((r) => r.employeeId) } })
        .select('employeeId fullName').lean<{ employeeId: string; fullName: string }[]>()
    : [];
  const name = new Map(emps.map((e) => [e.employeeId, e.fullName]));
  return {
    date,
    lateCount: records.length,
    staff: records.map((r) => ({
      name: name.get(r.employeeId) ?? r.employeeId,
      checkedInAt: r.checkIn?.time ? r.checkIn.time.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }) : null,
    })),
  };
}

export const staffAssistantData = {
  getTeachersOnLeave, getPendingLeaves, getTeacherSchedule, getFreeTeachers, getSubstituteLeaderboard, getLateStaff, getSubstitutionsToday,
};
