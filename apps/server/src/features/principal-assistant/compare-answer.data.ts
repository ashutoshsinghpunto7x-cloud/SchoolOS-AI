// ── Setting one period against another, straight from the records ───────────
// No model. Both figures are counted here with their dates, and the difference is
// worked out from them. A period with nothing recorded is said to be empty rather
// than counted as zero, and uneven periods are compared by their daily average.

import { AcademicPlan } from '../academic-plan/academic-plan.model';
import { Attendance } from '../attendance/attendance.model';
import { attendanceRepository } from '../attendance/attendance.repository';
import { Employee } from '../employees/employee.model';
import { Enquiry } from '../enquiries/enquiry.model';
import { ExpenseRecord } from '../expenses/expense.model';
import { FeePayment } from '../fees/fee.payment.model';
import { LeaveRequest } from '../leave-requests/leave-request.model';
import { SchoolPost } from '../school-posts/school-post.model';
import { StaffAttendanceRecord } from '../staff-attendance/staff-attendance.model';
import { Student } from '../students/student.model';
import { Teacher } from '../teachers/teacher.model';
import { Visitor } from '../visitors/visitor.model';
import type { AuthContext } from '../../lib/auth-context';
import { classNameVariants } from '../../lib/class-name';
import type { CompareQuestion, CompareTopic } from './compare-question';
import { answerDayQuestion, cap, dates, spanName } from './day-answer.data';
import type { DayTopic } from './day-question';
import { resolveNames } from './nlu/name-index';
import type { When } from './nlu/when';
import { escapeRegex } from './query-params';
import { answerRecordQuestion } from './record-answer.data';
import type { RecordTopic } from './record-question';
import { collectionReasons, recordReasons, teacherReasons } from './move-reasons.data';
import { answerYearMarks } from './year-marks.data';
import { SchoolSettings } from '../school-settings/school-settings.model';
import { absenceReasons, attendanceMoveReasons, inRoom, pendingReasons } from './reasons.data';
import { asOf, NOT_YET, paymentsOf, pendingNote, pendingOn } from './pending-fees.data';

export type Unit = 'percent' | 'count' | 'money' | 'average';
/** `value` is null when nothing was recorded, which is not the same as none. */
export interface Figure { value: number | null; detail?: { en: string; hi: string } }
export interface Measure { title: { en: string; hi: string }; unit: Unit; of: (when: When) => Promise<Figure> }

export const PRESENT_LIKE = ['present', 'late', 'half_day'];
export const round = (n: number) => Math.round(n * 10) / 10;
export const pct = (a: number, b: number) => round((a / b) * 100);
const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
export const between = (when: When) => {
  const { from, to } = dates({ when });
  return { $gte: new Date(`${from}T00:00:00+05:30`), $lte: new Date(`${to}T23:59:59.999+05:30`) };
};
const daysIn = (when: When) => {
  const { from, to } = dates({ when });
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
};
export const markedDays = (n: number, when: When) => (when.kind === 'day' ? undefined : { en: `over ${n} marked day${n === 1 ? '' : 's'}`, hi: `${n} दर्ज दिनों में` });

export function recordMeasure(ctx: AuthContext, q: RecordTopic): Measure | null {
  // Lists, one person's records and the like are given for each period as they are.
  if (!['summary', 'count'].includes(q.ask) || q.people.length || q.lesson) return null;
  const base = { schoolId: ctx.schoolId, isDeleted: false };
  const variants = q.className ? classNameVariants(q.className) : null;
  const room = q.className ? { en: ` (class ${q.className}${q.section ?? ''})`, hi: ` (कक्षा ${q.className}${q.section ?? ''})` } : { en: '', hi: '' };
  switch (q.subject) {
    case 'visitors':
      return { title: { en: 'Visitors', hi: 'विज़िटर' }, unit: 'count', of: async (w) => ({ value: await Visitor.countDocuments({ ...base, checkInTime: between(w) }) }) };
    case 'enquiries':
      return {
        title: { en: `New admission enquiries${variants ? ` (class ${q.className})` : ''}`, hi: `नई प्रवेश पूछताछ${variants ? ` (कक्षा ${q.className})` : ''}` }, unit: 'count',
        of: async (w) => ({ value: await Enquiry.countDocuments({ ...base, createdAt: between(w), ...(variants ? { interestedClass: { $in: variants } } : {}) }) }),
      };
    case 'expenses':
      return {
        title: { en: 'Expenses', hi: 'खर्च' }, unit: 'money',
        of: async (w) => {
          const rows = await ExpenseRecord.find({ ...base, date: between(w) }).select('amount').lean<{ amount: number }[]>();
          return { value: rows.reduce((n, r) => n + r.amount, 0), detail: { en: `${rows.length} entr${rows.length === 1 ? 'y' : 'ies'}`, hi: `${rows.length} एंट्री` } };
        },
      };
    case 'homework':
      return {
        title: { en: `Homework given${room.en}`, hi: `होमवर्क दिया गया${room.hi}` }, unit: 'count',
        of: async (w) => {
          const posts = await SchoolPost.find({ ...base, kind: 'homework', createdAt: between(w) }).select('classes').lean<{ classes: { class: string; section: string }[] }[]>();
          const mine = new Set(variants?.map((v) => v.toLowerCase()));
          return { value: posts.filter((p) => !variants || !p.classes.length || p.classes.some((c) => mine.has(c.class.toLowerCase()) && (!q.section || c.section.toUpperCase() === q.section))).length };
        },
      };
    case 'leave':
      return {
        title: { en: 'Teachers on approved leave', hi: 'स्वीकृत छुट्टी पर शिक्षक' }, unit: 'count',
        of: async (w) => {
          const { from, to } = dates({ when: w });
          const rows = await LeaveRequest.find({ schoolId: ctx.schoolId, status: 'approved', dateFrom: { $lte: to }, dateTo: { $gte: from } }).select('teacherName').lean<{ teacherName: string }[]>();
          return { value: new Set(rows.map((r) => r.teacherName)).size };
        },
      };
    case 'plan':
      return {
        title: { en: `Planned lessons ticked${room.en}`, hi: `पाठ योजना पूरी${room.hi}` }, unit: 'percent',
        of: async (w) => {
          const range = between(w);
          const plans = await AcademicPlan.find({ schoolId: ctx.schoolId, days: { $elemMatch: { date: range } }, ...(variants ? { class: { $in: variants } } : {}), ...(q.section ? { section: q.section } : {}) })
            .select('days.date days.blockType days.status').lean<{ days: { date: Date; blockType: string; status: string }[] }[]>();
          const due = plans.flatMap((p) => p.days.filter((d) => d.blockType === 'teach' && d.date >= range.$gte && d.date <= range.$lte));
          const done = due.filter((d) => d.status === 'completed').length;
          return due.length ? { value: pct(done, due.length), detail: { en: `${done} of ${due.length} lessons`, hi: `${due.length} में से ${done} पाठ` } } : { value: null };
        },
      };
    // How many birthdays or events is seldom the point: both lists are given instead.
    default: return null;
  }
}

/** Attendance as a share of the days marked, or an average a day, since two weeks seldom have the same school days. */
function attendanceFigure(ask: 'percent' | 'absent' | 'late', w: When, n: { came: number; absent: number; late: number; total: number; days: number }): Figure {
  if (!n.total || !n.days) return { value: null };
  if (ask === 'percent') return { value: pct(n.came, n.total), detail: markedDays(n.days, w) };
  const all = ask === 'absent' ? n.absent : n.late;
  return { value: round(all / n.days), detail: w.kind === 'day' ? undefined : { en: `${all} in ${n.days} marked day${n.days === 1 ? '' : 's'}`, hi: `${n.days} दर्ज दिनों में कुल ${all}` } };
}

export function dayMeasure(ctx: AuthContext, q: DayTopic): Measure | null {
  if (q.ask === 'fees') {
    if (q.gender) return null;
    const of = q.className ? `${q.className}${q.section ?? ''}` : '';
    return {
      title: { en: `Fees collected${of ? ` (class ${of})` : ''}`, hi: `फीस जमा${of ? ` (कक्षा ${of})` : ''}` }, unit: 'money',
      of: async (w) => {
        const rows = await FeePayment.find({ schoolId: ctx.schoolId, isDeleted: false, paymentDate: between(w), ...await paymentsOf(ctx, q) }).select('amount').lean<{ amount: number }[]>();
        return { value: rows.reduce((n, r) => n + r.amount, 0), detail: { en: `${rows.length} payment${rows.length === 1 ? '' : 's'}`, hi: `${rows.length} भुगतान` } };
      },
    };
  }
  const ask = q.ask === 'absent' || q.ask === 'late' ? q.ask : ['summary', 'percent', 'present'].includes(q.ask) ? 'percent' as const : null;
  if (!ask) return null;
  const unit: Unit = ask === 'percent' ? 'percent' : 'average';

  if (q.who === 'teachers' || q.who === 'staff') {
    const who = q.who === 'teachers' ? { en: 'Teacher', many: 'Teachers', hi: 'शिक्षक' } : { en: 'Staff', many: 'Staff', hi: 'स्टाफ' };
    return {
      title: ask === 'percent' ? { en: `${who.en} attendance`, hi: `${who.hi} उपस्थिति` } : ask === 'absent' ? { en: `Average ${who.many.toLowerCase()} absent a day`, hi: `रोज़ औसतन अनुपस्थित ${who.hi}` } : { en: `Average ${who.many.toLowerCase()} late a day`, hi: `रोज़ औसतन देर से आए ${who.hi}` },
      unit,
      of: async (w) => {
        const { from, to } = dates({ when: w });
        const find = (model: typeof Teacher | typeof Employee) => (model as typeof Teacher).find({ schoolId: ctx.schoolId, isDeleted: false }).select('employeeId').lean<{ employeeId: string }[]>();
        const people = new Set([...await find(Teacher), ...(q.who === 'staff' ? await find(Employee) : [])].map((p) => p.employeeId));
        const rows = (await StaffAttendanceRecord.find({ schoolId: ctx.schoolId, date: { $gte: from, $lte: to } }).select('employeeId status date').lean<{ employeeId: string; status: string; date: string }[]>())
          .filter((r) => people.has(r.employeeId) && PRESENT_LIKE.includes(r.status));
        const days = new Set(rows.map((r) => r.date)).size;
        const total = people.size * days;
        return attendanceFigure(ask, w, { came: rows.length, absent: total - rows.length, late: rows.filter((r) => r.status === 'late').length, total, days });
      },
    };
  }
  const kids = q.gender === 'female' ? { en: 'Girls', hi: 'लड़कियाँ' } : q.gender === 'male' ? { en: 'Boys', hi: 'लड़के' } : null;
  const room = q.className ? { en: ` (class ${q.className}${q.section ?? ''})`, hi: ` (कक्षा ${q.className}${q.section ?? ''})` } : { en: '', hi: '' };
  return {
    title: ask === 'percent' ? { en: `${kids?.en ?? 'Student'} attendance${room.en}`, hi: `${kids ? `${kids.hi} — ` : 'छात्र '}उपस्थिति${room.hi}` }
      : ask === 'absent' ? { en: `Average ${kids?.en.toLowerCase() ?? 'students'} absent a day${room.en}`, hi: `रोज़ औसतन अनुपस्थित ${kids?.hi ?? 'बच्चे'}${room.hi}` }
        : { en: `Average ${kids?.en.toLowerCase() ?? 'students'} late a day${room.en}`, hi: `रोज़ औसतन देर से आए ${kids?.hi ?? 'बच्चे'}${room.hi}` },
    unit,
    of: async (w) => {
      const { from, to } = dates({ when: w });
      const query: Record<string, unknown> = { schoolId: ctx.schoolId, isDeleted: false, date: { $gte: from, $lte: to } };
      if (q.className) query.class = { $in: classNameVariants(q.className) };
      if (q.section) query.section = q.section;
      if (q.gender) query.studentId = { $in: (await Student.find({ schoolId: ctx.schoolId, gender: q.gender }).select('_id').lean()).map((s) => String(s._id)) };
      return attendanceFigure(ask, w, await studentRows(query));
    },
  };
}

export async function studentRows(query: Record<string, unknown>) {
  // Counted by the database: a year of registers is too many rows to read one by one.
  const rows = await Attendance.aggregate<{ _id: { status: string; date: string }; n: number }>([{ $match: query }, { $group: { _id: { status: '$status', date: '$date' }, n: { $sum: 1 } } }]);
  const count = (wanted: string[]) => rows.filter((r) => wanted.includes(r._id.status)).reduce((n, r) => n + r.n, 0);
  return { came: count(PRESENT_LIKE), absent: count(['absent']), late: count(['late']), total: rows.reduce((n, r) => n + r.n, 0), days: new Set(rows.map((r) => r._id.date)).size };
}

/** One pupil or teacher, or a plain reply when the name fits nobody or more than one. */
export async function personMeasure(ctx: AuthContext, names: Extract<CompareTopic, { kind: 'person' }>['names'], hindi: boolean): Promise<(Measure & { who: string; id: string | null }) | string> {
  const found = await resolveNames(ctx.schoolId, names).catch(() => null);
  const typed = found?.studentName ?? found?.teacherName ?? names[0].text;
  const query = { schoolId: ctx.schoolId, isDeleted: false, $and: typed.split(/\s+/).filter(Boolean).map((w) => ({ fullName: new RegExp(`(^|\\s)${escapeRegex(w)}`, 'i') })) };
  const [students, teachers] = await Promise.all([
    Student.find(query).limit(2).select('fullName class section').lean<{ _id: unknown; fullName: string; class: string; section: string }[]>(),
    Teacher.find(query).limit(2).select('fullName employeeId').lean<{ fullName: string; employeeId: string }[]>(),
  ]);
  if (!students.length && !teachers.length) {
    return hindi ? `"${typed}" नाम का कोई छात्र या शिक्षक नहीं मिला। वर्तनी जाँचें या पूरा नाम बताएँ।` : `No student or teacher called "${typed}". Check the spelling, or give the full name.`;
  }
  if (students.length + teachers.length > 1) {
    const who = [...students.map((p) => `${p.fullName} (${p.class}-${p.section})`), ...teachers.map((p) => p.fullName)].join(', ');
    return hindi ? `"${typed}" नाम के एक से ज़्यादा लोग हैं, जैसे ${who}। पूरा नाम बताएँ।` : `More than one person is called "${typed}", such as ${who}. Give the full name.`;
  }
  if (teachers.length) {
    const [who] = teachers;
    return {
      id: null, who: who.fullName, title: { en: `${who.fullName}, attendance`, hi: `${who.fullName} की उपस्थिति` }, unit: 'percent',
      of: async (w) => {
        const { from, to } = dates({ when: w });
        const rows = (await StaffAttendanceRecord.find({ schoolId: ctx.schoolId, date: { $gte: from, $lte: to } }).select('employeeId status date').lean<{ employeeId: string; status: string; date: string }[]>())
          .filter((r) => PRESENT_LIKE.includes(r.status));
        const days = new Set(rows.map((r) => r.date)).size;
        const came = new Set(rows.filter((r) => r.employeeId === who.employeeId).map((r) => r.date)).size;
        return days ? { value: pct(came, days), detail: { en: `${came} of ${days} days`, hi: `${days} में से ${came} दिन` } } : { value: null };
      },
    };
  }
  const [who] = students;
  return {
    id: String(who._id), who: `${who.fullName} (${who.class}-${who.section})`, title: { en: `${who.fullName} (${who.class}-${who.section}), attendance`, hi: `${who.fullName} (${who.class}-${who.section}) की उपस्थिति` }, unit: 'percent',
    of: async (w) => {
      const { from, to } = dates({ when: w });
      const n = await studentRows({ schoolId: ctx.schoolId, isDeleted: false, studentId: String(who._id), date: { $gte: from, $lte: to } });
      return n.total ? { value: pct(n.came, n.total), detail: { en: `${n.came} of ${n.total} days`, hi: `${n.total} में से ${n.came} दिन` } } : { value: null };
    },
  };
}

export const show = (unit: Unit, n: number) => (unit === 'money' ? rupees(n) : unit === 'percent' ? `${n}%` : n.toLocaleString('en-IN'));

/** The headline and both figures. Kept free of the database so the arithmetic can be tested. */
export function writeComparison(
  m: Pick<Measure, 'title' | 'unit'> & { position?: boolean }, a: Figure & { when: When }, b: Figure & { when: When }, today: string, hindi: boolean,
): string {
  const lang = hindi ? 'hi' : 'en';
  // "₹4,000 more today than on 26 November": the weekday only gets in the way.
  const weekday = /^\S+(?:day|वार), /;
  const word = (w: When) => spanName({ when: w }, today, hindi).replace(/ \([^()]*\)$/, '').replace(weekday, (d) => (!m.position ? d : hindi ? '' : 'on '));
  // Seven days against one: only a daily average is a fair comparison.
  const uneven = (m.unit === 'count' || m.unit === 'money') && Math.abs(daysIn(a.when) - daysIn(b.when)) > 3;
  const per = (f: Figure & { when: When }) => (uneven ? round(f.value! / daysIn(f.when)) : f.value!);
  const line = (f: Figure & { when: When }) => {
    const soFar = !m.position && f.when.kind === 'day' && f.when.date === today ? (hindi ? ', अब तक' : ', so far') : '';
    const average = uneven && f.value !== null && daysIn(f.when) > 1 ? ` — ${hindi ? `रोज़ औसतन ${show(m.unit, per(f))}` : `${show(m.unit, per(f))} a day`}` : '';
    const figure = f.value === null ? (hindi ? 'कुछ दर्ज नहीं' : 'nothing recorded') : `${show(m.unit, f.value)}${f.detail ? ` (${f.detail[lang]})` : ''}${average}`;
    return `- ${cap(m.position ? spanName({ when: f.when }, today, hindi).replace(weekday, '') : spanName({ when: f.when }, today, hindi))}${soFar}: ${figure}`;
  };
  const [now, before] = [word(a.when), word(b.when)];

  let head: string;
  if (a.value === null || b.value === null) {
    const empty = a.value === null && b.value === null ? (hindi ? 'दोनों समय का' : 'either period') : a.value === null ? now : before;
    head = hindi ? `${empty} रिकॉर्ड दर्ज नहीं है, इसलिए तुलना नहीं हो सकती।` : `nothing is recorded for ${empty}, so the two can't be compared.`;
  } else {
    const [x, y] = [per(a), per(b)];
    const gap = round(Math.abs(x - y));
    const daily = uneven ? (hindi ? 'रोज़ के औसत में ' : ' a day on average') : '';
    if (!gap && !x && m.position) head = hindi ? 'दोनों बार कुछ बाकी नहीं।' : 'nothing pending either time.';
    else if (!gap) head = !x && m.unit !== 'percent' ? (hindi ? 'दोनों बार कुछ दर्ज नहीं है।' : 'none recorded either time.') : hindi ? `${daily}दोनों बार बराबर।` : `the same both times${daily}.`;
    else {
      const more = x > y;
      // A rise from 1 to 4 is not usefully "300%".
      const share = m.unit !== 'percent' && (m.unit === 'money' ? y : b.value >= 5) ? ` (${Math.round((gap / y) * 100)}%)` : '';
      const by = m.unit === 'percent' ? (hindi ? `${gap} प्रतिशत अंक` : `${gap} percentage point${gap === 1 ? '' : 's'}`) : show(m.unit, gap);
      head = hindi ? `${before} के मुकाबले ${now} ${daily}${by} ${more ? 'ज़्यादा' : 'कम'}${share}।`
        : `${by} ${more ? (m.unit === 'percent' ? 'higher' : 'more') : (m.unit === 'percent' ? 'lower' : m.unit === 'money' ? 'less' : 'fewer')}${daily} ${now} than ${before}${share}.`;
    }
  }
  return `${m.title[lang]}: ${head}\n${line(a)}\n${line(b)}`;
}

/** Moves the April-to-March years to the month this school's year starts in. */
export async function fitYears(ctx: AuthContext, q: CompareQuestion, today: string): Promise<CompareQuestion> {
  const year = (w: When) => w.kind === 'range' && /^(?:this|last) year$|^the year before$/.test(w.label.en);
  if (!year(q.now) || !year(q.before)) return q;
  const settings = await SchoolSettings.findOne({ schoolId: ctx.schoolId }).select('academicYearStart').lean<{ academicYearStart?: Date }>();
  if (!settings?.academicYearStart) return q;
  const md = new Date(new Date(settings.academicYearStart).getTime() + 330 * 60_000).toISOString().slice(4, 10);
  if (md === '-04-01') return q;
  const base = Number(today.slice(0, 4)) - (today.slice(4) < md ? 1 : 0);
  const back = (w: When) => (w.kind === 'range' ? ({ 'this year': 0, 'last year': 1 } as Record<string, number>)[w.label.en] ?? 2 : 0);
  const shift = (w: When): When => {
    if (w.kind !== 'range') return w;
    const y = base - back(w);
    const end = new Date(Date.parse(`${y + 1}${md}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
    return { ...w, from: `${y}${md}`, to: end > today ? today : end };
  };
  const [now, before] = [shift(q.now), shift(q.before)];
  if (q.trimmed && now.kind === 'range' && before.kind === 'range') before.to = `${Number(now.to.slice(0, 4)) - 1}${now.to.slice(4).replace('-02-29', '-02-28')}`;
  return { ...q, now, before };
}

export async function answerComparison(ctx: AuthContext, asked: CompareQuestion, hindi: boolean): Promise<{ reply: string; reasoned: boolean } | null> {
  const today = attendanceRepository.todayString();
  const q = await fitYears(ctx, asked, today);
  let reasoned = !q.partial;
  const because = (text: string | null) => { if (text) { parts.push(text); reasoned = true; } };
  const parts: string[] = [];
  let measured = false;
  const topics = q.topics.flatMap((t): CompareTopic[] => {
    if (t.kind !== 'day' || t.topic.who !== 'both') return [t];
    // "Yesterday's attendance" is students and teachers; over a week it means the students.
    const students = { ...t, topic: { ...t.topic, who: 'students' as const } };
    return q.now.kind === 'day' && q.before.kind === 'day' ? [students, { ...t, topic: { ...t.topic, who: 'teachers' as const } }] : [students];
  });
  for (const t of topics) {
    if (t.kind === 'marks') {
      const marks = await answerYearMarks(ctx, t.topic, q.now, q.before, q.partial, today, hindi);
      parts.push(marks.text);
      reasoned = marks.reasoned;
      continue;
    }
    if (t.kind === 'person') {
      const measure = await personMeasure(ctx, t.names, hindi);
      if (typeof measure === 'string') return { reply: measure, reasoned: true };
      const [a, b] = await Promise.all([measure.of(q.now), measure.of(q.before)]);
      parts.push(writeComparison(measure, { ...a, when: q.now }, { ...b, when: q.before }, today, hindi));
      if (q.partial && measure.id) {
        const { from } = dates({ when: q.before });
        because(await absenceReasons(ctx, [{ label: measure.who, id: measure.id, match: {} }], { kind: 'range', from, to: dates({ when: q.now }).to, label: { en: '', hi: '' } }, hindi));
      }
      continue;
    }
    const future = dates({ when: q.now }).from > today || dates({ when: q.now }).to > today;
    if (t.kind === 'pending') {
      if (future) {
        return { reply: NOT_YET[hindi ? 'hi' : 'en'], reasoned: true };
      }
      const each = [asOf(q.now), asOf(q.before)];
      const [a, b] = await Promise.all(each.map(async (when) => {
        const owed = await pendingOn(ctx, t.topic, dates({ when }).from);
        return { when, value: owed.amount, detail: { en: `${owed.students} student${owed.students === 1 ? '' : 's'}`, hi: `${owed.students} छात्र` } };
      }));
      const room = t.topic.className ? `${t.topic.className}${t.topic.section ?? ''}` : '';
      const title = { en: `Fees pending${room ? ` (class ${room})` : ''}`, hi: `बाकी फीस${room ? ` (कक्षा ${room})` : ''}` };
      parts.push(`${writeComparison({ title, unit: 'money', position: true }, a, b, today, hindi)}\n\n${await pendingNote(ctx, t.topic, today, hindi)}`);
      if (q.partial) because(await pendingReasons(ctx, t.topic, dates({ when: each[0] }).from, dates({ when: each[1] }).from, hindi));
      continue;
    }
    const measure = future ? null : t.kind === 'record' ? recordMeasure(ctx, t.topic) : dayMeasure(ctx, t.topic);
    if (measure) {
      const [a, b] = await Promise.all([measure.of(q.now), measure.of(q.before)]);
      parts.push(writeComparison(measure, { ...a, when: q.now }, { ...b, when: q.before }, today, hindi));
      measured = true;
      if (q.partial && t.kind === 'record') because(await recordReasons(ctx, t.topic, q.now, q.before, hindi));
      if (q.partial && t.kind === 'day' && t.topic.ask === 'fees') because(await collectionReasons(ctx, t.topic, q.now, q.before, hindi));
      if (q.partial && t.kind === 'day' && t.topic.who === 'teachers' && t.topic.ask !== 'fees') because(await teacherReasons(ctx, q.now, hindi));
      if (q.partial && t.kind === 'day' && t.topic.who === 'students' && !t.topic.gender && !['fees', 'payers'].includes(t.topic.ask)) because(await attendanceMoveReasons(ctx, inRoom(t.topic.className, t.topic.section), q.now, q.before, hindi));
      continue;
    }
    const each = await Promise.all([q.now, q.before].map((when) => (t.kind === 'record'
      ? answerRecordQuestion(ctx, { ...t.topic, when, followUp: false, assumedToday: false }, hindi)
      : answerDayQuestion(ctx, { ...t.topic, when, followUp: false }, hindi))));
    if (each.some((e) => !e)) return null;
    parts.push(each.join('\n\n'));
  }
  if (q.trimmed && measured) {
    const n = daysIn(q.before);
    if (n > 31) parts.push(hindi ? 'यह साल अभी चल रहा है, इसलिए पिछला साल भी इसी तारीख तक गिना गया है।' : 'This year is still running, so last year is counted up to the same date.');
    else parts.push(hindi ? `यह महीना अभी चल रहा है, इसलिए दोनों महीनों के पहले ${n} दिन ही गिने गए हैं।` : `This month is still running, so only the first ${n} days of each month are counted.`);
  }
  return { reply: parts.join('\n\n'), reasoned };
}

/** Asked when two periods were named and nothing to compare. */
export function askWhatToCompare(q: CompareQuestion, hindi: boolean): { question: string; options: string[] } {
  const name = (w: When) => (w.kind === 'range' && !/\d/.test(w.label.en) ? w.label[hindi ? 'hi' : 'en'] : null)
    ?? (w.kind === 'day' ? new Date(`${w.date}T12:00:00Z`).toLocaleDateString(hindi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' }) : w.label[hindi ? 'hi' : 'en'].replace(/ \d{4}$/, ''));
  const [a, b] = [name(q.now), name(q.before)];
  const years = / year$/.test(q.before.kind === 'range' ? q.before.label.en : '');
  return hindi
    ? { question: 'किस चीज़ की तुलना करूँ?', options: [...(years ? ['औसत अंक'] : ['विज़िटर']), 'उपस्थिति', 'फीस जमा', 'खर्च'].map((x) => `${x}: ${a} और ${b} की तुलना`) }
    : { question: 'What should I compare?', options: [...(years ? ['Average marks'] : ['Visitors']), 'Attendance', 'Fees collected', 'Expenses'].map((x) => `${x}: ${a} vs ${b}`) };
}
