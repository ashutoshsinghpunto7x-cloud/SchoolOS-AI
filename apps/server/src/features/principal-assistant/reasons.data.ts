// ── "Why?" answered from the records ────────────────────────────────────────
// No model, and no guessing: these are facts recorded beside the figure (papers
// missed, the subjects behind a gap, attendance before the exam, fees that fell
// due), and the reply says that they are not a proven cause.

import { Attendance } from '../attendance/attendance.model';
import { BehaviorRecord } from '../behavior/behavior-record.model';
import { FeePayment } from '../fees/fee.payment.model';
import { FeeRecord } from '../fees/fee.model';
import { Student } from '../students/student.model';
import type { AuthContext } from '../../lib/auth-context';
import { classNameVariants } from '../../lib/class-name';
import { shiftDays } from './date-range';
import { PRESENT_LIKE, pct, round, studentRows } from './compare-answer.data';
import { dates } from './day-answer.data';
import type { When } from './nlu/when';

/** One side of the question: a pupil (with `id`) or a class. */
export interface ReasonSide { label: string; id: string | null; match: Record<string, unknown> }
export interface MarkFact { side: number; exam: string; subject: string; percentage: number; missed?: boolean; on?: string }

const money = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const shortDay = (d: string, hindi: boolean) => new Date(`${d}T12:00:00Z`).toLocaleDateString(hindi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const plain = (label: string) => cap(label).replace(/ \(\d[^()]*\)$|(?<=\S) \([^()]*-[A-Z]\)$/, '');
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export const inRoom = (className: string | null, section: string | null): Record<string, unknown> =>
  ({ ...(className ? { class: { $in: classNameVariants(className) } } : {}), ...(section ? { section } : {}) });

/** The facts as a section, or null when the records hold nothing that bears on it. */
export function writeReasons(lines: string[], hindi: boolean, teacher = true): string | null {
  if (!lines.length) return null;
  return hindi ? `रिकॉर्ड में क्या दिखता है:\n${lines.map((l) => `- ${l}`).join('\n')}\nये दर्ज तथ्य हैं, पक्की वजह नहीं।${teacher ? ' सही वजह कक्षा शिक्षक बता सकते हैं।' : ''}`
    : `What the records show:\n${lines.map((l) => `- ${l}`).join('\n')}\nThese are recorded facts, not a proven cause.${teacher ? ' The class teacher can tell you more.' : ''}`;
}

/** Which subjects the gap comes from. Kept free of the database so it can be tested. */
export function subjectGaps(facts: MarkFact[], low: number, high: number, name: (i: number) => string, hindi: boolean): string[] {
  const key = (f: MarkFact) => `${f.exam}|${f.subject}`.toLowerCase();
  const of = (side: number) => new Map(facts.filter((f) => f.side === side).map((f) => [key(f), f]));
  const [a, b] = [of(low), of(high)];
  const gaps = new Map<string, number[]>();
  for (const [k, f] of a) if (b.has(k)) gaps.set(f.subject, [...(gaps.get(f.subject) ?? []), b.get(k)!.percentage - f.percentage]);
  const rows = [...gaps].map(([subject, v]) => ({ subject, gap: round(mean(v)) })).sort((x, y) => y.gap - x.gap);
  if (rows.length < 2) return [];
  const [top] = rows;
  const last = rows[rows.length - 1];
  if (top.gap - last.gap < 2) return [hindi ? `अंतर सभी विषयों में लगभग बराबर है (करीब ${top.gap} प्रतिशत अंक), किसी एक विषय से नहीं।` : `The gap is about the same in every subject (around ${top.gap} points), so it is not one weak subject.`];
  const out = [hindi ? `सबसे बड़ा अंतर ${top.subject} में है: ${name(low)} ${top.gap} प्रतिशत अंक पीछे।` : `The biggest gap is in ${top.subject}: ${name(low)} is ${top.gap} points behind.`];
  const ahead = rows.filter((r) => r.gap < 0);
  if (ahead.length) out.push(hindi ? `${ahead.map((r) => r.subject).join(', ')} में ${name(low)} आगे है।` : `${name(low)} is ahead in ${ahead.map((r) => r.subject).join(', ')}.`);
  return out;
}

export function missedPapers(facts: MarkFact[], name: (i: number) => string, hindi: boolean): string[] {
  return facts.filter((f) => f.missed).slice(0, 6).map((f) => (hindi ? `${name(f.side)} ${f.exam} के ${f.subject} पेपर में अनुपस्थित दर्ज है; छूटे हुए हिस्से के अंक 0 गिने जाते हैं।`
    : `${name(f.side)} is marked absent in the ${f.subject} paper of ${f.exam}; the missed part counts as 0.`));
}

const rate = async (ctx: AuthContext, match: Record<string, unknown>, from: string, to: string) => {
  const n = await studentRows({ schoolId: ctx.schoolId, isDeleted: false, ...match, date: { $gte: from, $lte: to } });
  return n.total ? pct(n.came, n.total) : null;
};

/** Attendance and behaviour in the 60 days before the exam, or the last 60 days when none was marked then. */
async function background(ctx: AuthContext, sides: ReasonSide[], low: number, examDay: string | null, today: string, hindi: boolean): Promise<string[]> {
  const out: string[] = [];
  const name = (i: number) => plain(sides[i].label);
  let span = examDay ? { from: shiftDays(examDay, -60), to: shiftDays(examDay, -1) } : { from: shiftDays(today, -60), to: today };
  let before = !!examDay;
  let rates = await Promise.all(sides.map((s) => rate(ctx, s.match, span.from, span.to)));
  // For an exam of long ago, how they attend now says nothing.
  if (before && rates.some((r) => r === null) && examDay! < shiftDays(today, -150)) rates = rates.map(() => null);
  else if (before && rates.some((r) => r === null)) {
    span = { from: shiftDays(today, -60), to: today };
    before = false;
    rates = await Promise.all(sides.map((s) => rate(ctx, s.match, span.from, span.to)));
  }
  if (rates.every((r) => r !== null)) {
    const list = sides.map((_s, i) => `${name(i)} ${rates[i]}%`).join(', ');
    const others = rates.filter((_r, i) => i !== low) as number[];
    const lower = Math.max(...others) - rates[low]! >= 3;
    const when = before ? (hindi ? 'परीक्षा से पहले के 60 दिनों की उपस्थिति' : 'Attendance in the 60 days before the exam') : (hindi ? 'पिछले 60 दिनों की उपस्थिति (परीक्षा से पहले की दर्ज नहीं मिली)' : 'Attendance in the last 60 days (none was found for the time before the exam)');
    out.push(`${when}: ${list}${sides.length < 2 ? (hindi ? '।' : '.') : lower ? (hindi ? `। ${name(low)} की उपस्थिति कम है, इसका असर हो सकता है।` : `. ${name(low)}'s is lower, which may be part of it.`) : (hindi ? '। उपस्थिति से यह अंतर नहीं समझ आता।' : '. Attendance does not explain the gap.')}`);
  }
  const pupils = sides.map((s, i) => ({ ...s, i })).filter((s) => s.id);
  const notes = await BehaviorRecord.find({ schoolId: ctx.schoolId, isDeleted: false, studentId: { $in: pupils.map((p) => p.id) }, category: 'negative', date: { $gte: span.from, $lte: span.to } })
    .select('studentId optionLabel').limit(500).lean<{ studentId: string; optionLabel: string }[]>();
  for (const p of pupils) {
    const own = notes.filter((n) => n.studentId === p.id);
    if (own.length) out.push(hindi ? `${name(p.i)} के व्यवहार में ${own.length} नकारात्मक टिप्पणी दर्ज: ${[...new Set(own.map((n) => n.optionLabel))].slice(0, 3).join(', ')}।` : `${name(p.i)} has ${own.length} negative behaviour note${own.length === 1 ? '' : 's'} in that time: ${[...new Set(own.map((n) => n.optionLabel))].slice(0, 3).join(', ')}.`);
  }
  return out;
}

export async function marksReasons(ctx: AuthContext, sides: ReasonSide[], facts: MarkFact[], today: string, hindi: boolean, saidBehind = false): Promise<string | null> {
  const name = (i: number) => plain(sides[i].label);
  // Who is behind is judged on the papers they share, as the figures above are.
  const key = (f: MarkFact) => `${f.exam}|${f.subject}`.toLowerCase();
  const held = sides.map((_s, i) => new Set(facts.filter((f) => f.side === i).map(key)));
  const shared = facts.filter((f) => held.every((h) => !h.size || h.has(key(f))));
  const averages = sides.map((_s, i) => { const v = shared.filter((f) => f.side === i).map((f) => f.percentage); return v.length ? mean(v) : null; });
  const known = averages.map((v, i) => ({ v, i })).filter((x): x is { v: number; i: number } => x.v !== null).sort((x, y) => x.v - y.v);
  if (known.length < 2) return null;
  const [low, high] = [known[0].i, known[known.length - 1].i];
  // Taken from the rounded averages, so it matches the figure above it.
  const gap = round(round(known[known.length - 1].v) - round(known[0].v));
  if (saidBehind && averages[0] !== null && (averages[0] === known[known.length - 1].v || !gap)) {
    return hindi ? `इन अंकों के हिसाब से ${name(0)} पीछे नहीं है।` : `On these marks, ${name(0)} is not behind.`;
  }
  const days = facts.flatMap((f) => (f.on ? [f.on] : [])).sort();
  return writeReasons([
    ...(gap < 1 ? [hindi ? `कुल अंतर बहुत कम है (${gap} प्रतिशत अंक)।` : `The overall gap is very small (${gap} points).`] : []),
    ...subjectGaps(facts, low, high, name, hindi), ...missedPapers(facts, name, hindi),
    ...await background(ctx, sides, low, days[days.length - 1] ?? null, today, hindi),
  ], hindi);
}

/** One pupil's two exams: `facts[i].side` is the exam (0 or 1), named by `exams`. */
export async function examReasons(ctx: AuthContext, pupil: { label: string; id: string }, exams: [string, string], facts: MarkFact[], today: string, hindi: boolean): Promise<string | null> {
  const per = (side: number) => new Map(facts.filter((f) => f.side === side).map((f) => [f.subject, f.percentage]));
  const [a, b] = [per(0), per(1)];
  const moves = [...a].flatMap(([s, v]) => (b.has(s) ? [{ s, d: round(b.get(s)! - v) }] : [])).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
  if (!moves.length) return null;
  const out: string[] = [];
  if (moves.length > 1) {
    const [top] = moves;
    const even = Math.abs(top.d) - Math.abs(moves[moves.length - 1].d) < 2 && moves.every((m) => Math.sign(m.d) === Math.sign(top.d));
    out.push(even ? (hindi ? `बदलाव सभी विषयों में लगभग बराबर है, किसी एक विषय से नहीं।` : 'The change is about the same in every subject, so it is not one subject.')
      : hindi ? `सबसे बड़ा बदलाव ${top.s} में है: ${exams[0]} के मुकाबले ${exams[1]} में ${Math.abs(top.d)} प्रतिशत अंक ${top.d > 0 ? 'ज़्यादा' : 'कम'}।`
        : `The biggest change is in ${top.s}: ${Math.abs(top.d)} points ${top.d > 0 ? 'higher' : 'lower'} in ${exams[1]} than in ${exams[0]}.`);
  }
  out.push(...missedPapers(facts, () => plain(pupil.label), hindi));
  const day = (side: number) => facts.find((f) => f.side === side && f.on)?.on;
  const [d0, d1] = [day(0), day(1)];
  const match = { studentId: pupil.id };
  const rates = d0 && d1 ? await Promise.all([d0, d1].map((d) => rate(ctx, match, shiftDays(d, -45), shiftDays(d, -1)))) : [null, null];
  if (rates[0] !== null && rates[1] !== null) {
    out.push(hindi ? `हर परीक्षा से पहले के 45 दिनों की उपस्थिति: ${exams[0]} ${rates[0]}%, ${exams[1]} ${rates[1]}%।` : `Attendance in the 45 days before each exam: ${exams[0]} ${rates[0]}%, ${exams[1]} ${rates[1]}%.`);
  } else out.push(...await background(ctx, [{ label: pupil.label, id: pupil.id, match }], 0, null, today, hindi));
  return writeReasons(out, hindi);
}

/** The days each pupil missed, with the teacher's note where there is one. */
export async function absenceReasons(ctx: AuthContext, pupils: ReasonSide[], when: When, hindi: boolean): Promise<string | null> {
  const { from, to } = dates({ when });
  const rows = await Attendance.find({ schoolId: ctx.schoolId, isDeleted: false, studentId: { $in: pupils.flatMap((p) => (p.id ? [p.id] : [])) }, status: { $in: ['absent', 'leave_approved'] }, date: { $gte: from, $lte: to } })
    .sort({ date: 1 }).limit(400).select('studentId date status note').lean<{ studentId: string; date: string; status: string; note?: string }[]>();
  const lines = pupils.filter((p) => p.id).flatMap((p) => {
    const own = rows.filter((r) => r.studentId === p.id);
    if (!own.length) return [];
    const list = own.slice(0, 10).map((r) => `${shortDay(r.date, hindi)}${r.status === 'leave_approved' ? (hindi ? ' (मंज़ूर छुट्टी)' : ' (approved leave)') : ''}${r.note ? ` (${r.note})` : ''}`).join(', ');
    const more = own.length > 10 ? (hindi ? ` और ${own.length - 10} दिन` : ` and ${own.length - 10} more`) : '';
    const why = own.some((r) => r.note || r.status === 'leave_approved') ? '' : hindi ? ' वजह दर्ज नहीं है।' : ' No reason was noted.';
    return [hindi ? `${plain(p.label)} इन दिनों नहीं आए: ${list}${more}।${why}` : `${plain(p.label)} was away on ${list}${more}.${why}`];
  });
  return writeReasons(lines, hindi);
}

/** Which fees are unpaid, or that none are. */
export async function feeReasons(ctx: AuthContext, pupils: ReasonSide[], today: string, hindi: boolean): Promise<string | null> {
  const day = new Date(`${today}T23:59:59.999+05:30`);
  const rows = await FeeRecord.find({ schoolId: ctx.schoolId, isDeleted: false, status: { $ne: 'waived' }, studentId: { $in: pupils.flatMap((p) => (p.id ? [p.id] : [])) }, balance: { $gt: 0 }, dueDate: { $lte: day } })
    .sort({ dueDate: 1 }).limit(200).select('studentId feeHead customHead month balance dueDate').lean<{ studentId: string; feeHead: string; customHead?: string; month?: string; balance: number; dueDate: Date }[]>();
  const lines = pupils.filter((p) => p.id).map((p) => {
    const own = rows.filter((r) => r.studentId === p.id);
    if (!own.length) return hindi ? `${plain(p.label)} की कोई देय फीस बाकी नहीं है।` : `${plain(p.label)} has no unpaid fee that is already due.`;
    const list = own.slice(0, 6).map((r) => `${r.customHead ?? r.feeHead}${r.month ? ` ${r.month}` : ''} ${money(r.balance)} (${hindi ? 'तारीख' : 'due'} ${shortDay(new Date(r.dueDate.getTime() + 330 * 60_000).toISOString().slice(0, 10), hindi)})`).join(', ');
    return hindi ? `${plain(p.label)} की बाकी फीस: ${list}।` : `${plain(p.label)} still owes: ${list}.`;
  });
  return writeReasons(lines, hindi, false);
}

export interface OpenFeeRow { id: string; room: string; balance: number; due: string }

/** Pending rose by what fell due and fell by what was paid. Kept free of the database so the sum can be tested. */
export function pendingMove(fees: OpenFeeRow[], paidAfter: (day: string) => Map<string, number>, before: string, now: string) {
  const [since, later] = [paidAfter(before), paidAfter(now)];
  let fell = 0;
  let paid = 0;
  const rooms = new Map<string, number>();
  for (const f of fees) {
    if (f.due > now) continue;
    const owedNow = f.balance + (later.get(f.id) ?? 0);
    const start = f.balance + (since.get(f.id) ?? 0);
    if (f.due > before) fell += start;
    paid += start - owedNow;
    const change = owedNow - (f.due > before ? 0 : start);
    rooms.set(f.room, (rooms.get(f.room) ?? 0) + change);
  }
  return { fell, paid, rooms: [...rooms].filter(([, v]) => Math.abs(v) > 0.5).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])) };
}

export async function pendingReasons(ctx: AuthContext, scope: { className: string | null; section: string | null }, now: string, before: string, hindi: boolean): Promise<string | null> {
  const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const [fees, payments] = await Promise.all([
    FeeRecord.find({ schoolId: ctx.schoolId, isDeleted: false, status: { $ne: 'waived' }, ...inRoom(scope.className, scope.section) }).select('class section balance dueDate').lean<{ _id: unknown; class: string; section: string; balance: number; dueDate: Date }[]>(),
    FeePayment.find({ schoolId: ctx.schoolId, isDeleted: false, paymentDate: { $gt: new Date(`${before}T23:59:59.999+05:30`) } }).select('feeRecordId amount paymentDate').lean<{ feeRecordId: string; amount: number; paymentDate: Date }[]>(),
  ]);
  const paidAfter = (day: string) => {
    const m = new Map<string, number>();
    for (const p of payments) if (istDay(p.paymentDate) > day) m.set(p.feeRecordId, (m.get(p.feeRecordId) ?? 0) + p.amount);
    return m;
  };
  const move = pendingMove(fees.map((f) => ({ id: String(f._id), room: `${f.class}-${f.section}`, balance: Math.max(0, f.balance ?? 0), due: istDay(f.dueDate) })), paidAfter, before, now);
  if (!move.fell && !move.paid) return null;
  const gap = move.fell - move.paid;
  const lines = [hindi ? `इस बीच ${money(move.fell)} की नई फीस देय हुई और ${money(move.paid)} जमा हुई, इसलिए बाकी फीस ${money(Math.abs(gap))} ${gap >= 0 ? 'बढ़ी' : 'घटी'}।`
    : `Between the two dates ${money(move.fell)} of new fees fell due and ${money(move.paid)} was paid, so pending fees went ${gap >= 0 ? 'up' : 'down'} by ${money(Math.abs(gap))}.`];
  if (move.rooms.length && !scope.section) lines.push(hindi ? `कक्षावार बदलाव: ${move.rooms.slice(0, 4).map(([r, v]) => `${r} ${money(Math.abs(v))} ${v > 0 ? 'ज़्यादा' : 'कम'}`).join(', ')}।` : `By class: ${move.rooms.slice(0, 4).map(([r, v]) => `${r} ${money(Math.abs(v))} ${v > 0 ? 'more' : 'less'}`).join(', ')}.`);
  return writeReasons(lines, hindi, false);
}

/** Which classes, days and students are behind a change in student attendance. */
export async function attendanceMoveReasons(ctx: AuthContext, match: Record<string, unknown>, now: When, before: When, hindi: boolean): Promise<string | null> {
  const long = (w: When) => { const { from, to } = dates({ when: w }); return Date.parse(to) - Date.parse(from) > 62 * 86400000; };
  // Over a year only the classes are compared: the single days and pupils say little.
  if (long(now) || long(before)) {
    const rooms = async (w: When) => {
      const { from, to } = dates({ when: w });
      const rows = await Attendance.aggregate<{ _id: { c: string; s: string }; came: number; all: number }>([{ $match: { schoolId: ctx.schoolId, isDeleted: false, ...match, date: { $gte: from, $lte: to } } },
        { $group: { _id: { c: '$class', s: '$section' }, all: { $sum: 1 }, came: { $sum: { $cond: [{ $in: ['$status', PRESENT_LIKE] }, 1, 0] } } } }]);
      return new Map(rows.map((r) => [`${r._id.c}-${r._id.s}`, pct(r.came, r.all)]));
    };
    const [x, y] = await Promise.all([rooms(now), rooms(before)]);
    const moved = [...x].flatMap(([k, v]) => (y.has(k) && y.get(k) !== v ? [{ k, v, was: y.get(k)! }] : [])).sort((p, q) => Math.abs(q.v - q.was) - Math.abs(p.v - p.was)).slice(0, 4);
    return writeReasons(moved.length ? [hindi ? `सबसे ज़्यादा बदलाव: ${moved.map((m) => `${m.k} (${m.was}% से ${m.v}%)`).join(', ')}।` : `Classes that changed most: ${moved.map((m) => `${m.k} (${m.was}% to ${m.v}%)`).join(', ')}.`] : [], hindi);
  }
  const load = (w: When) => { const { from, to } = dates({ when: w }); return Attendance.find({ schoolId: ctx.schoolId, isDeleted: false, ...match, date: { $gte: from, $lte: to } }).select('studentId class section date status').limit(100000).lean<{ studentId: string; class: string; section: string; date: string; status: string }[]>(); };
  const [a, b] = await Promise.all([load(now), load(before)]);
  if (!a.length || !b.length) return null;
  type Row = (typeof a)[number];
  const by = (rows: Row[], key: (r: Row) => string) => {
    const m = new Map<string, { came: number; all: number }>();
    for (const r of rows) { const e = m.get(key(r)) ?? { came: 0, all: 0 }; e.all += 1; if (PRESENT_LIKE.includes(r.status)) e.came += 1; m.set(key(r), e); }
    return new Map([...m].map(([k, v]) => [k, pct(v.came, v.all)]));
  };
  const lines: string[] = [];
  const room = (r: Row) => `${r.class}-${r.section}`;
  const [ra, rb] = [by(a, room), by(b, room)];
  const moved = [...ra].flatMap(([k, v]) => (rb.has(k) ? [{ k, d: round(v - rb.get(k)!), v, was: rb.get(k)! }] : [])).filter((x) => Math.abs(x.d) >= 0.1).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
  if (ra.size > 1 && moved.length) lines.push(hindi ? `सबसे ज़्यादा बदलाव: ${moved.slice(0, 3).map((x) => `${x.k} (${x.was}% से ${x.v}%)`).join(', ')}।` : `Classes that changed most: ${moved.slice(0, 3).map((x) => `${x.k} (${x.was}% to ${x.v}%)`).join(', ')}.`);
  lines.push(...await lowPoints(ctx, a, hindi));
  return writeReasons(lines, hindi);
}

interface Mark { studentId: string; class: string; section: string; date: string; status: string }

/** The worst day, and who was absent most. */
async function lowPoints(ctx: AuthContext, a: Mark[], hindi: boolean, of = ''): Promise<string[]> {
  const lines: string[] = [];
  const day = new Map<string, { came: number; all: number }>();
  for (const r of a) { const e = day.get(r.date) ?? { came: 0, all: 0 }; e.all += 1; if (PRESENT_LIKE.includes(r.status)) e.came += 1; day.set(r.date, e); }
  const days = [...day].map(([k, v]): [string, number] => [k, pct(v.came, v.all)]).sort((x, y) => x[1] - y[1]);
  if (days.length > 1 && days[0][1] < days[days.length - 1][1]) lines.push(hindi ? `${of ? `${of}: ` : ''}सबसे कम उपस्थिति वाला दिन ${shortDay(days[0][0], true)} (${days[0][1]}%)।` : `${of ? `${of}: the` : 'The'} lowest day was ${shortDay(days[0][0], false)} (${days[0][1]}%).`);
  const away = new Map<string, number>();
  for (const r of a) if (r.status === 'absent') away.set(r.studentId, (away.get(r.studentId) ?? 0) + 1);
  const most = [...away].filter(([, n]) => n > 1).sort((x, y) => y[1] - x[1]).slice(0, 5);
  if (most.length) {
    const names = await Student.find({ schoolId: ctx.schoolId, _id: { $in: most.map(([id]) => id).filter((id) => /^[a-f\d]{24}$/i.test(id)) } }).select('fullName class section').lean<{ _id: unknown; fullName: string; class: string; section: string }[]>();
    const known = new Map(names.map((s) => [String(s._id), `${s.fullName} (${s.class}-${s.section})`]));
    const list = most.flatMap(([id, n]) => (known.has(id) ? [`${known.get(id)} ${n}`] : [])).join(', ');
    if (list) lines.push(hindi ? `${of ? `${of}: ` : ''}सबसे ज़्यादा दिन अनुपस्थित: ${list}।` : `${of ? `${of}: absent` : 'Absent'} on the most days: ${list}.`);
  }
  return lines;
}

/** Student attendance in one period, for one group or several. */
export async function attendanceReasons(ctx: AuthContext, groups: { label: string; match: Record<string, unknown> }[], when: When, hindi: boolean): Promise<string | null> {
  const { from, to } = dates({ when });
  const lines: string[] = [];
  for (const g of groups) {
    const rows = await Attendance.find({ schoolId: ctx.schoolId, isDeleted: false, ...g.match, date: { $gte: from, $lte: to } }).select('studentId class section date status').limit(100000).lean<Mark[]>();
    if (from !== to) { lines.push(...await lowPoints(ctx, rows, hindi, g.label)); continue; }
    const out = rows.filter((r) => r.status === 'absent');
    const names = await Student.find({ schoolId: ctx.schoolId, _id: { $in: out.map((r) => r.studentId).filter((id) => /^[a-f\d]{24}$/i.test(id)) } }).select('fullName class section').limit(15).lean<{ fullName: string; class: string; section: string }[]>();
    if (names.length) lines.push(`${g.label ? `${g.label}: ` : ''}${hindi ? 'अनुपस्थित' : 'absent'}: ${names.map((s) => `${s.fullName} (${s.class}-${s.section})`).join(', ')}${out.length > names.length ? (hindi ? ` और ${out.length - names.length}` : ` and ${out.length - names.length} more`) : ''}${hindi ? '।' : '.'}`.replace(/^absent/, 'Absent'));
  }
  return writeReasons(lines, hindi);
}
