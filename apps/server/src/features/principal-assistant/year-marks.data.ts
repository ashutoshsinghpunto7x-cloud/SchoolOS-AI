// ── Marks this school year against last year ────────────────────────────────
// Exams are matched by name ("Half Yearly 2025-26" and "Half Yearly 2026-27"), so
// a year with only its unit tests is not set against one with its annual exam.

import { Exam } from '../exams/exam.model';
import { Marks } from '../marks/marks.model';
import type { AuthContext } from '../../lib/auth-context';
import { round, writeComparison, type Figure } from './compare-answer.data';
import type { YearMarks } from './compare-question';
import { cap, dates } from './day-answer.data';
import type { When } from './nlu/when';
import { inRoom, writeReasons } from './reasons.data';
import { examPattern } from './sides-answer.data';
import { findPupil } from './student-compare.data';
import { subjectPattern } from './subject-name';

export interface YearRow { year: 0 | 1; exam: string; subject: string; room: string; student: string; percentage: number }
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
export const plainExam = (name: string) => name.toLowerCase().replace(/\b20\d\d(?:\s*[-/–]\s*(?:20)?\d\d)?\b/g, ' ').replace(/[^\p{L}\p{M}\d]+/gu, ' ').trim();

/** Kept free of the database so the arithmetic can be tested. Year 0 is the later one. */
export function writeYearMarks(all: YearRow[], about: { title: { en: string; hi: string }; person: boolean; className: boolean; why: boolean }, now: When, before: When, today: string, hindi: boolean): { text: string; reasoned: boolean } {
  const names = [0, 1].map((y) => new Set(all.filter((r) => r.year === y).map((r) => plainExam(r.exam))));
  const shared = [...names[0]].filter((n) => names[1].has(n));
  const rows = shared.length ? all.filter((r) => shared.includes(plainExam(r.exam))) : all;
  const of = (y: number, keep: (r: YearRow) => boolean = () => true) => rows.filter((r) => r.year === y && keep(r));
  const figure = (y: number): Figure => {
    const own = of(y);
    if (!own.length) return { value: null };
    const n = new Set(own.map((r) => r.student)).size;
    return { value: round(mean(own.map((r) => r.percentage))), detail: about.person ? { en: `${own.length} paper${own.length === 1 ? '' : 's'}`, hi: `${own.length} पेपर` } : { en: `${n} student${n === 1 ? '' : 's'}`, hi: `${n} छात्र` } };
  };
  const [a, b] = [figure(0), figure(1)];
  let text = writeComparison({ title: about.title, unit: 'percent' }, { ...a, when: now }, { ...b, when: before }, today, hindi);
  const moves = (key: (r: YearRow) => string) => [...new Set(of(0).map(key))].flatMap((k) => {
    const [x, y] = [of(0, (r) => key(r) === k), of(1, (r) => key(r) === k)];
    return x.length && y.length ? [{ k, x: round(mean(x.map((r) => r.percentage))), y: round(mean(y.map((r) => r.percentage))) }] : [];
  }).sort((p, q) => Math.abs(q.x - q.y) - Math.abs(p.x - p.y));
  const subjects = moves((r) => r.subject);
  if (subjects.length > 1) text += `\n\n${hindi ? 'विषयवार (पिछले साल से इस साल):' : 'By subject (earlier year to later):'}\n${subjects.slice(0, 8).map((s) => `- ${s.k}: ${s.y}% ${hindi ? 'से' : 'to'} ${s.x}%`).join('\n')}`;
  if (a.value === null || b.value === null) return { text, reasoned: true };
  const notes = [shared.length
    ? (hindi ? `सिर्फ़ वही परीक्षाएँ गिनी हैं जो दोनों साल हुईं: ${[...new Set(of(0).map((r) => r.exam))].join(', ')}।` : `Only exams held in both years are counted: ${[...new Set(of(0).map((r) => r.exam))].join(', ')}.`)
    : (hindi ? 'दोनों साल एक ही नाम की कोई परीक्षा नहीं है, इसलिए यह तुलना मोटी है।' : 'No exam has the same name in both years, so this is only a rough comparison.')];
  if (about.person) notes.push(hindi ? 'पिछले साल कक्षा और पेपर अलग हो सकते हैं।' : 'The class and papers may have been different last year.');
  else if (about.className) notes.push(hindi ? 'पिछले साल इस कक्षा में दूसरे छात्र थे।' : 'Last year this class had different students in it.');
  text += `\n\n${notes.join(' ')}`;
  if (!about.why) return { text, reasoned: true };
  const lines: string[] = [];
  if (subjects.length > 1 && subjects[0].x !== subjects[0].y) lines.push(hindi ? `सबसे बड़ा बदलाव ${subjects[0].k} में: ${subjects[0].y}% से ${subjects[0].x}%।` : `The biggest change is in ${subjects[0].k}: ${subjects[0].y}% to ${subjects[0].x}%.`);
  const rooms = about.person || about.className ? [] : moves((r) => r.room).filter((r) => r.x !== r.y).slice(0, 4);
  if (rooms.length) lines.push(`${hindi ? 'जिन कक्षाओं में सबसे ज़्यादा बदलाव' : 'Classes that changed most'}: ${rooms.map((r) => `${r.k} (${r.y}% ${hindi ? 'से' : 'to'} ${r.x}%)`).join(', ')}${hindi ? '।' : '.'}`);
  const exams = shared.length > 1 ? moves((r) => plainExam(r.exam)).filter((r) => r.x !== r.y).slice(0, 3) : [];
  if (exams.length) lines.push(`${hindi ? 'परीक्षावार' : 'By exam'}: ${exams.map((r) => `${cap(r.k)} (${r.y}% ${hindi ? 'से' : 'to'} ${r.x}%)`).join(', ')}${hindi ? '।' : '.'}`);
  const why = writeReasons(lines, hindi);
  return { text: why ? `${text}\n\n${why}` : text, reasoned: !!why };
}

export async function answerYearMarks(ctx: AuthContext, q: YearMarks, now: When, before: When, why: boolean, today: string, hindi: boolean): Promise<{ text: string; reasoned: boolean }> {
  const pupil = q.name ? await findPupil(ctx, { name: q.name, known: null, className: q.className, section: q.section }, hindi) : null;
  if (typeof pupil === 'string') return { text: pupil, reasoned: true };
  if (q.name && !pupil) return { text: hindi ? `"${q.name.text}" नाम का कोई छात्र नहीं मिला। वर्तनी जाँचें या पूरा नाम बताएँ।` : `No student called "${q.name.text}". Check the spelling, or give the full name.`, reasoned: true };
  const exams = await Exam.find({ schoolId: ctx.schoolId, isDeleted: false, ...(q.exam ? { name: examPattern(q.exam) } : {}) }).select('name startDate createdAt').lean<{ _id: unknown; name: string; startDate?: Date; createdAt?: Date }[]>();
  const [n, b] = [dates({ when: now }), dates({ when: before })];
  // The whole of last year is looked at: the exams are matched by name, not by date.
  const lastDay = new Date(Date.parse(`${n.from}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const year = new Map(exams.flatMap((e): [string, { year: 0 | 1; name: string }][] => {
    const at = e.startDate ?? e.createdAt;
    if (!at) return [];
    const d = new Date(new Date(at).getTime() + 330 * 60_000).toISOString().slice(0, 10);
    return d >= n.from && d <= n.to ? [[String(e._id), { year: 0, name: e.name }]] : d >= b.from && d <= lastDay ? [[String(e._id), { year: 1, name: e.name }]] : [];
  }));
  const rows = await Marks.find({
    schoolId: ctx.schoolId, isDeleted: false, examId: { $in: [...year.keys()] }, percentage: { $exists: true },
    ...(pupil ? { studentId: String(pupil._id) } : inRoom(q.className, q.section)), ...(q.subject ? { subjectName: subjectPattern(q.subject) } : {}),
  }).select('examId studentId class section subjectName percentage').limit(150000).lean<{ examId: string; studentId: string; class: string; section: string; subjectName: string; percentage: number }[]>();
  const who = pupil ? `${pupil.fullName} (${pupil.class}-${pupil.section})` : q.className ? { en: `class ${q.className}${q.section ?? ''}`, hi: `कक्षा ${q.className}${q.section ?? ''}` } : null;
  const label = (lang: 'en' | 'hi') => [typeof who === 'string' ? who : who?.[lang], q.subject, q.exam].filter(Boolean).join(', ');
  const title = { en: `Average marks${label('en') ? ` (${label('en')})` : ''}`, hi: `औसत अंक${label('hi') ? ` (${label('hi')})` : ''}` };
  const span: When = before.kind === 'range' ? { ...before, to: lastDay } : before;
  return writeYearMarks(rows.map((r) => ({ year: year.get(r.examId)!.year, exam: year.get(r.examId)!.name, subject: r.subjectName, room: `${r.class}-${r.section}`, student: r.studentId, percentage: r.percentage })),
    { title, person: !!pupil, className: !!q.className, why }, now, span, today, hindi);
}
