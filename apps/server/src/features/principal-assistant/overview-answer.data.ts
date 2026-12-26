// ── How the school, or one class, is doing ─────────────────────────────────
// Each figure beside the one before it, all counted here. A part that could not be
// read is named, never shown as nothing.

import { attendanceRepository } from '../attendance/attendance.repository';
import { Exam } from '../exams/exam.model';
import { FeeRecord } from '../fees/fee.model';
import { Marks } from '../marks/marks.model';
import { AcademicPlan } from '../academic-plan/academic-plan.model';
import { SchoolPost } from '../school-posts/school-post.model';
import { classNameVariants } from '../../lib/class-name';
import { shiftDays } from './date-range';
import { subjectPattern } from './subject-name';
import { Student } from '../students/student.model';
import type { AuthContext } from '../../lib/auth-context';
import { logger } from '../../lib/logger';
import { getAttentionAlerts } from './alerts.data';
import { dayMeasure, fitYears, recordMeasure, round, show, type Measure } from './compare-answer.data';
import { readComparison } from './compare-question';
import { ofOneYear, yearStart, yearOfDay } from './exam-year.data';
import type { OverviewQuestion } from './overview-question';
import { pendingOn } from './pending-fees.data';
import { inRoom } from './reasons.data';

const SPANS = { week: { en: ['this week', 'last week'], hi: ['इस हफ़्ते', 'पिछले हफ़्ते'] }, month: { en: ['this month', 'last month up to the same date'], hi: ['इस महीने', 'पिछले महीने इसी तारीख तक'] }, year: { en: ['this year', 'last year up to the same date'], hi: ['इस साल', 'पिछले साल इसी तारीख तक'] } };
type Span = keyof typeof SPANS;

export async function answerOverview(ctx: AuthContext, q: OverviewQuestion, hindi: boolean): Promise<{ reply: string; options: string[] }> {
  const today = attendanceRepository.todayString();
  const lang = hindi ? 'hi' : 'en';
  const room = { className: q.className, section: q.section };
  const name = q.className ? `${q.className}${q.section ?? ''}` : null;
  if (name && !(await Student.exists({ schoolId: ctx.schoolId, isDeleted: false, ...inRoom(room.className, room.section) }))) {
    return { reply: hindi ? `कक्षा ${name} में कोई छात्र दर्ज नहीं है। कक्षा का नाम जाँचें।` : `No students are recorded in class ${name}. Check the class name.`, options: [] };
  }
  if (q.subject) return subjectOverview(ctx, { ...q, subject: q.subject }, today, hindi);
  const missing: string[] = [];
  const safe = async (part: { en: string; hi: string }, p: () => Promise<string[]>): Promise<string[]> => {
    try { return await p(); } catch (err) {
      logger.warn('[PrincipalAssistant] Overview part failed', { part: part.en, err: (err as Error).message });
      missing.push(part[lang]);
      return [];
    }
  };
  const [often, money]: [Span, Span] = q.span === 'usual' ? ['week', 'month'] : [q.span, q.span];
  const measured = (title: { en: string; hi: string }, m: Measure | null, span: Span) => safe(title, async () => {
    const read = m && readComparison(`visitors this ${span} vs last ${span}`, today, { record: null, day: null, when: null, against: null });
    if (!m || !read) return [];
    const { now, before } = await fitYears(ctx, read, today);
    const [a, b] = await Promise.all([m.of(now), m.of(before)]);
    const words = SPANS[span][lang];
    const say = (f: typeof a, w: string) => (f.value === null ? (hindi ? `${w} कुछ दर्ज नहीं` : `nothing recorded ${w}`) : hindi ? `${w} ${show(m.unit, f.value)}` : `${show(m.unit, f.value)} ${w}`);
    return [`${title[lang]}: ${say(a, words[0])}, ${say(b, words[1])}${hindi ? '।' : '.'}`];
  });
  const attendance = (who: 'students' | 'teachers') => dayMeasure(ctx, { who, ask: 'percent', ...(who === 'students' ? room : { className: null, section: null }) });
  const pending = { en: 'Fees pending', hi: 'बाकी फीस' };
  const marks = { en: 'Marks', hi: 'अंक' };
  const alertsTitle = { en: 'Alerts', hi: 'ध्यान देने वाली बातें' };

  const [lines, alerts] = await Promise.all([
    Promise.all([
      measured({ en: 'Student attendance', hi: 'छात्र उपस्थिति' }, attendance('students'), often),
      ...(name ? [] : [measured({ en: 'Teacher attendance', hi: 'शिक्षक उपस्थिति' }, attendance('teachers'), often)]),
      safe(marks, () => latestExam(ctx, room, hindi)),
      measured({ en: 'Planned lessons ticked', hi: 'पाठ योजना पूरी' }, recordMeasure(ctx, { subject: 'plan', ask: 'summary', ...room, lesson: null, due: false, people: [] }), often),
      ...(name ? [] : [measured({ en: 'Fees collected', hi: 'फीस जमा' }, dayMeasure(ctx, { who: 'students', ask: 'fees', className: null, section: null }), money)]),
      safe(pending, async () => {
        // The total is the one the pending-fees list gives; what is already due is said beside it.
        const [due, open] = await Promise.all([pendingOn(ctx, room, today), FeeRecord.find({ schoolId: ctx.schoolId, isDeleted: false, balance: { $gt: 0 }, ...inRoom(room.className, room.section) }).select('studentId balance').lean<{ studentId: string; balance: number }[]>()]);
        const owed = { amount: open.reduce((n, f) => n + f.balance, 0), students: new Set(open.map((f) => f.studentId)).size };
        const [all, late] = [show('money', owed.amount), show('money', due.amount)];
        return [hindi ? `बाकी फीस: ${all} (${owed.students} छात्र), ${late === all ? 'सबकी' : `जिसमें ${late} की`} तारीख आ चुकी है।` : `Fees pending: ${all} from ${owed.students} student${owed.students === 1 ? '' : 's'}, ${late === all ? 'all' : `of which ${late} is`} already due.`];
      }),
    ]).then((x) => x.flat()),
    name ? [] : safe(alertsTitle, async () => {
      const { alerts: found, unchecked } = await getAttentionAlerts(ctx);
      missing.push(...unchecked);
      // Put into Hindi with the rest of the reply.
      const own = found.slice(0, 5).map((a) => a.text);
      if (found.length > 5) own.push(hindi ? `और ${found.length - 5} बातें` : `${found.length - 5} more`);
      return own.length ? own : unchecked.length ? [] : [hindi ? 'अभी कुछ ज़रूरी नहीं है।' : 'Nothing urgent right now.'];
    }),
  ]);
  const head = hindi ? (name ? `कक्षा ${name} की स्थिति:` : 'स्कूल की स्थिति:') : name ? `How class ${name} is doing:` : 'How the school is doing:';
  const parts = [`${head}\n${lines.map((l) => `- ${l}`).join('\n')}`];
  if (alerts.length) parts.push(`${hindi ? 'ध्यान देने वाली बातें' : 'Needs your attention'}:\n${alerts.map((l) => `- ${l}`).join('\n')}`);
  if (missing.length) parts.push(hindi ? `अभी इनकी जाँच नहीं हो पाई: ${[...new Set(missing)].join(', ')}।` : `Could not be checked just now: ${[...new Set(missing)].join(', ')}.`);
  const of = name ? (hindi ? `कक्षा ${name} की ` : `class ${name} `) : '';
  return {
    reply: parts.join('\n\n'),
    options: hindi ? [`${of}उपस्थिति: इस हफ़्ते और पिछले हफ़्ते की तुलना`, `${of ? `कक्षा ${name} के ` : ''}औसत अंक: इस साल और पिछले साल की तुलना`, `${of}बाकी फीस`]
      : [`${of ? `Class ${name} attendance` : 'Attendance'}: this week vs last week`, `${of ? `Class ${name} average marks` : 'Average marks'}: this year vs last year`, `Pending fees${name ? ` class ${name}` : ''}`],
  };
}

/** One subject: its marks exam by exam and class by class, lessons and homework. */
async function subjectOverview(ctx: AuthContext, q: OverviewQuestion & { subject: string }, today: string, hindi: boolean): Promise<{ reply: string; options: string[] }> {
  const { subject } = q;
  const name = q.className ? `${q.className}${q.section ?? ''}` : null;
  const like = subjectPattern(subject);
  const match = { schoolId: ctx.schoolId, isDeleted: false, percentage: { $exists: true }, subjectName: like, ...inRoom(q.className, q.section) };
  const [exams, start, marked] = await Promise.all([
    Exam.find({ schoolId: ctx.schoolId, isDeleted: false }).select('name startDate createdAt').lean<{ _id: unknown; name: string; startDate?: Date; createdAt?: Date }[]>(), yearStart(ctx), Marks.distinct('examId', match),
  ]);
  const have = new Set(marked);
  const at = (e: (typeof exams)[number]) => new Date(e.startDate ?? e.createdAt ?? 0).getTime();
  const withMarks = exams.filter((e) => have.has(String(e._id)));
  // Only offered when there is a last year to set beside this one.
  const lastYear = ofOneYear(withMarks, start, yearOfDay(today, start) - 1).length > 0 && ofOneYear(withMarks, start, yearOfDay(today, start)).length > 0;
  const held = ofOneYear(withMarks, start).sort((a, b) => at(b) - at(a)).slice(0, 2);
  const rows = await Marks.aggregate<{ _id: { e: string; c: string; s: string }; sum: number; n: number; failed: number }>([
    { $match: { ...match, examId: { $in: held.map((e) => String(e._id)) } } },
    { $group: { _id: { e: '$examId', c: '$class', s: '$section' }, sum: { $sum: '$percentage' }, n: { $sum: 1 }, failed: { $sum: { $cond: [{ $eq: ['$result', 'fail'] }, 1, 0] } } } },
  ]);
  const lines: string[] = [];
  held.forEach((e, i) => {
    const own = rows.filter((r) => r._id.e === String(e._id));
    const n = own.reduce((x, r) => x + r.n, 0);
    const average = round(own.reduce((x, r) => x + r.sum, 0) / n);
    const failed = own.reduce((x, r) => x + r.failed, 0);
    if (i) { lines.push(hindi ? `उससे पहले ${e.name}: औसत ${average}%।` : `${e.name} before it: average ${average}%.`); return; }
    lines.push(hindi ? `अंक (${e.name}): औसत ${average}%, ${n} में से ${failed} छात्र फेल।` : `Marks (${e.name}): average ${average}%, ${failed} of ${n} students failed.`);
    const rooms = own.map((r) => ({ k: `${r._id.c}-${r._id.s}`, v: round(r.sum / r.n) })).sort((a, b) => b.v - a.v);
    const [top, low] = [rooms[0], rooms[rooms.length - 1]];
    if (rooms.length > 1 && top.v !== low.v) lines.push(hindi ? `सबसे अच्छी कक्षा ${top.k} (${top.v}%), सबसे कमज़ोर ${low.k} (${low.v}%)।` : `Best class ${top.k} (${top.v}%), weakest ${low.k} (${low.v}%).`);
  });
  if (!held.length) lines.push(hindi ? `${subject} के कोई अंक दर्ज नहीं हैं।` : `No ${subject} marks are recorded.`);

  const from = shiftDays(today, -6);
  const week = { $gte: new Date(`${from}T00:00:00+05:30`), $lte: new Date(`${today}T23:59:59.999+05:30`) };
  const [plans, posts] = await Promise.all([
    AcademicPlan.find({ schoolId: ctx.schoolId, subject: like, days: { $elemMatch: { date: week } }, ...inRoom(q.className, q.section) }).select('days.date days.blockType days.status').lean<{ days: { date: Date; blockType: string; status: string }[] }[]>(),
    SchoolPost.find({ schoolId: ctx.schoolId, isDeleted: false, kind: 'homework', subject: like, createdAt: week }).select('classes').lean<{ classes: { class: string; section: string }[] }[]>(),
  ]);
  const due = plans.flatMap((p) => p.days.filter((d) => d.blockType === 'teach' && d.date >= week.$gte && d.date <= week.$lte));
  const done = due.filter((d) => d.status === 'completed').length;
  lines.push(due.length ? (hindi ? `इस हफ़्ते ${due.length} में से ${done} पाठ टिक हुए।` : `Lessons ticked this week: ${done} of ${due.length}.`) : hindi ? 'इस हफ़्ते कोई पाठ योजना में नहीं था।' : 'No lessons were planned this week.');
  const variants = q.className ? classNameVariants(q.className).map((v) => v.toLowerCase()) : null;
  const given = posts.filter((p) => !variants || !p.classes.length || p.classes.some((c) => variants.includes(c.class.toLowerCase()) && (!q.section || c.section.toUpperCase() === q.section))).length;
  lines.push(hindi ? `इस हफ़्ते दिया गया होमवर्क: ${given}।` : `Homework given this week: ${given}.`);
  const head = hindi ? (name ? `${subject} में कक्षा ${name} की स्थिति:` : `${subject} में स्कूल की स्थिति:`) : `How ${name ? `class ${name}` : 'the school'} is doing in ${subject}:`;
  return {
    reply: `${head}\n${lines.map((l) => `- ${l}`).join('\n')}`,
    options: !held.length ? [] : hindi ? [...(lastYear ? [`${name ? `कक्षा ${name} के ` : ''}${subject} के अंक: इस साल और पिछले साल की तुलना`] : []), `${name ? `कक्षा ${name} ` : ''}${subject} के टॉपर`]
      : [...(lastYear ? [`${name ? `Class ${name} ` : ''}${subject} marks: this year vs last year`] : []), `${name ? `Class ${name} ` : ''}${subject} toppers`],
  };
}

/** The newest exam with marks, and its strongest and weakest subject. */
async function latestExam(ctx: AuthContext, room: { className: string | null; section: string | null }, hindi: boolean): Promise<string[]> {
  const match = { schoolId: ctx.schoolId, isDeleted: false, percentage: { $exists: true }, ...inRoom(room.className, room.section) };
  const [exams, start, marked] = await Promise.all([
    Exam.find({ schoolId: ctx.schoolId, isDeleted: false }).select('name startDate createdAt').lean<{ _id: unknown; name: string; startDate?: Date; createdAt?: Date }[]>(), yearStart(ctx), Marks.distinct('examId', match),
  ]);
  const have = new Set(marked);
  const at = (e: (typeof exams)[number]) => new Date(e.startDate ?? e.createdAt ?? 0).getTime();
  const [last] = ofOneYear(exams.filter((e) => have.has(String(e._id))), start).sort((a, b) => at(b) - at(a));
  if (!last) return [hindi ? 'अंक: अभी कुछ दर्ज नहीं।' : 'Marks: nothing recorded yet.'];
  const rows = await Marks.aggregate<{ _id: string; sum: number; n: number }>([{ $match: { ...match, examId: String(last._id) } }, { $group: { _id: '$subjectName', sum: { $sum: '$percentage' }, n: { $sum: 1 } } }]);
  const overall = round(rows.reduce((n, r) => n + r.sum, 0) / rows.reduce((n, r) => n + r.n, 0));
  const subjects = rows.map((r) => ({ name: r._id, v: round(r.sum / r.n) })).sort((a, b) => a.v - b.v);
  const low = subjects[0];
  const weak = subjects.length > 1 && low.v < subjects[subjects.length - 1].v ? (hindi ? `, सबसे कम ${low.name} में (${low.v}%)` : `, lowest in ${low.name} (${low.v}%)`) : '';
  return [hindi ? `अंक (${last.name}): औसत ${overall}%${weak}।` : `Marks (${last.name}): average ${overall}%${weak}.`];
}
