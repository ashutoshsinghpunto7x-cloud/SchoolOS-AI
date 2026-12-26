// ── One pupil against another, straight from the records ────────────────────
// No model. Marks are averaged only over the papers both have, because an extra
// subject or exam would otherwise decide who looks better.

import { shiftDays } from './date-range';
import { Attendance } from '../attendance/attendance.model';
import { attendanceRepository } from '../attendance/attendance.repository';
import { Exam } from '../exams/exam.model';
import { FeePayment } from '../fees/fee.payment.model';
import { FeeRecord } from '../fees/fee.model';
import { Marks } from '../marks/marks.model';
import { HomeworkDone } from '../parent-workspace/homework-done.model';
import { SchoolPost } from '../school-posts/school-post.model';
import { Student } from '../students/student.model';
import type { AuthContext } from '../../lib/auth-context';
import { classNameVariants } from '../../lib/class-name';
import { between, pct, personMeasure, round, studentRows, type Figure, type Unit } from './compare-answer.data';
import { cap, dates, spanName } from './day-answer.data';
import type { When } from './nlu/when';
import { examYear, ofOneYear, yearOfDay, yearStart } from './exam-year.data';
import { asOf, pendingNote, pendingOn } from './pending-fees.data';
import { absenceReasons, feeReasons, inRoom, marksReasons, type MarkFact, type ReasonSide } from './reasons.data';
import { examPattern, writeSides } from './sides-answer.data';
import type { PupilRef } from './student-compare';
import { findPupil, isMissing } from './student-compare.data';
import type { VersusQuestion, VersusTopic } from './versus-question';
import { subjectPattern } from './subject-name';

interface Person { /** Their class last year, when that is the year asked about. */ then?: { className: string; section: string }; /** Everyone in the class, for its average. */ group?: string[]; label: string; ref: PupilRef; id: string | null; room: string; attendance?: (w: When) => Promise<Figure> }
export interface Paper { person: number; exam: string; subject: string; percentage: number; missed?: boolean; on?: string }

const asSide = (label: string) => ({ className: null, section: null, gender: null, who: 'students' as const, exam: label });
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/** "कक्षा 6A का औसत के मुकाबले" is not Hindi. */
const sidesText = (m: Parameters<typeof writeSides>[0], labels: string[], when: When, today: string, hindi: boolean): string =>
  writeSides(m, labels.map(asSide), when, today, hindi).replace('का औसत के मुकाबले', 'के औसत के मुकाबले').replace(/का औसत का रिकॉर्ड/, 'के औसत का रिकॉर्ड');

/** Kept free of the database so the arithmetic can be tested. */
export function writePapers(labels: string[], papers: Paper[], about: { exam: string | null; subject: string | null; sameClass: boolean; average?: boolean; lastYear?: boolean; /** How many students each average is over. */ sizes?: (number | null)[] }, today: string, hindi: boolean): string {
  const key = (p: Paper) => `${p.exam.toLowerCase().replace(/[\s-]+/g, ' ').trim()}|${p.subject.toLowerCase().trim()}`;
  const own = labels.map((_l, i) => new Map(papers.filter((p) => p.person === i).map((p) => [key(p), p])));
  const everyone = own.filter((m) => m.size);
  const shared = everyone.length > 1 ? [...everyone[0].keys()].filter((k) => everyone.every((m) => m.has(k))) : [];
  const topic = (last: string) => { const list = [about.subject, about.exam, about.lastYear && last].filter(Boolean).join(', '); return list ? ` (${list})` : ''; };
  const title = { en: `Average marks${topic('last year')}`, hi: `औसत अंक${topic('पिछला साल')}` };
  if (everyone.length > 1 && !shared.length) {
    return `${title[hindi ? 'hi' : 'en']}: ${hindi ? 'दोनों का कोई भी पेपर (एक ही परीक्षा और विषय) समान नहीं है, इसलिए तुलना नहीं हो सकती।' : "they have no exam and subject in common, so they can't be compared."}\n${
      labels.map((l, i) => `- ${l}: ${own[i].size ? [...own[i].values()].map((p) => `${p.subject} (${p.exam}) ${round(p.percentage)}%`).join(', ') : hindi ? 'कुछ दर्ज नहीं' : 'nothing recorded'}`).join('\n')}`;
  }
  const used = (m: Map<string, Paper>) => (shared.length ? shared.map((k) => m.get(k)!) : [...m.values()]);
  const figures = own.map((m, i): Figure => {
    const size = about.sizes?.[i];
    if (!m.size) return { value: null };
    const rows = used(m);
    return { value: round(mean(rows.map((p) => p.percentage))), detail: { en: `${rows.length} paper${rows.length === 1 ? '' : 's'}${size ? `, class of ${size}` : ''}`, hi: `${rows.length} पेपर${size ? `, कक्षा में ${size} छात्र` : ''}` } };
  });
  let out = sidesText({ title, unit: 'percent', undated: true, figures }, labels, { kind: 'day', date: today }, today, hindi);
  const exams = [...new Set(everyone.flatMap((m) => used(m).map((p) => p.exam)))];
  const subjects = [...new Set(everyone.flatMap((m) => used(m).map((p) => p.subject)))].sort();
  if (shared.length && subjects.length > 1) {
    const lines = subjects.map((s) => `- ${s}: ${labels.flatMap((l, i) => {
      const rows = own[i].size ? used(own[i]).filter((p) => p.subject.toLowerCase() === s.toLowerCase()) : [];
      return rows.length ? [`${l.replace(/ \([^()]*\)$/, '')} ${round(mean(rows.map((p) => p.percentage)))}%`] : [];
    }).join(', ')}`);
    out += `\n\n${hindi ? 'विषयवार:' : 'By subject:'}\n${lines.join('\n')}`;
  }
  const notes: string[] = [];
  if (!about.exam && exams.length) notes.push(hindi ? `इन परीक्षाओं से: ${exams.join(', ')}।` : `From ${exams.join(', ')}.`);
  if (shared.length && everyone.some((m) => m.size > shared.length)) notes.push(hindi ? `सिर्फ़ वही पेपर गिने हैं जिनके अंक ${labels.length === 2 ? 'दोनों' : 'सब'} के दर्ज हैं।` : `Only papers they ${labels.length === 2 ? 'both' : 'all'} have marks for are counted.`);
  if (!about.sameClass && shared.length) notes.push(about.average ? (hindi ? 'औसत दूसरी कक्षा का है, इसलिए पेपर एक जैसे नहीं थे।' : 'The average is of another class, so the papers were not the same.') : hindi ? 'ये अलग-अलग कक्षाओं में हैं, इसलिए इनके पेपर एक जैसे नहीं थे।' : 'They are in different classes, so their papers were not the same.');
  return notes.length ? `${out}\n\n${notes.join(' ')}` : out;
}

async function papersOf(ctx: AuthContext, people: Person[], x: Extract<VersusTopic, { kind: 'marks' }>): Promise<Paper[]> {
  const rows = await Marks.find({
    schoolId: ctx.schoolId, isDeleted: false, studentId: { $in: people.flatMap((p) => p.group ?? [p.id]) }, percentage: { $exists: true },
    ...(x.subject ? { subjectName: subjectPattern(x.subject) } : {}),
  }).select('examId studentId subjectName percentage componentScores.status').lean<{ examId: string; studentId: string; subjectName: string; percentage: number; componentScores?: { status: string }[] }[]>();
  const start = await yearStart(ctx);
  const all = await Exam.find({
    schoolId: ctx.schoolId, isDeleted: false, _id: { $in: [...new Set(rows.map((r) => r.examId))].filter((id) => /^[a-f\d]{24}$/i.test(id)) },
    ...(x.exam ? { name: examPattern(x.exam) } : {}),
  }).select('name startDate createdAt').lean<{ _id: unknown; name: string; startDate?: Date; createdAt?: Date }[]>();
  // Only one school year: last year's half yearly is not this year's.
  const theirs = new Set(rows.filter((r) => people.some((p) => p.id === r.studentId)).map((r) => r.examId));
  const year = ofOneYear(all.filter((e) => theirs.has(String(e._id))), start, x.lastYear ? yearOfDay(attendanceRepository.todayString(), start) - 1 : undefined).map((e) => examYear(e, start));
  const exams = all.filter((e) => year.includes(examYear(e, start)));
  const exam = new Map(exams.map((e) => [String(e._id), e]));
  const of = (r: (typeof rows)[number], person: number): Paper[] => {
    const e = exam.get(r.examId);
    return e ? [{ person, exam: e.name, subject: r.subjectName, percentage: r.percentage, ...(r.componentScores?.some((c) => c.status === 'absent' || c.status === 'medical') ? { missed: true } : {}), ...(e.startDate ? { on: new Date(e.startDate).toISOString().slice(0, 10) } : {}) }] : [];
  };
  const key = (p: Paper) => `${p.exam}|${p.subject}`.toLowerCase();
  const own = people.flatMap((p, i) => (p.group ? [] : rows.filter((r) => r.studentId === p.id).flatMap((r) => of(r, i))));
  const asked = new Set(own.map(key));
  // A class average is taken paper by paper, and only over the papers the pupil has marks in.
  const averages = people.flatMap((p, i) => {
    if (!p.group) return [];
    const members = new Set(p.group);
    const per = new Map<string, Paper[]>();
    for (const paper of rows.filter((r) => members.has(r.studentId)).flatMap((r) => of(r, i))) if (asked.has(key(paper))) per.set(key(paper), [...(per.get(key(paper)) ?? []), paper]);
    // A paper only this pupil has marks in has no average to be set against.
    const alone = new Set(people.flatMap((q) => (q.id ? [q.id] : [])));
    const others = new Set(rows.filter((r) => members.has(r.studentId) && !alone.has(r.studentId)).flatMap((r) => of(r, i)).map(key));
    return [...per.entries()].filter(([k]) => others.has(k)).map(([, v]) => v).map((v): Paper => ({ person: i, exam: v[0].exam, subject: v[0].subject, percentage: mean(v.map((q) => q.percentage)), on: v[0].on }));
  });
  return [...own, ...averages];
}

/** Homework given to their class in the period, and how much of it a parent ticked. */
async function homework(ctx: AuthContext, people: Person[], subject: string | null, when: When, today: string, hindi: boolean): Promise<string> {
  const lang = hindi ? 'hi' : 'en';
  const posts = await SchoolPost.find({ schoolId: ctx.schoolId, isDeleted: false, kind: 'homework', createdAt: between(when), ...(subject ? { subject: subjectPattern(subject) } : {}) })
    .sort({ createdAt: 1 }).limit(2000).select('title subject classes').lean<{ _id: unknown; title: string; subject?: string; classes: { class: string; section: string }[] }[]>();
  const everyone = people.flatMap((p) => p.group ?? [p.id!]);
  const done = await HomeworkDone.find({ schoolId: ctx.schoolId, studentId: { $in: everyone }, postId: { $in: posts.map((p) => String(p._id)) } }).select('studentId postId').lean<{ studentId: string; postId: string }[]>();
  const ticked = new Set(done.map((d) => `${d.studentId}|${d.postId}`));
  const given = people.map((p) => {
    const [className, section] = p.then ? [p.then.className, p.then.section] : p.room ? p.room.split(/-(?=[^-]*$)/) : ['', ''];
    const variants = new Set(classNameVariants(className).map((v) => v.toLowerCase()));
    return posts.filter((h) => !h.classes.length || h.classes.some((c) => variants.has(c.class.toLowerCase()) && (!section || c.section.toUpperCase() === section.toUpperCase())));
  });
  const figures = people.map((p, i): Figure => {
    if (!given[i].length) return { value: null };
    const ids = p.group ?? [p.id!];
    const n = given[i].reduce((sum, h) => sum + ids.filter((id) => ticked.has(`${id}|${String(h._id)}`)).length, 0);
    return { value: pct(n, given[i].length * ids.length), detail: p.group ? { en: `${given[i].length} given`, hi: `${given[i].length} दिए गए` } : { en: `${n} of ${given[i].length}`, hi: `${given[i].length} में से ${n}` } };
  });
  const title = { en: `Homework ticked as done${subject ? ` (${subject})` : ''}`, hi: `पूरा किया गया होमवर्क${subject ? ` (${subject})` : ''}` };
  const note = hindi ? 'यह अभिभावकों के ऐप में लगाए गए टिक से है। जिस पर टिक नहीं है, वह होमवर्क भी हो चुका हो सकता है।' : 'This comes from the ticks parents make in their app. Homework without a tick may still have been done.';
  const span = spanName({ when }, today, hindi);
  let out: string;
  if (people.length > 1) out = sidesText({ title, unit: 'percent', figures }, people.map((p) => p.label), when, today, hindi);
  else {
    const [f] = figures;
    if (f.value === null) return hindi ? `${cap(span)}: ${people[0].label} की कक्षा को कोई ${subject ? `${subject} का ` : ''}होमवर्क दर्ज नहीं है।` : `${cap(span)}: no ${subject ? `${subject} ` : ''}homework is recorded for the class of ${people[0].label}.`;
    out = hindi ? `${people[0].label}, ${span}: ${given[0].length} होमवर्क दिए गए, ${Math.round((f.value / 100) * given[0].length)} पूरे।` : `${people[0].label}, ${span}: ${f.detail!.en} homework task${given[0].length === 1 ? '' : 's'} ticked as done.`;
  }
  const missing = people.flatMap((p, i) => {
    if (p.group) return [];
    const left = given[i].filter((h) => !ticked.has(`${p.id}|${String(h._id)}`));
    return left.length ? [`- ${p.label}: ${left.slice(0, 6).map((h) => `${h.subject ? `${h.subject}: ` : ''}${h.title}`).join(', ')}${left.length > 6 ? (hindi ? ` और ${left.length - 6}` : ` and ${left.length - 6} more`) : ''}`] : [];
  });
  if (missing.length) out += `\n\n${{ en: 'Not ticked yet:', hi: 'अभी टिक नहीं:' }[lang]}\n${missing.join('\n')}`;
  return `${out}\n\n${note}`;
}

const NOUN: Record<string, { en: string; hi: string }> = {
  came: { en: 'Attendance', hi: 'उपस्थिति' }, absent: { en: 'Days absent', hi: 'अनुपस्थित दिन' }, late: { en: 'Days late', hi: 'देर से आने के दिन' },
};
const DAY_STATUS = {
  present: { en: 'present', hi: 'उपस्थित' }, half_day: { en: 'present for a half day', hi: 'आधे दिन उपस्थित' },
  late: { en: 'came late', hi: 'देर से आए' }, absent: { en: 'absent', hi: 'अनुपस्थित' },
};

async function attendance(ctx: AuthContext, people: Person[], ask: 'came' | 'absent' | 'late', when: When, today: string, hindi: boolean): Promise<string> {
  const { from, to } = dates({ when });
  const lang = hindi ? 'hi' : 'en';
  const counts = await Promise.all(people.map((p) => (p.id || p.group
    ? studentRows({ schoolId: ctx.schoolId, isDeleted: false, studentId: p.group ? { $in: p.group } : p.id, date: { $gte: from, $lte: to } }) : null)));
  // One day is present or absent, not a percentage.
  if (when.kind === 'day') {
    const lines = await Promise.all(people.map(async (p, i) => {
      const n = counts[i];
      if (p.group) return `- ${cap(p.label)}: ${!n?.total ? (hindi ? 'कुछ दर्ज नहीं' : 'nothing recorded') : hindi ? `${n.total} में से ${n.came} उपस्थित (${pct(n.came, n.total)}%)` : `${n.came} of ${n.total} present (${pct(n.came, n.total)}%)`}`;
      const teacher = p.attendance ? await p.attendance(when) : null;
      const status = n ? (!n.total ? null : n.late ? 'late' : n.came ? 'present' : n.absent ? 'absent' : null) : teacher?.value == null ? null : teacher.value > 0 ? 'present' : 'absent';
      return `- ${p.label}: ${status ? DAY_STATUS[status][lang] : hindi ? 'कुछ दर्ज नहीं' : 'nothing recorded'}`;
    }));
    return `${cap(`${NOUN.came[lang]}, ${spanName({ when }, today, hindi)}`)}:\n${lines.join('\n')}`;
  }
  const figures = await Promise.all(people.map(async (p, i): Promise<Figure> => {
    const n = counts[i];
    if (!n) return ask === 'came' && p.attendance ? p.attendance(when) : { value: null };
    if (!n.total) return { value: null };
    if (p.group) return ask === 'came' ? { value: pct(n.came, n.total), detail: { en: `${p.group.length} students`, hi: `${p.group.length} छात्र` } } : { value: round(n[ask] / p.group.length), detail: { en: 'per student', hi: 'प्रति छात्र' } };
    return ask === 'came' ? { value: pct(n.came, n.total), detail: { en: `${n.came} of ${n.total} days`, hi: `${n.total} में से ${n.came} दिन` } }
      : { value: n[ask], detail: { en: `of ${n.total} marked days`, hi: `${n.total} दर्ज दिनों में` } };
  }));
  if (people.length === 1) {
    const [f] = figures;
    return `${people[0].label}, ${spanName({ when }, today, hindi)}: ${f.value === null ? (hindi ? 'कुछ दर्ज नहीं।' : 'nothing recorded.') : hindi ? `${f.detail!.hi} ${f.value} अनुपस्थित।` : `absent on ${f.value} ${f.detail!.en}.`}`;
  }
  const unit: Unit = ask === 'came' ? 'percent' : 'count';
  return sidesText({ title: NOUN[ask], unit, figures }, people.map((p) => p.label), when, today, hindi);
}

/** Who was in which class last year, from that year's marks and registers. */
async function lastYearRooms(ctx: AuthContext, today: string) {
  const start = await yearStart(ctx);
  const year = yearOfDay(today, start) - 1;
  const exams = (await Exam.find({ schoolId: ctx.schoolId, isDeleted: false }).select('startDate createdAt').lean<{ _id: unknown; startDate?: Date; createdAt?: Date }[]>()).filter((e) => examYear(e, start) === year).map((e) => String(e._id));
  const marks = { schoolId: ctx.schoolId, isDeleted: false, examId: { $in: exams } };
  const days = { schoolId: ctx.schoolId, isDeleted: false, date: { $gte: `${year}${start}`, $lt: `${year + 1}${start}` } };
  return {
    of: async (studentId: string) => {
      const row = await Marks.findOne({ ...marks, studentId }).sort({ _id: -1 }).select('class section').lean<{ class: string; section: string }>()
        ?? await Attendance.findOne({ ...days, studentId }).sort({ date: -1 }).select('class section').lean<{ class: string; section: string }>();
      return row ? { className: row.class, section: row.section } : null;
    },
    members: async (className: string, section: string | null): Promise<string[]> => {
      const [a, b] = await Promise.all([Marks.distinct('studentId', { ...marks, ...inRoom(className, section) }), Attendance.distinct('studentId', { ...days, ...inRoom(className, section) })]);
      return [...new Set([...a, ...b].map(String))];
    },
  };
}

export async function answerVersus(ctx: AuthContext, q: VersusQuestion, hindi: boolean): Promise<{ reply: string; people: PupilRef[]; whens: When[]; reasoned: boolean } | null> {
  const today = attendanceRepository.todayString();
  if (q.whens.some((w) => dates({ when: w }).from > today)) return null;
  const teachersFit = q.topics.every((x) => x.kind === 'attendance' && x.ask === 'came');
  const people: Person[] = [];
  // Last year's class is the one written on last year's records, not today's.
  const past = q.topics.some((x) => x.kind === 'marks' && x.lastYear) || q.whens.some((w) => w.kind === 'range' && w.label.en === 'last year') ? await lastYearRooms(ctx, today) : null;
  const stop = (reply: string) => ({ reply, people: [], whens: q.whens, reasoned: true });
  for (const p of q.people) {
    if (p.group) {
      // The class named, or the one the pupil is in.
      const like = people.find((x) => x.id);
      if (past && like && !like.then && !p.className) return stop(hindi ? `${like.label} का पिछले साल का कोई रिकॉर्ड नहीं है, इसलिए पिछले साल की कक्षा के औसत से तुलना नहीं हो सकती।` : `Nothing is recorded for ${like.label} last year, so there is no class average from last year to set them against.`);
      const className = p.className ?? (past ? like?.then?.className : p.known?.className ?? like?.ref.className);
      const section = p.className ? p.section : past ? like?.then?.section : p.known?.className ? p.known.section : like?.ref.section;
      if (!className) return stop(hindi ? 'कक्षा का औसत छात्रों से ही मिलाया जा सकता है। छात्र का पूरा नाम बताएँ।' : "A class average can only be set against a student. Give the student's full name.");
      const members = past ? await past.members(className, section ?? null)
        : (await Student.find({ schoolId: ctx.schoolId, isDeleted: false, ...inRoom(className, section ?? null) }).select('_id').lean<{ _id: unknown }[]>()).map((m) => String(m._id));
      const room = `${className}${section ?? ''}`;
      if (!members.length) return stop(hindi ? past ? `पिछले साल कक्षा ${room} का कोई रिकॉर्ड नहीं है।` : `कक्षा ${room} में कोई छात्र दर्ज नहीं है। कक्षा का नाम जाँचें।` : past ? `Nothing is recorded for class ${room} last year.` : `No students are recorded in class ${room}. Check the class name.`);
      people.push({ label: hindi ? `कक्षा ${room} का औसत` : `class ${room} average`, id: null, room: `${className}-${section ?? ''}`, group: members, ref: { group: true, name: room, ...(past && !p.className ? {} : { className, section: section ?? undefined }) } });
      continue;
    }
    let found = await findPupil(ctx, p, hindi);
    // The class was said about the other one.
    if (isMissing(found) && p.className && q.people.length > 1) {
      const anywhere = await findPupil(ctx, { ...p, className: null, section: null }, hindi);
      if (anywhere && typeof anywhere !== 'string') found = anywhere;
    }
    if (found && typeof found !== 'string') {
      const then = past ? await past.of(String(found._id)) : null;
      const room = then ? `${then.className}-${then.section}` : `${found.class}-${found.section}`;
      people.push({ label: `${found.fullName} (${room})`, id: String(found._id), room, ref: { name: found.fullName, className: found.class, section: found.section }, ...(then ? { then } : {}) });
      continue;
    }
    if (teachersFit && isMissing(found)) {
      const teacher = await personMeasure(ctx, [p.name ?? { text: p.known!.name, honorific: true }], hindi);
      if (typeof teacher === 'string') return stop(teacher);
      people.push({ label: teacher.who, id: null, room: '', ref: { name: teacher.who }, attendance: teacher.of });
      continue;
    }
    const typed = p.name?.text ?? p.known?.name ?? '';
    // One name and homework: it may be a teacher's, which another answer covers.
    if (q.people.length === 1 && isMissing(found)) return null;
    return { reply: found ?? (hindi ? `"${typed}" नाम का कोई छात्र नहीं मिला। वर्तनी जाँचें या पूरा नाम बताएँ।` : `No student called "${typed}". Check the spelling, or give the full name.`), people: [], whens: q.whens, reasoned: true };
  }
  if (new Set(people.map((p) => p.id ?? p.label)).size < people.length) {
    return { reply: hindi ? `दोनों नाम एक ही व्यक्ति के हैं: ${people[0].label}। दूसरे का पूरा नाम बताएँ।` : `Both names fit the same person, ${people[0].label}. Give the other one's full name.`, people: [], whens: q.whens, reasoned: true };
  }

  // One day says little about anyone, so an unnamed period is the last week, or the month for fees paid.
  const week: When = { kind: 'range', from: shiftDays(today, -6), to: today, label: { en: 'this week', hi: 'इस हफ़्ते' } };
  const month: When = { kind: 'range', from: `${today.slice(0, 7)}-01`, to: today, label: { en: 'this month', hi: 'इस महीने' } };
  const parts: string[] = [];
  const labels = people.map((p) => p.label);
  const ids = people.flatMap((p) => (p.id ? [p.id] : []));
  const sides = people.map((p): ReasonSide => ({ label: p.label, id: p.id, match: p.group ? { studentId: { $in: p.group } } : { studentId: p.id } }));
  let reasoned = !q.partial;
  const because = (text: string | null) => { if (text) { parts.push(text); reasoned = true; } };
  const base = { schoolId: ctx.schoolId, isDeleted: false };
  for (const x of q.topics) {
    if (x.kind === 'marks') {
      const papers = await papersOf(ctx, people, x);
      parts.push(writePapers(labels, papers, { exam: x.exam, subject: x.subject, lastYear: x.lastYear, sameClass: new Set(people.map((p) => p.room.replace(/-$/, ''))).size === 1, average: people.some((p) => p.group) && people.length === 2, sizes: people.map((p) => p.group?.length ?? null) }, today, hindi));
      if (q.partial) because(await marksReasons(ctx, sides, papers.map((p): MarkFact => ({ ...p, side: p.person })), today, hindi, q.behind));
      continue;
    }
    for (const when of q.assumed ? [x.kind === 'attendance' || x.kind === 'homework' ? week : x.kind === 'paid' ? month : q.whens[0]] : q.whens) {
      if (x.kind === 'homework') { parts.push(await homework(ctx, people, x.subject, when, today, hindi)); continue; }
      if (x.kind === 'attendance') {
        parts.push(await attendance(ctx, people, x.ask, when, today, hindi));
        if (q.partial) because(await absenceReasons(ctx, sides, when, hindi));
        continue;
      }
      const on = x.kind === 'pending' ? asOf(when) : when;
      const figures = await Promise.all(people.map(async (p): Promise<Figure> => {
        if (p.group) {
          const total = x.kind === 'pending' ? (await pendingOn(ctx, { className: null, section: null }, dates({ when: on }).from, p.group)).amount
            : (await FeePayment.find({ ...base, studentId: { $in: p.group }, paymentDate: between(on) }).select('amount').lean<{ amount: number }[]>()).reduce((n, r) => n + r.amount, 0);
          return { value: Math.round(total / p.group.length), detail: { en: 'per student', hi: 'प्रति छात्र' } };
        }
        const id = p.id!;
        if (!(await FeeRecord.exists({ ...base, studentId: id })) && !(await FeePayment.exists({ ...base, studentId: id }))) return { value: null };
        if (x.kind === 'pending') {
          const owed = await pendingOn(ctx, { className: null, section: null }, dates({ when: on }).from, [id]);
          return { value: owed.amount, detail: { en: `${owed.fees} unpaid fee${owed.fees === 1 ? '' : 's'}`, hi: `${owed.fees} बाकी फीस` } };
        }
        const rows = await FeePayment.find({ ...base, studentId: id, paymentDate: between(on) }).select('amount').lean<{ amount: number }[]>();
        return { value: rows.reduce((n, r) => n + r.amount, 0), detail: { en: `${rows.length} payment${rows.length === 1 ? '' : 's'}`, hi: `${rows.length} भुगतान` } };
      }));
      parts.push(sidesText({ title: x.kind === 'pending' ? { en: 'Fees pending', hi: 'बाकी फीस' } : { en: 'Fees paid', hi: 'जमा फीस' }, unit: 'money', position: x.kind === 'pending', figures }, labels, on, today, hindi));
    }
    if (q.partial && (x.kind === 'pending' || x.kind === 'paid')) because(await feeReasons(ctx, sides, today, hindi));
    if (x.kind === 'pending') parts.push(await pendingNote(ctx, { className: null, section: null }, today, hindi, !q.assumed && q.whens.some((w) => dates({ when: w }).to < today), ids));
  }
  const whens = q.assumed && ['attendance', 'homework'].includes(q.topics[0].kind) ? [week] : q.assumed && q.topics[0].kind === 'paid' ? [month] : q.whens;
  return { reply: parts.join('\n\n'), people: people.length > 1 ? people.map((p) => p.ref) : [], whens, reasoned };
}

/** Asked when two people were named and nothing to compare. */
export function askWhatForPeople(q: VersusQuestion, hindi: boolean): { question: string; options: string[] } {
  const names = q.people.map((p) => (p.group ? (hindi ? 'कक्षा का औसत' : 'class average') : p.name?.text ?? p.known!.name));
  return hindi ? { question: 'किस चीज़ की तुलना करूँ?', options: ['अंक', 'इस महीने की उपस्थिति', 'बाकी फीस'].map((x) => `${x}: ${names.join(' और ')} की तुलना`) }
    : { question: 'What should I compare?', options: ['Marks', 'Attendance this month', 'Pending fees'].map((x) => `${x}: ${names.join(' vs ')}`) };
}
