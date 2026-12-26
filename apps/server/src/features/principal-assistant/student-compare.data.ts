// ── One pupil's two sides, straight from the records ────────────────────────
// No model. Two exams are compared on the subjects marked in both, because an
// average over different subjects would say something about the subjects instead.

import { attendanceRepository } from '../attendance/attendance.repository';
import { Exam } from '../exams/exam.model';
import { FeePayment } from '../fees/fee.payment.model';
import { FeeRecord } from '../fees/fee.model';
import { Marks } from '../marks/marks.model';
import { Student } from '../students/student.model';
import type { AuthContext } from '../../lib/auth-context';
import { classNameVariants } from '../../lib/class-name';
import { between, round, writeComparison, type Figure } from './compare-answer.data';
import { dates } from './day-answer.data';
import { resolveNames } from './nlu/name-index';
import type { When } from './nlu/when';
import { asOf, NOT_YET, pendingNote, pendingOn } from './pending-fees.data';
import { examYear, ofOneYear, yearName, yearStart } from './exam-year.data';
import { escapeRegex } from './query-params';
import { examReasons, feeReasons } from './reasons.data';
import { examPattern, writeSides } from './sides-answer.data';
import type { PupilAsk, PupilQuestion, PupilRef } from './student-compare';
import { subjectPattern } from './subject-name';

interface Pupil { _id: unknown; fullName: string; class: string; section: string }

/** The pupil, or what to say when the name fits nobody or more than one. Null: the word was probably not a name. */
export async function findPupil(ctx: AuthContext, q: Pick<PupilQuestion, 'name' | 'known' | 'className' | 'section'>, hindi: boolean): Promise<Pupil | string | null> {
  const found = q.name ? await resolveNames(ctx.schoolId, [q.name]).catch(() => null) : null;
  const typed = q.known?.name ?? found?.studentName ?? q.name!.text;
  const className = q.known?.className ?? q.className;
  const section = q.known?.section ?? q.section;
  const rows = await Student.find({
    schoolId: ctx.schoolId, isDeleted: false,
    $and: typed.split(/\s+/).filter(Boolean).map((w) => ({ fullName: new RegExp(`(^|\\s)${escapeRegex(w)}`, 'i') })),
    ...(className ? { class: { $in: classNameVariants(className) } } : {}), ...(section ? { section } : {}),
  }).limit(20).select('fullName class section').lean<Pupil[]>();
  const words = typed.toLowerCase().split(/\s+/);
  const exact = rows.filter((p) => p.fullName.toLowerCase() === words.join(' '));
  const whole = rows.filter((p) => words.every((w) => p.fullName.toLowerCase().split(/\s+/).includes(w)));
  const fits = exact.length ? exact : whole.length ? whole : rows;
  if (fits.length === 1) return fits[0];
  if (fits.length) {
    const who = fits.slice(0, 5).map((p) => `${p.fullName} (${p.class}-${p.section})`).join(', ');
    return hindi ? `"${typed}" नाम के एक से ज़्यादा छात्र हैं, जैसे ${who}। पूरा नाम या कक्षा के साथ पूछिए।` : `More than one student is called "${typed}", such as ${who}. Ask again with the full name or the class.`;
  }
  if (q.name && !/[A-Z]/.test(q.name.text)) return null;
  const room = className ? `${className}${section ?? ''}` : '';
  return hindi ? `${room ? `कक्षा ${room} में ` : ''}"${typed}" नाम का कोई छात्र नहीं मिला। वर्तनी जाँचें या पूरा नाम बताएँ।`
    : `No student called "${typed}"${room ? ` in class ${room}` : ''}. Check the spelling, or give the full name.`;
}

/** Nobody by that name, as against several. */
export const isMissing = (found: Pupil | string | null): boolean => found === null || (typeof found === 'string' && /^No student called|नहीं मिला/.test(found));

export interface Mark { exam: string; subject: string; percentage: number }

/** Kept free of the database so the arithmetic can be tested. `marks[i].exam` is one of the two `names`. */
export function writeMarks(title: { en: string; hi: string }, names: [string, string], marks: Mark[], today: string, hindi: boolean): string {
  const by = names.map((n) => {
    const per = new Map<string, number[]>();
    for (const m of marks) if (m.exam === n) per.set(m.subject, [...(per.get(m.subject) ?? []), m.percentage]);
    return new Map([...per].map(([s, v]) => [s, v.reduce((a, b) => a + b, 0) / v.length]));
  });
  const all = [...new Set([...by[0].keys(), ...by[1].keys()])].sort();
  const shared = all.filter((s) => by[0].has(s) && by[1].has(s));
  const both = by[0].size > 0 && by[1].size > 0;
  if (both && !shared.length) {
    const own = names.map((n, i) => `- ${n}: ${[...by[i]].map(([s, v]) => `${s} ${round(v)}%`).join(', ')}`).join('\n');
    return `${title[hindi ? 'hi' : 'en']}: ${hindi ? 'दोनों परीक्षाओं में एक भी विषय समान नहीं है, इसलिए तुलना नहीं हो सकती।' : "the two exams have no subject in common, so they can't be compared."}\n${own}`;
  }
  const figures = by.map((m): Figure => {
    const use = both ? shared : [...m.keys()];
    if (!m.size) return { value: null };
    return {
      value: round(use.reduce((n, s) => n + m.get(s)!, 0) / use.length),
      detail: { en: `${use.length} subject${use.length === 1 ? '' : 's'}`, hi: `${use.length} विषय` },
    };
  });
  const sides = names.map((exam) => ({ className: null, section: null, gender: null, who: 'students' as const, exam }));
  let out = writeSides({ title, unit: 'percent', undated: true, figures }, sides, { kind: 'day', date: today }, today, hindi);
  if (all.length > 1 || !both) {
    const lines = (both ? shared : all).map((s) => `- ${s}: ${names.flatMap((n, i) => (by[i].has(s) ? [hindi ? `${n} में ${round(by[i].get(s)!)}%` : `${round(by[i].get(s)!)}% in ${n}`] : [])).join(', ')}`);
    if (lines.length) out += `\n\n${hindi ? 'विषयवार:' : 'By subject:'}\n${lines.join('\n')}`;
  }
  const alone = both ? all.filter((s) => !shared.includes(s)) : [];
  if (alone.length) {
    const list = alone.map((s) => `${s} (${names[by[0].has(s) ? 0 : 1]}, ${round((by[0].get(s) ?? by[1].get(s))!)}%)`).join(', ');
    out += `\n\n${hindi ? `इनके अंक एक ही परीक्षा में हैं, इसलिए औसत में नहीं गिने: ${list}।` : `Marked in only one of the two, so left out of the averages: ${list}.`}`;
  }
  return out;
}

/** `reasons`: '' when the text itself says why there are none, null when nothing was found. */
interface Answer { text: string; reasons: string | null }

async function marksOf(ctx: AuthContext, who: Pupil, ask: Extract<PupilAsk, { kind: 'marks' }>, why: boolean, today: string, hindi: boolean): Promise<Answer> {
  const label = `${who.fullName} (${who.class}-${who.section})`;
  const title = { en: `${label}, average marks${ask.subject ? ` (${ask.subject})` : ''}`, hi: `${label} के औसत अंक${ask.subject ? ` (${ask.subject})` : ''}` };
  const rows = await Marks.find({
    schoolId: ctx.schoolId, isDeleted: false, studentId: String(who._id), percentage: { $exists: true },
    ...(ask.subject ? { subjectName: subjectPattern(ask.subject) } : {}),
  }).select('examId subjectName percentage componentScores.status').lean<{ examId: string; subjectName: string; percentage: number; componentScores?: { status: string }[] }[]>();
  const exams = await Exam.find({ schoolId: ctx.schoolId, isDeleted: false, _id: { $in: [...new Set(rows.map((r) => r.examId))].filter((id) => /^[a-f\d]{24}$/i.test(id)) } })
    .select('name startDate createdAt').lean<{ _id: unknown; name: string; startDate?: Date; createdAt?: Date }[]>();

  const start = await yearStart(ctx);
  let groups: { name: string; ids: string[] }[];
  if (ask.exams) {
    groups = ask.exams.map((asked) => {
      const fit = ofOneYear(exams.filter((e) => examPattern(asked).test(e.name)), start);
      const names = [...new Set(fit.map((e) => e.name))];
      return { name: names.length === 1 ? names[0] : names.length ? `${asked} (${names.join(', ')})` : asked, ids: fit.map((e) => String(e._id)) };
    });
  } else {
    const time = (e: (typeof exams)[number]) => new Date(e.startDate ?? e.createdAt ?? 0).getTime();
    let order = [...exams].sort((a, b) => time(b) - time(a));
    if (ask.into) {
      const at = order.findIndex((e) => examPattern(ask.into!).test(e.name));
      if (at < 0) return { reasons: '', text: hindi ? `${label} के ${ask.into} के अंक दर्ज नहीं हैं।` : `${label} has no ${ask.into} marks recorded.` };
      if (at === order.length - 1) return { reasons: '', text: hindi ? `${order[at].name} से पहले की किसी परीक्षा में ${label} के अंक दर्ज नहीं हैं, इसलिए तुलना नहीं हो सकती।` : `${label} has no marks from before ${order[at].name}, so there is nothing to compare them with.` };
      order = order.slice(at);
    }
    const latest = order.slice(0, 2);
    if (latest.length < 2) {
      const only = latest[0]?.name;
      return { reasons: '', text: hindi ? (only ? `${label} के अंक अभी एक ही परीक्षा (${only}) के दर्ज हैं, इसलिए तुलना नहीं हो सकती।` : `${label} के कोई अंक दर्ज नहीं हैं।`)
        : only ? `${label} has marks for only one exam so far (${only}), so there is nothing to compare them with.` : `No marks are recorded for ${label}.` };
    }
    groups = latest.reverse().map((e) => ({ name: e.name, ids: [String(e._id)] }));
    // The same exam in two years is told apart by the year.
    if (groups[0].name === groups[1].name) {
      const years = latest.map((e) => examYear(e, start));
      groups = groups.map((g, i) => ({ ...g, name: `${g.name} (${years[0] !== years[1] && years[i] !== null ? yearName(years[i]!) : i + 1})` }));
    }
  }
  const marks = groups.flatMap((g) => rows.filter((r) => g.ids.includes(r.examId)).map((r) => ({ exam: g.name, subject: r.subjectName, percentage: r.percentage })));
  const names: [string, string] = [groups[0].name, groups[1].name];
  const facts = why ? groups.flatMap((g, side) => rows.filter((r) => g.ids.includes(r.examId)).map((r) => {
    const start = exams.find((e) => String(e._id) === r.examId)?.startDate;
    return { side, exam: g.name, subject: r.subjectName, percentage: r.percentage, missed: !!r.componentScores?.some((c) => c.status === 'absent' || c.status === 'medical'), on: start ? new Date(start).toISOString().slice(0, 10) : undefined };
  })) : [];
  return { text: writeMarks(title, names, marks, today, hindi), reasons: why ? await examReasons(ctx, { label, id: String(who._id) }, names, facts, today, hindi) : null };
}

async function feesOf(ctx: AuthContext, who: Pupil, ask: Extract<PupilAsk, { kind: 'fees' }>, today: string, hindi: boolean): Promise<string> {
  const label = `${who.fullName} (${who.class}-${who.section})`;
  const id = String(who._id);
  if (dates({ when: ask.now }).to > today) return NOT_YET[hindi ? 'hi' : 'en'];
  const base = { schoolId: ctx.schoolId, isDeleted: false, studentId: id };
  if (!(await FeeRecord.exists(base)) && !(await FeePayment.exists(base))) return hindi ? `${label} की कोई फीस दर्ज नहीं है।` : `No fees are recorded for ${label}.`;
  const parts: string[] = [];
  if (ask.paid) {
    const [a, b] = await Promise.all([ask.now, ask.before].map(async (when) => {
      const rows = await FeePayment.find({ ...base, paymentDate: between(when) }).select('amount').lean<{ amount: number }[]>();
      return { when, value: rows.reduce((n, r) => n + r.amount, 0), detail: { en: `${rows.length} payment${rows.length === 1 ? '' : 's'}`, hi: `${rows.length} भुगतान` } };
    }));
    parts.push(writeComparison({ title: { en: `${label}, fees paid`, hi: `${label} की जमा फीस` }, unit: 'money' }, a, b, today, hindi));
  }
  if (ask.pending) {
    const none = { className: null, section: null };
    const [a, b] = await Promise.all([ask.now, ask.before].map(async (w: When) => {
      const when = asOf(w);
      const owed = await pendingOn(ctx, none, dates({ when }).from, [id]);
      return { when, value: owed.amount, detail: { en: `${owed.fees} unpaid fee${owed.fees === 1 ? '' : 's'}`, hi: `${owed.fees} बाकी फीस` } };
    }));
    parts.push(writeComparison({ title: { en: `${label}, fees pending`, hi: `${label} की बाकी फीस` }, unit: 'money', position: true }, a, b, today, hindi));
    parts.push(await pendingNote(ctx, none, today, hindi, true, [id]));
  }
  return parts.join('\n\n');
}

export async function answerPupilComparison(ctx: AuthContext, q: PupilQuestion, hindi: boolean): Promise<{ reply: string; pupil: PupilRef | null; reasoned: boolean } | null> {
  const who = await findPupil(ctx, q, hindi);
  if (!who) return null;
  if (typeof who === 'string') return { reply: who, pupil: null, reasoned: true };
  const today = attendanceRepository.todayString();
  const side = { label: `${who.fullName} (${who.class}-${who.section})`, id: String(who._id), match: { studentId: String(who._id) } };
  const { text, reasons } = q.ask.kind === 'marks' ? await marksOf(ctx, who, q.ask, q.partial, today, hindi)
    : { text: await feesOf(ctx, who, q.ask, today, hindi), reasons: q.partial ? await feeReasons(ctx, [side], today, hindi) : null };
  return { reply: reasons ? `${text}\n\n${reasons}` : text, reasoned: !q.partial || reasons !== null, pupil: { name: who.fullName, className: who.class, section: who.section } };
}
