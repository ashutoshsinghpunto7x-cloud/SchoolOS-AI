// ── Groups side by side, straight from the records ──────────────────────────
// No model. Classes differ in size, so attendance, absences and late arrivals are
// compared as a share of each group, with the counts behind it. A group with
// nothing recorded is said to have nothing, never 0%.

import { attendanceRepository } from '../attendance/attendance.repository';
import { Exam } from '../exams/exam.model';
import { FeePayment } from '../fees/fee.payment.model';
import { Marks } from '../marks/marks.model';
import { Student } from '../students/student.model';
import type { AuthContext } from '../../lib/auth-context';
import { classNameVariants } from '../../lib/class-name';
import { between, dayMeasure, pct, recordMeasure, round, show, studentRows, type Figure, type Unit } from './compare-answer.data';
import { answerDayQuestion, cap, dates, spanName } from './day-answer.data';
import { shiftDays } from './date-range';
import type { When } from './nlu/when';
import { escapeRegex } from './query-params';
import { paymentsOf, asOf, pendingNames, pendingNote, pendingOn } from './pending-fees.data';
import { attendanceReasons, marksReasons } from './reasons.data';
import { ofOneYear, yearOfDay, yearStart } from './exam-year.data';
import { answerRecordQuestion } from './record-answer.data';
import type { Side, SideTopic, SidesQuestion } from './sides-question';
import { subjectPattern } from './subject-name';

interface Text { en: string; hi: string }
interface Compared { title: Text; unit: Unit; undated?: boolean; /** True on one day, not over a span. */ position?: boolean; figures: Figure[] }

export function sideName(s: Side): Text {
  if (s.exam) return { en: s.exam, hi: s.exam };
  const room = s.className ? `${s.className}${s.section ? `${/^\d/.test(s.className) ? '' : '-'}${s.section}` : ''}` : '';
  const who = s.gender === 'female' ? { en: 'girls', hi: 'लड़कियाँ' } : s.gender === 'male' ? { en: 'boys', hi: 'लड़के' } : s.who === 'teachers' ? { en: 'teachers', hi: 'शिक्षक' } : null;
  if (!room) return who ?? { en: 'students', hi: 'छात्र' };
  return { en: `class ${room}${who ? ` ${who.en}` : ''}`, hi: `कक्षा ${room}${who ? ` की ${who.hi}`.replace('की लड़के', 'के लड़के') : ''}` };
}

const inClass = (s: Side) => ({ ...(s.className ? { class: { $in: classNameVariants(s.className) } } : {}), ...(s.section ? { section: s.section } : {}) });
const pupilIds = async (ctx: AuthContext, s: Side): Promise<string[]> =>
  (await Student.find({ schoolId: ctx.schoolId, ...inClass(s), ...(s.gender ? { gender: s.gender } : {}) }).select('_id').lean<{ _id: unknown }[]>()).map((p) => String(p._id));

/** "Half yearly" also finds "Half-Yearly", and "Unit Test 1" does not find "Unit Test 10". */
export const examPattern = (exam: string) => new RegExp(`${escapeRegex(exam).replace(/\s+/g, '[\\s-]*')}(?!\\d)`, 'i');

/** One school year's exams, so that two years' half yearlies are never mixed. */
async function examsWithMarks(ctx: AuthContext, exam: string | null, lastYear?: boolean): Promise<{ _id: unknown; startDate?: Date }[]> {
  const [exams, start] = await Promise.all([
    Exam.find({ schoolId: ctx.schoolId, isDeleted: false, ...(exam ? { name: examPattern(exam) } : {}) }).select('startDate createdAt').lean<{ _id: unknown; startDate?: Date; createdAt?: Date }[]>(), yearStart(ctx),
  ]);
  const marked = new Set(await Marks.distinct('examId', { schoolId: ctx.schoolId, isDeleted: false, examId: { $in: exams.map((e) => String(e._id)) } }));
  return ofOneYear(exams.filter((e) => marked.has(String(e._id))), start, lastYear ? yearOfDay(attendanceRepository.todayString(), start) - 1 : undefined);
}

async function compare(ctx: AuthContext, x: SideTopic, sides: Side[], when: When): Promise<Compared | null> {
  const each = (of: (s: Side) => Promise<Figure>) => Promise.all(sides.map(of));
  if (x.kind === 'marks') {
    const named = (exam: string | null) => examsWithMarks(ctx, exam, x.lastYear);
    const byExam = !!sides[0].exam;
    const room = byExam && sides[0].className ? sideName({ ...sides[0], exam: undefined }) : null;
    const label = (lang: 'en' | 'hi') => [room?.[lang], x.subject, x.exam, x.lastYear && (lang === 'hi' ? 'पिछला साल' : 'last year')].filter(Boolean).join(', ') || (byExam ? '' : lang === 'hi' ? 'सभी परीक्षाएँ' : 'all exams');
    const title = (word: string, lang: 'en' | 'hi') => (label(lang) ? `${word} (${label(lang)})` : word);
    return {
      title: { en: title('Average marks', 'en'), hi: title('औसत अंक', 'hi') }, unit: 'percent', undated: true,
      figures: await each(async (s) => {
        const exams = await named(s.exam ?? x.exam);
        const rows = await Marks.find({
          schoolId: ctx.schoolId, isDeleted: false, examId: { $in: exams.map((e) => String(e._id)) }, percentage: { $exists: true }, ...inClass(s),
          ...(x.subject ? { subjectName: subjectPattern(x.subject) } : {}), ...(s.gender ? { studentId: { $in: await pupilIds(ctx, s) } } : {}),
        }).select('studentId percentage').limit(60000).lean<{ studentId: string; percentage: number }[]>();
        const n = new Set(rows.map((r) => r.studentId)).size;
        return rows.length ? { value: round(rows.reduce((sum, r) => sum + r.percentage, 0) / rows.length), detail: { en: `${n} student${n === 1 ? '' : 's'}`, hi: `${n} छात्र` } } : { value: null };
      }),
    };
  }
  if (x.kind === 'pending') {
    const { from } = dates({ when: asOf(when) });
    return {
      title: { en: 'Fees pending', hi: 'बाकी फीस' }, unit: 'money', position: true,
      figures: await each(async (s) => {
        const owed = await pendingOn(ctx, s, from, s.gender ? await pupilIds(ctx, s) : undefined);
        return { value: owed.amount, detail: { en: `${owed.students} student${owed.students === 1 ? '' : 's'}`, hi: `${owed.students} छात्र` } };
      }),
    };
  }
  if (x.kind === 'record') {
    const measures = sides.map((s) => recordMeasure(ctx, { ...x.topic, className: s.className, section: s.section, ask: 'summary' }));
    if (measures.some((m) => !m)) return null;
    const { title, unit } = measures[0]!;
    const plain = (v: string) => v.replace(/ \([^()]*\)$/, '');
    return { title: { en: plain(title.en), hi: plain(title.hi) }, unit, figures: await Promise.all(measures.map((m) => m!.of(when))) };
  }
  const { ask } = x.topic;
  if (ask === 'fees') {
    return {
      title: { en: 'Fees collected', hi: 'फीस जमा' }, unit: 'money',
      figures: await each(async (s) => {
        const rows = await FeePayment.find({ schoolId: ctx.schoolId, isDeleted: false, paymentDate: between(when), ...await paymentsOf(ctx, s), ...(s.gender ? { studentId: { $in: await pupilIds(ctx, s) } } : {}) }).select('amount').lean<{ amount: number }[]>();
        return { value: rows.reduce((n, r) => n + r.amount, 0), detail: { en: `${rows.length} payment${rows.length === 1 ? '' : 's'}`, hi: `${rows.length} भुगतान` } };
      }),
    };
  }
  const { from, to } = dates({ when });
  const wanted = ask === 'absent' || ask === 'names' ? 'absent' as const : ask === 'late' ? 'late' as const : 'came' as const;
  const title = wanted === 'absent' ? { en: 'Absent', hi: 'अनुपस्थित' } : wanted === 'late' ? { en: 'Late', hi: 'देर से आए' } : { en: 'Attendance', hi: 'उपस्थिति' };
  return {
    title, unit: 'percent',
    figures: await each(async (s) => {
      if (s.who === 'teachers') {
        const m = wanted === 'came' ? dayMeasure(ctx, { who: 'teachers', ask: 'percent', className: null, section: null }) : null;
        return m ? m.of(when) : { value: null };
      }
      const n = await studentRows({
        schoolId: ctx.schoolId, isDeleted: false, date: { $gte: from, $lte: to }, ...inClass(s), ...(s.gender ? { studentId: { $in: await pupilIds(ctx, s) } } : {}),
      });
      if (!n.total) return { value: null };
      return {
        value: pct(n[wanted], n.total),
        detail: when.kind === 'day' ? { en: `${n[wanted]} of ${n.total}`, hi: `${n.total} में से ${n[wanted]}` }
          : { en: `${n[wanted]} of ${n.total} over ${n.days} marked day${n.days === 1 ? '' : 's'}`, hi: `${n.days} दर्ज दिनों में ${n.total} में से ${n[wanted]}` },
      };
    }),
  };
}

const plural = (name: string) => /(?:girls|boys|students|teachers)$/.test(name);

/** The headline and every side. Kept free of the database so the wording can be tested. */
export function writeSides(m: Compared, sides: Side[], when: When, today: string, hindi: boolean): string {
  const lang = hindi ? 'hi' : 'en';
  const names = sides.map((s) => sideName(s)[lang]);
  const rows = m.figures.map((f, i) => ({ ...f, name: names[i] }));
  const soFar = !m.position && when.kind === 'day' && when.date === today ? (hindi ? ', अब तक' : ', so far') : '';
  const about = `${m.title[lang]}${m.undated ? '' : `, ${spanName({ when }, today, hindi)}${soFar}`}`;
  const known = rows.filter((r): r is typeof r & { value: number } => r.value !== null).sort((a, b) => b.value - a.value);
  const two = rows.length === 2;
  const gone = rows.filter((r) => r.value === null).map((r) => r.name);

  let head: string;
  if (!known.length) head = hindi ? 'किसी का रिकॉर्ड दर्ज नहीं है, इसलिए तुलना नहीं हो सकती।' : `nothing is recorded for ${two ? 'either' : 'any'} of them, so they can't be compared.`;
  else if (gone.length && known.length < 2) head = hindi ? `${gone.join(', ')} का रिकॉर्ड दर्ज नहीं है, इसलिए तुलना नहीं हो सकती।` : `nothing is recorded for ${gone.join(', ')}, so they can't be compared.`;
  else {
    const [top, last] = [known[0], known[known.length - 1]];
    const gap = round(top.value - last.value);
    if (!gap) head = !top.value && m.unit !== 'percent' ? (hindi ? 'किसी का कुछ दर्ज नहीं है।' : `none recorded for ${two ? 'either' : 'any'} of them.`) : hindi ? (two ? 'दोनों बराबर हैं।' : 'सब बराबर हैं।') : `the same for ${two ? 'both' : 'all'}.`;
    else {
      const by = m.unit === 'percent' ? (hindi ? `${gap} प्रतिशत अंक` : `${gap} percentage point${gap === 1 ? '' : 's'}`) : show(m.unit, gap);
      const leaders = known.filter((r) => r.value === top.value).map((r) => r.name).join(', ');
      head = known.length === 2
        // "कक्षा 7 13.8" would read as one number.
        ? hindi ? `${last.name} के मुकाबले ${top.name}${/\d[A-H]?$/.test(top.name) ? ' में' : ''} ${by} ज़्यादा।`.replace('लड़के के मुकाबले', 'लड़कों के मुकाबले').replace('लड़कियाँ के मुकाबले', 'लड़कियों के मुकाबले').replace('शिक्षक के मुकाबले', 'शिक्षकों के मुकाबले').replace('छात्र के मुकाबले', 'छात्रों के मुकाबले')
          : `${top.name} ${plural(top.name) ? (m.unit === 'percent' ? 'are' : 'have') : m.unit === 'percent' ? 'is' : 'has'} ${by} ${m.unit === 'percent' ? 'higher' : 'more'} than ${last.name}.`
        : hindi ? `सबसे ज़्यादा ${leaders}, सबसे कम ${known.filter((r) => r.value === last.value).map((r) => r.name).join(', ')}।` : `highest ${leaders}, lowest ${known.filter((r) => r.value === last.value).map((r) => r.name).join(', ')}.`;
    }
  }
  return `${cap(about)}: ${head}\n${rows.map((r) => `- ${cap(r.name)}: ${r.value === null ? (hindi ? 'कुछ दर्ज नहीं' : 'nothing recorded') : `${show(m.unit, r.value)}${r.detail ? ` (${r.detail[lang]})` : ''}`}`).join('\n')}`;
}

export async function answerSides(ctx: AuthContext, q: SidesQuestion, hindi: boolean): Promise<{ reply: string; whens: When[]; reasoned: boolean } | null> {
  const today = attendanceRepository.todayString();
  if (q.whens.some((w) => dates({ when: w }).from > today)) return null;
  // A class nobody is in is a slip, not an empty register.
  for (const s of q.sides.filter((x) => x.className && !q.topics.some((t) => t.kind === 'record' && t.topic.subject === 'enquiries'))) {
    if (await Student.exists({ schoolId: ctx.schoolId, isDeleted: false, ...inClass(s) })) continue;
    const room = sideName({ ...s, gender: null, exam: undefined });
    return { reply: hindi ? `${room.hi} में कोई छात्र दर्ज नहीं है। कक्षा का नाम जाँचें।` : `No students are recorded in ${room.en}. Check the class name.`, whens: q.whens, reasoned: true };
  }
  if (q.sides.some((s) => s.gender) && !(await Student.exists({ schoolId: ctx.schoolId, isDeleted: false, gender: { $in: ['female', 'male'] } }))) {
    return { reply: hindi ? 'छात्रों के रिकॉर्ड में लिंग दर्ज नहीं है, इसलिए लड़के-लड़कियाँ अलग नहीं गिन सकता।' : "Gender isn't recorded for students, so I can't count girls and boys separately.", whens: q.whens, reasoned: true };
  }

  const parts: string[] = [];
  let { whens } = q;
  let reasoned = !q.partial;
  for (const x of q.topics) {
    for (const when of x.kind === 'marks' ? [q.whens[0]] : whens) {
      if (q.lists && x.kind === 'pending') {
        const lists = await Promise.all(q.sides.map(async (s) => pendingNames(ctx, s, dates({ when: asOf(when) }).from, today, hindi, s.gender ? await pupilIds(ctx, s) : undefined)));
        parts.push(q.sides.some((s) => s.gender) ? lists.map((l, i) => `${cap(sideName(q.sides[i])[hindi ? 'hi' : 'en'])} — ${l}`).join('\n\n') : lists.join('\n\n'));
        continue;
      }
      if (q.lists && x.kind !== 'marks' && x.kind !== 'pending') {
        // Payers cannot be listed by class, and a one-sided list would mislead.
        if (x.kind === 'day' && x.topic.ask === 'payers') return null;
        const lists = await Promise.all(q.sides.map((s) => (x.kind === 'record'
          ? answerRecordQuestion(ctx, { ...x.topic, className: s.className, section: s.section, when, followUp: false, assumedToday: false }, hindi)
          : answerDayQuestion(ctx, { ...x.topic, ...s, when, followUp: false }, hindi))));
        if (lists.some((l) => !l)) return null;
        parts.push(lists.join('\n\n'));
        continue;
      }
      let on = x.kind === 'pending' ? asOf(when) : when;
      let m = await compare(ctx, x, q.sides, on);
      if (!m) return null;
      // Nobody said which day, and today's registers are still empty: the last seven days say more.
      const empty = m.figures.every((f) => !f.value);
      if (q.assumedToday && empty && !m.undated && !m.position) {
        on = { kind: 'range', from: shiftDays(today, -6), to: today, label: { en: 'this week', hi: 'इस हफ़्ते' } };
        m = (await compare(ctx, x, q.sides, on))!;
        if (q.topics.length === 1) whens = [on];
      }
      parts.push(writeSides(m, q.sides, on, today, hindi));
      if (q.partial && x.kind === 'day' && !['fees', 'payers'].includes(x.topic.ask) && !q.sides.some((s) => s.gender || s.who === 'teachers')) {
        const why = await attendanceReasons(ctx, q.sides.map((s) => ({ label: cap(sideName(s)[hindi ? 'hi' : 'en']), match: inClass(s) })), on, hindi);
        if (why) { parts.push(why); reasoned = true; }
      }
      // Classes against each other: the subjects behind the gap, and their attendance.
      if (q.partial && x.kind === 'marks' && !q.sides.some((s) => s.exam || s.gender || s.who === 'teachers')) {
        const exams = await examsWithMarks(ctx, x.exam, x.lastYear);
        const last = exams.flatMap((e) => (e.startDate ? [new Date(e.startDate).toISOString().slice(0, 10)] : [])).filter((d) => d <= today).sort().pop();
        const facts = (await Promise.all(q.sides.map(async (s, side) => (await Marks.aggregate<{ _id: string; v: number }>([
          { $match: { schoolId: ctx.schoolId, isDeleted: false, examId: { $in: exams.map((e) => String(e._id)) }, percentage: { $exists: true }, ...inClass(s), ...(x.subject ? { subjectName: subjectPattern(x.subject) } : {}) } },
          { $group: { _id: '$subjectName', v: { $avg: '$percentage' } } },
        ])).map((r) => ({ side, exam: '', subject: r._id, percentage: r.v, on: last }))))).flat();
        const why = await marksReasons(ctx, q.sides.map((s) => ({ label: sideName(s)[hindi ? 'hi' : 'en'], id: null, match: inClass(s) })), facts, today, hindi);
        if (why) { parts.push(why); reasoned = true; }
      }
    }
    if (x.kind === 'pending' && !q.lists) parts.push(await pendingNote(ctx, { className: null, section: null }, today, hindi, whens.some((w) => dates({ when: w }).to < today)));
  }
  return { reply: parts.join('\n\n'), whens, reasoned };
}

/** Asked when two groups were named and nothing to compare. */
export function askWhatForSides(q: SidesQuestion, hindi: boolean): { question: string; options: string[] } {
  const names = q.sides.map((s) => sideName(s)[hindi ? 'hi' : 'en']);
  const byClass = !q.sides.some((s) => s.gender || s.who === 'teachers');
  if (q.sides.some((s) => s.who === 'teachers')) return { question: hindi ? 'किस चीज़ की तुलना करूँ?' : 'What should I compare?', options: hindi ? ['इस हफ़्ते छात्र और शिक्षक की उपस्थिति की तुलना'] : ['Compare students and teachers attendance this week'] };
  return hindi
    ? { question: 'किस चीज़ की तुलना करूँ?', options: ['इस हफ़्ते की उपस्थिति', 'अंक', 'इस महीने की फीस जमा', ...(byClass ? ['इस हफ़्ते का होमवर्क'] : [])].map((x) => `${x}: ${names.join(' और ')} की तुलना`) }
    : { question: 'What should I compare?', options: ['Attendance this week', 'Marks', 'Fees collected this month', ...(byClass ? ['Homework this week'] : [])].map((x) => `${x}: ${names.join(' vs ')}`) };
}
