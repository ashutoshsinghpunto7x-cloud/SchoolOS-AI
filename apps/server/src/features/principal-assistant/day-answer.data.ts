// ── Answering a question about a particular day, straight from the records ───
// No model: every figure is counted here, and the reply always names the day it
// counted, so one day's numbers can never pass as another's.

import { Attendance } from '../attendance/attendance.model';
import { attendanceRepository } from '../attendance/attendance.repository';
import { isNonSchoolDay } from '../attendance/attendance-reminder.job';
import { LeaveRequest } from '../leave-requests/leave-request.model';
import { StaffAttendanceRecord } from '../staff-attendance/staff-attendance.model';
import { Student } from '../students/student.model';
import { Teacher } from '../teachers/teacher.model';
import { Employee } from '../employees/employee.model';
import { FeePayment } from '../fees/fee.payment.model';
import { classNameVariants } from '../../lib/class-name';
import { AuthContext } from '../../lib/auth-context';
import { shiftDays } from './date-range';
import { escapeRegex } from './query-params';
import { readDayQuestion, type DayQuestion } from './day-question';
import { readSlots } from './nlu/slots';
import { paymentsOf } from './pending-fees.data';

const MAX_NAMES = 40;
const PRESENT_LIKE = ['present', 'late', 'half_day'];

interface Row { studentId: string; class: string; section: string; status: string; date: string }

const pct = (a: number, b: number) => Math.round((a / b) * 1000) / 10;
export const byClass = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function dayName(date: string, today: string, hindi: boolean): string {
  const d = new Date(`${date}T12:00:00Z`).toLocaleDateString(hindi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const word = date === today ? (hindi ? 'आज' : 'today')
    : date === shiftDays(today, -1) ? (hindi ? 'कल' : 'yesterday')
      : date === shiftDays(today, -2) ? (hindi ? 'परसों' : 'day before yesterday')
        : date === shiftDays(today, 1) ? (hindi ? 'कल' : 'tomorrow') : null;
  if (word) return `${word} (${d})`;
  const week = new Date(`${date}T12:00:00Z`).toLocaleDateString(hindi ? 'hi-IN' : 'en-IN', { weekday: 'long', timeZone: 'UTC' });
  return `${week}, ${d}`;
}

/** The day or days asked about, in words. */
export function spanName(q: Pick<DayQuestion, 'when'>, today: string, hindi: boolean): string {
  if (q.when.kind === 'day') return dayName(q.when.date, today, hindi);
  const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(hindi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${q.when.label[hindi ? 'hi' : 'en']} (${short(q.when.from)} – ${short(q.when.to)})`;
}

export const dates = (q: Pick<DayQuestion, 'when'>) => (q.when.kind === 'day' ? { from: q.when.date, to: q.when.date } : { from: q.when.from, to: q.when.to });

export const list = (names: string[], hindi: boolean) => {
  const more = names.length - MAX_NAMES;
  return [...names.slice(0, MAX_NAMES).map((n) => `- ${n}`), ...(more > 0 ? [hindi ? `…और ${more} और।` : `…and ${more} more.`] : [])].join('\n');
};

/** Nothing was recorded: say why when it is known, and never call that "0 absent". */
async function nothingMarked(ctx: AuthContext, q: DayQuestion, today: string, hindi: boolean, classText: string): Promise<string> {
  const span = spanName(q, today, hindi);
  if (q.when.kind === 'range') {
    return hindi ? `${span} में${classText} कोई उपस्थिति दर्ज नहीं हुई है।` : `No attendance is recorded${classText} for ${span}.`;
  }
  const closed = await isNonSchoolDay(ctx.schoolId, q.when.date).catch(() => false);
  const last = await Attendance.findOne({ schoolId: ctx.schoolId, isDeleted: false, date: { $lt: q.when.date } }).sort({ date: -1 }).select('date').lean<{ date: string }>();
  const hint = last ? (hindi ? ` उससे पहले आख़िरी दर्ज दिन ${dayName(last.date, today, true)} है — चाहें तो वह पूछें।`
    : ` The last day with attendance before it is ${dayName(last.date, today, false)} — ask me for that if you like.`) : '';
  const why = closed ? (hindi ? ' उस दिन छुट्टी थी।' : ' It was a holiday.') : '';
  return (hindi ? `${span} को${classText} उपस्थिति दर्ज नहीं हुई थी।` : `No attendance was marked${classText} for ${span}.`) + why + hint;
}

async function studentPart(ctx: AuthContext, q: DayQuestion, today: string, hindi: boolean): Promise<string> {
  const { from, to } = dates(q);
  const query: Record<string, unknown> = { schoolId: ctx.schoolId, isDeleted: false, date: { $gte: from, $lte: to } };
  if (q.className) query.class = { $in: classNameVariants(q.className) };
  if (q.section) query.section = q.section;
  if (q.gender) {
    const ids = (await Student.find({ schoolId: ctx.schoolId, gender: q.gender }).select('_id').lean()).map((s) => String(s._id));
    if (!ids.length) return hindi ? 'छात्रों के रिकॉर्ड में लिंग दर्ज नहीं है, इसलिए लड़के-लड़कियाँ अलग नहीं गिन सकता।' : "Gender isn't recorded for students, so I can't count girls and boys separately.";
    query.studentId = { $in: ids };
  }
  const rows = await Attendance.find(query).select('studentId class section status date').limit(200000).lean<Row[]>();
  const classText = q.className ? (hindi ? ` कक्षा ${q.className}${q.section ?? ''} की` : ` for class ${q.className}${q.section ?? ''}`) : '';
  if (q.ask === 'unmarked') return unmarkedPart(ctx, q, today, hindi, rows);
  if (!rows.length) return nothingMarked(ctx, q, today, hindi, classText);

  const span = spanName(q, today, hindi);
  const kids = q.gender === 'female' ? (hindi ? ' (लड़कियाँ)' : ' (girls)') : q.gender === 'male' ? (hindi ? ' (लड़के)' : ' (boys)') : '';
  const inClass = (q.className ? (hindi ? ` कक्षा ${q.className}${q.section ?? ''} के` : ` in class ${q.className}${q.section ?? ''}`) : '') + kids;
  const present = rows.filter((r) => PRESENT_LIKE.includes(r.status)).length;
  const absent = rows.filter((r) => r.status === 'absent').length;
  const leave = rows.filter((r) => r.status === 'leave_approved').length;
  const leaveText = leave ? (hindi ? `, ${leave} स्वीकृत छुट्टी पर` : `, ${leave} on approved leave`) : '';

  const classes = new Map<string, { present: number; total: number }>();
  for (const r of rows) {
    const e = classes.get(`${r.class}-${r.section}`) ?? { present: 0, total: 0 };
    e.total += 1;
    if (PRESENT_LIKE.includes(r.status)) e.present += 1;
    classes.set(`${r.class}-${r.section}`, e);
  }
  const rated = [...classes].map(([name, e]) => ({ name, rate: pct(e.present, e.total) })).sort((a, b) => byClass(a.name, b.name));

  if (q.ask === 'lowest' || q.ask === 'highest') {
    const rate = (q.ask === 'lowest' ? Math.min : Math.max)(...rated.map((c) => c.rate));
    const names = rated.filter((c) => c.rate === rate).map((c) => c.name).join(', ');
    return hindi
      ? `${span} को सबसे ${q.ask === 'lowest' ? 'कम' : 'अधिक'} उपस्थिति कक्षा ${names} की थी: ${rate}%।`
      : `${q.ask === 'lowest' ? 'Lowest' : 'Highest'} attendance for ${span}: class ${names}, ${rate}%.`;
  }

  if (q.ask === 'names' || q.ask === 'late' || q.ask === 'present_names') {
    const wanted = q.ask === 'late' ? ['late'] : q.ask === 'present_names' ? PRESENT_LIKE : ['absent'];
    const counted = new Map<string, number>();
    for (const r of rows.filter((x) => wanted.includes(x.status))) counted.set(r.studentId, (counted.get(r.studentId) ?? 0) + 1);
    const word = q.ask === 'present_names' ? (hindi ? 'आए' : 'came') : q.ask === 'late' ? (hindi ? 'देर से आए' : 'came late') : (hindi ? 'अनुपस्थित रहे' : counted.size === 1 ? 'was absent' : 'were absent');
    if (!counted.size) return hindi ? `${span} को${inClass} कोई छात्र ${q.ask === 'late' ? 'देर से नहीं आया' : q.ask === 'present_names' ? 'उपस्थित नहीं था' : 'अनुपस्थित नहीं था'}।` : `${cap(span)}: no students${inClass} ${q.ask === 'late' ? 'came late' : q.ask === 'present_names' ? 'were present' : 'were absent'}.`;
    const students = await Student.find({ _id: { $in: [...counted.keys()] }, schoolId: ctx.schoolId }).select('fullName class section').lean<{ _id: unknown; fullName: string; class: string; section: string }[]>();
    const known = new Map(students.map((s) => [String(s._id), s]));
    const lines = [...counted]
      .map(([id, days]) => ({ s: known.get(id), days }))
      .sort((a, b) => b.days - a.days || byClass(`${a.s?.class}${a.s?.section}${a.s?.fullName}`, `${b.s?.class}${b.s?.section}${b.s?.fullName}`))
      .map(({ s, days }) => `${s?.fullName ?? (hindi ? 'अज्ञात' : 'Unknown')} (${s ? `${s.class}-${s.section}` : '—'})${q.when.kind === 'range' ? (hindi ? ` — ${days} दिन` : ` — ${days} day${days === 1 ? '' : 's'}`) : ''}`);
    return `${hindi ? `${span} को${inClass} ${counted.size} छात्र ${word}:` : `${cap(span)}: ${counted.size} ${counted.size === 1 ? 'student' : 'students'}${inClass} ${word}.`}\n${list(lines, hindi)}`;
  }

  if (q.when.kind === 'range') {
    const days = new Set(rows.map((r) => r.date)).size;
    const head = hindi
      ? `${span}:${inClass} ${days} दर्ज दिनों में उपस्थिति ${pct(present, rows.length)}% रही — ${present} उपस्थित और ${absent} अनुपस्थित (छात्र-दिवस)${leaveText}।`
      : `${cap(span)}${inClass}: ${pct(present, rows.length)}% attendance over ${days} marked days — ${present} present and ${absent} absent student-days${leaveText}.`;
    return q.className || rated.length < 2 ? head : `${head}\n${list(rated.map((c) => `${c.name}: ${c.rate}%`), hindi)}`;
  }

  const total = rows.length;
  if (q.ask === 'absent') {
    const who = absent === 0 ? 'कोई बच्चा अनुपस्थित नहीं था' : absent === 1 ? '1 बच्चा अनुपस्थित था' : `${absent} बच्चे अनुपस्थित थे`;
    return hindi ? `${span} को${inClass} ${who} (${total} में से ${present} उपस्थित${leaveText})।`
      : `${cap(span)}: ${absent || 'no'} ${absent === 1 ? 'student was' : 'students were'} absent${inClass} (${present} of ${total} present${leaveText}).`;
  }
  if (q.ask === 'present') {
    return hindi ? `${span} को${inClass} ${total} में से ${present} बच्चे उपस्थित थे (${absent} अनुपस्थित${leaveText})।`
      : `${cap(span)}: ${present} of ${total} students were present${inClass} (${absent} absent${leaveText}).`;
  }
  return hindi ? `${span} को${inClass} छात्र उपस्थिति ${pct(present, total)}% थी: ${present} उपस्थित, ${absent} अनुपस्थित${leaveText}।`
    : `Student attendance${inClass} for ${span}: ${pct(present, total)}% — ${present} present, ${absent} absent${leaveText}.`;
}

/** Which classes left a day's register empty. */
async function unmarkedPart(ctx: AuthContext, q: DayQuestion, today: string, hindi: boolean, rows: Row[]): Promise<string> {
  const span = spanName(q, today, hindi);
  if (q.when.kind === 'range') return hindi ? 'दर्ज न हुई कक्षाएँ मैं एक दिन के लिए बता सकता हूँ — तारीख बताइए।' : 'I can list unmarked classes for one day at a time — which day?';
  const marked = new Set(rows.map((r) => `${r.class}-${r.section}`));
  const students = await Student.find({ schoolId: ctx.schoolId, isDeleted: false, admissionStatus: 'active' }).select('class section').lean<{ class: string; section: string }[]>();
  const missing = [...new Set(students.map((s) => `${s.class}-${s.section}`))].filter((c) => !marked.has(c)).sort(byClass);
  if (!missing.length) return hindi ? `${span} को सभी कक्षाओं की उपस्थिति दर्ज हुई थी।` : `Every class had attendance marked for ${span}.`;
  return `${hindi ? `${span} को इन ${missing.length} कक्षाओं की उपस्थिति दर्ज नहीं हुई:` : `${missing.length} classes have no attendance for ${span}:`} ${missing.join(', ')}`;
}

/** Teachers (or all staff) from the check-in records. */
async function staffPart(ctx: AuthContext, q: DayQuestion, today: string, hindi: boolean, teachersOnly: boolean): Promise<string> {
  const { from, to } = dates(q);
  const span = spanName(q, today, hindi);
  const find = (model: typeof Teacher | typeof Employee) =>
    (model as typeof Teacher).find({ schoolId: ctx.schoolId, isDeleted: false }).select('fullName employeeId').lean<{ fullName: string; employeeId: string }[]>();
  // Not every teacher has an HR record, so "staff" is both lists together.
  const people = teachersOnly ? await find(Teacher) : [...await find(Teacher), ...await find(Employee)];
  const names = new Map(people.map((p) => [p.employeeId, p.fullName]));
  const records = await StaffAttendanceRecord.find({ schoolId: ctx.schoolId, date: { $gte: from, $lte: to }, ...(teachersOnly ? { employeeId: { $in: [...names.keys()] } } : {}) })
    .select('employeeId status date checkIn.time').lean<{ employeeId: string; status: string; date: string; checkIn?: { time?: Date } }[]>();
  const noun = teachersOnly ? (hindi ? 'शिक्षक' : 'teachers') : (hindi ? 'कर्मचारी' : 'staff');
  if (!records.length) {
    return hindi ? `${span} को किसी ${noun} की हाज़िरी दर्ज नहीं है, इसलिए कौन नहीं आया यह नहीं कहा जा सकता।`
      : `${cap(span)}: no ${noun} check-ins are recorded, so I can't say who was absent.`;
  }
  const late = records.filter((r) => r.status === 'late');
  const came = records.filter((r) => PRESENT_LIKE.includes(r.status));

  if (q.when.kind === 'range' && ['names', 'absent', 'summary', 'percent', 'present', 'present_names'].includes(q.ask)) {
    return staffRange(q, today, hindi, names, records, noun);
  }
  if (q.ask === 'late' || q.when.kind === 'range') {
    if (!late.length) return hindi ? `${span} को कोई ${noun} देर से नहीं आया।` : `${cap(span)}: no ${noun} came late.`;
    const counted = new Map<string, number>();
    for (const r of late) counted.set(r.employeeId, (counted.get(r.employeeId) ?? 0) + 1);
    const lines = [...counted].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${names.get(id) ?? id}${q.when.kind === 'range' ? ` — ${n}×` : ` — ${clock(late.find((r) => r.employeeId === id)?.checkIn?.time)}`}`.replace(/ — $/, ''));
    return `${hindi ? `${span}: ${counted.size} ${noun} देर से आए:` : `${cap(span)}: ${counted.size} ${noun} came late.`}\n${list(lines, hindi)}`;
  }

  const arrived = new Set(came.map((r) => r.employeeId));
  const away = [...names].filter(([id]) => !arrived.has(id)).map(([, n]) => n).sort();
  const total = Math.max(names.size, arrived.size);
  const head = hindi ? `${span} को ${total} में से ${arrived.size} ${noun} आए, ${away.length} का चेक-इन नहीं था${late.length ? ` (${late.length} देर से आए)` : ''}।`
    : `${cap(span)}: ${arrived.size} of ${total} ${noun} checked in; ${away.length} did not${late.length ? ` (${late.length} came late)` : ''}.`;
  if (q.ask === 'present_names') {
    const came = [...names].filter(([id]) => arrived.has(id)).map(([id, n]) => `${n}${late.some((r) => r.employeeId === id) ? (hindi ? ' — देर से' : ' — late') : ''}`).sort();
    return `${hindi ? `${span}: ये ${came.length} ${noun} आए:` : `${cap(span)}: these ${came.length} ${noun} came:`}\n${list(came, hindi)}`;
  }
  if (q.ask !== 'names' && q.ask !== 'absent') return head;
  if (!away.length) return hindi ? `${span}: सभी ${total} ${noun} आए थे, कोई अनुपस्थित नहीं था।` : `${cap(span)}: all ${total} ${noun} came; nobody was absent.`;
  // A bare name does not say why it is listed: give the reason next to it, or say that none was given.
  const leaves = await LeaveRequest.find({ schoolId: ctx.schoolId, status: { $in: ['approved', 'pending'] }, dateFrom: { $lte: to }, dateTo: { $gte: from } })
    .select('teacherName status reason').lean<{ teacherName: string; status: string; reason?: string }[]>();
  const lines = away.map((n) => {
    const leave = leaves.find((l) => l.teacherName.trim().toLowerCase() === n.trim().toLowerCase());
    if (!leave) return `${n} — ${hindi ? 'छुट्टी की अर्ज़ी नहीं है' : 'no leave request'}`;
    const kind = leave.status === 'approved' ? (hindi ? 'स्वीकृत छुट्टी' : 'approved leave') : (hindi ? 'छुट्टी की अर्ज़ी अभी स्वीकृत नहीं' : 'leave asked for, not yet approved');
    return `${n} — ${kind}${leave.reason ? ` (${leave.reason})` : ''}`;
  });
  const title = hindi ? `${span}: ${total} में से ${away.length} ${noun} नहीं आए (चेक-इन दर्ज नहीं):`
    : `${cap(span)}: ${away.length} of ${total} ${noun} did not come (no check-in recorded):`;
  return `${title}\n${list(lines, hindi)}`;
}

const clock = (d?: Date | null): string => (d ? new Date(d).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }) : '');

/** Staff over a week or a month: how many days each person missed, out of the days anyone checked in. */
function staffRange(q: DayQuestion, today: string, hindi: boolean, names: Map<string, string>, records: { employeeId: string; status: string; date: string }[], noun: string): string {
  const came = records.filter((r) => PRESENT_LIKE.includes(r.status));
  const days = new Set(came.map((r) => r.date)).size;
  const byPerson = new Map<string, Set<string>>();
  for (const r of came) byPerson.set(r.employeeId, (byPerson.get(r.employeeId) ?? new Set()).add(r.date));
  const missed = [...names].map(([id, n]) => ({ n, missed: days - (byPerson.get(id)?.size ?? 0) })).filter((x) => x.missed > 0)
    .sort((a, b) => b.missed - a.missed || a.n.localeCompare(b.n));
  const span = spanName(q, today, hindi);
  if (!missed.length) return hindi ? `${span}: सभी ${noun} हर दिन आए (${days} दर्ज दिन)।` : `${cap(span)}: all ${noun} came every day (${days} days recorded).`;
  return `${hindi ? `${span}: ${days} दर्ज दिनों में ${missed.length} ${noun} कम से कम एक दिन नहीं आए:` : `${cap(span)}: over ${days} recorded days, ${missed.length} ${missed.length === 1 ? noun.replace(/s$/, '') : noun} missed at least one:`}\n${list(missed.map((x) => `${x.n} — ${hindi ? `${x.missed} दिन नहीं आए` : `${x.missed} day${x.missed === 1 ? '' : 's'} missed`}`), hindi)}`;
}

async function feePart(ctx: AuthContext, q: DayQuestion, today: string, hindi: boolean): Promise<string> {
  const { from, to } = dates(q);
  // The school's days run on Indian time.
  const rows = await FeePayment.find({
    schoolId: ctx.schoolId, isDeleted: false,
    paymentDate: { $gte: new Date(`${from}T00:00:00+05:30`), $lte: new Date(`${to}T23:59:59.999+05:30`) }, ...await paymentsOf(ctx, q),
  }).select('amount studentId paymentMode').lean<{ amount: number; studentId: string; paymentMode?: string }[]>();
  const room = q.className ? (hindi ? `, कक्षा ${q.className}${q.section ?? ''}` : `, class ${q.className}${q.section ?? ''}`) : '';
  const span = `${spanName(q, today, hindi)}${room}`;
  const total = `₹${Math.round(rows.reduce((sum, r) => sum + r.amount, 0)).toLocaleString('en-IN')}`;
  if (q.ask === 'payers') {
    if (!rows.length) return hindi ? `${span}: किसी ने फीस जमा नहीं की।` : `${cap(span)}: nobody paid fees.`;
    const students = await Student.find({ _id: { $in: [...new Set(rows.map((r) => r.studentId))].filter((id) => /^[a-f\d]{24}$/i.test(id)) }, schoolId: ctx.schoolId })
      .select('fullName class section').lean<{ _id: unknown; fullName: string; class: string; section: string }[]>();
    const known = new Map(students.map((s) => [String(s._id), s]));
    const paid = new Map<string, number>();
    for (const r of rows) paid.set(r.studentId, (paid.get(r.studentId) ?? 0) + r.amount);
    const lines = [...paid].sort((a, b) => b[1] - a[1]).map(([id, amount]) => {
      const s = known.get(id);
      return `${s ? `${s.fullName} (${s.class}-${s.section})` : (hindi ? 'अज्ञात छात्र' : 'Unknown student')} — ₹${Math.round(amount).toLocaleString('en-IN')}`;
    });
    return `${hindi ? `${span}: ${paid.size} ${paid.size === 1 ? 'छात्र' : 'छात्रों'} ने फीस जमा की, कुल ${total}:` : `${cap(span)}: ${paid.size} ${paid.size === 1 ? 'student' : 'students'} paid fees, ${total} in all:`}\n${list(lines, hindi)}`;
  }
  return hindi ? `${span}: ${total} फीस जमा हुई (${rows.length} भुगतान)।` : `Fees collected — ${span}: ${total} (${rows.length} ${rows.length === 1 ? 'payment' : 'payments'}).`;
}

/** One named teacher on one day. Null when the name fits nobody, or more than one. */
/** "Was Rahul Verma absent yesterday": a full name with no "sir", when it is a teacher's and no pupil's. */
export async function readTeacherDay(ctx: AuthContext, message: string): Promise<DayQuestion | null> {
  const today = attendanceRepository.todayString();
  const [name, another] = readSlots(message, today).nameCandidates;
  if (!name || another || name.honorific) return null;
  const q = readDayQuestion(message.replace(name.text, `${name.text} sir`), today, { topic: null, when: null });
  if (!q?.person) return null;
  const words = name.text.split(/\s+/).filter(Boolean).map((w) => ({ fullName: new RegExp(`(^|\\s)${escapeRegex(w)}`, 'i') }));
  const [teachers, pupil] = await Promise.all([
    Teacher.countDocuments({ schoolId: ctx.schoolId, isDeleted: false, $and: words }), Student.exists({ schoolId: ctx.schoolId, isDeleted: false, $and: words }),
  ]);
  return teachers === 1 && !pupil ? q : null;
}

async function teacherPart(ctx: AuthContext, q: DayQuestion, today: string, hindi: boolean): Promise<string | null> {
  if (q.when.kind !== 'day') return null;
  const words = q.person!.split(/\s+/).filter(Boolean).map((w) => new RegExp(`(^|\\s)${escapeRegex(w)}`, 'i'));
  const found = await Teacher.find({ schoolId: ctx.schoolId, isDeleted: false, $and: words.map((w) => ({ fullName: w })) })
    .select('fullName employeeId').lean<{ fullName: string; employeeId: string }[]>();
  if (found.length !== 1) return null;
  const record = await StaffAttendanceRecord.findOne({ schoolId: ctx.schoolId, employeeId: found[0].employeeId, date: q.when.date }).select('status').lean<{ status: string }>();
  const span = spanName(q, today, hindi);
  const state = !record ? (hindi ? 'का चेक-इन दर्ज नहीं है' : 'has no check-in')
    : record.status === 'late' ? (hindi ? 'देर से आए थे' : 'came late')
      : record.status === 'absent' ? (hindi ? 'अनुपस्थित थे' : 'was absent') : (hindi ? 'आए थे' : 'was present');
  const line = hindi ? `${span}: ${found[0].fullName} ${state}।` : `${cap(span)}: ${found[0].fullName} ${state}.`;
  if (record && record.status !== 'absent') return line;
  const leaves = await LeaveRequest.find({ schoolId: ctx.schoolId, status: { $in: ['approved', 'pending'] }, dateFrom: { $lte: q.when.date }, dateTo: { $gte: q.when.date } })
    .select('teacherName status reason').lean<{ teacherName: string; status: string; reason?: string }[]>();
  const leave = leaves.find((l) => l.teacherName.trim().toLowerCase() === found[0].fullName.trim().toLowerCase());
  const why = !leave ? (hindi ? 'छुट्टी की अर्ज़ी दर्ज नहीं है' : 'No leave request is recorded')
    : `${leave.status === 'approved' ? (hindi ? 'स्वीकृत छुट्टी' : 'Approved leave') : (hindi ? 'छुट्टी की अर्ज़ी अभी स्वीकृत नहीं' : 'Leave asked for, not yet approved')}${leave.reason ? ` (${leave.reason})` : ''}`;
  return `${line} ${why}${hindi ? '।' : '.'}`;
}

export async function answerDayQuestion(ctx: AuthContext, q: DayQuestion, hindi: boolean): Promise<string | null> {
  const today = attendanceRepository.todayString();
  const { from } = dates(q);
  if (from > today) {
    return hindi ? `${spanName(q, today, true)} अभी आया नहीं है, इसलिए उसकी उपस्थिति या वसूली दर्ज नहीं है। पहले से कितने आएंगे, यह मैं नहीं बता सकता।`
      : `${cap(spanName(q, today, false))} hasn't happened yet, so nothing is recorded for it, and I can't predict who will come.`;
  }
  if (q.person) return teacherPart(ctx, q, today, hindi);
  if (q.ask === 'fees' || q.ask === 'payers') return feePart(ctx, q, today, hindi);
  if (q.who === 'teachers') return staffPart(ctx, q, today, hindi, true);
  if (q.who === 'staff') return staffPart(ctx, q, today, hindi, false);
  if (q.who === 'students' || q.ask === 'lowest' || q.ask === 'highest' || q.ask === 'unmarked' || q.ask === 'percent') return studentPart(ctx, q, today, hindi);
  // Over a week or a month, "attendance" means the students.
  if (q.when.kind === 'range' && q.ask !== 'late') return studentPart(ctx, q, today, hindi);
  // "कल की उपस्थिति" names neither: give both, rather than asking.
  const [students, teachers] = await Promise.all([studentPart(ctx, q, today, hindi), staffPart(ctx, q, today, hindi, true)]);
  return `${students}\n\n${teachers}`;
}
