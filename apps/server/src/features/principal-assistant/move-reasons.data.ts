// ── "Why more visitors?" and the like, from the entries themselves ──────────
// Splits a count (or an amount) by what is written on each entry, and says which
// kinds account for the change. Facts, not a cause; no model.

import { AcademicPlan } from '../academic-plan/academic-plan.model';
import { Enquiry } from '../enquiries/enquiry.model';
import { ExpenseRecord } from '../expenses/expense.model';
import { FeePayment } from '../fees/fee.payment.model';
import { LeaveRequest } from '../leave-requests/leave-request.model';
import { SchoolPost } from '../school-posts/school-post.model';
import { StaffAttendanceRecord } from '../staff-attendance/staff-attendance.model';
import { Teacher } from '../teachers/teacher.model';
import { Visitor } from '../visitors/visitor.model';
import type { AuthContext } from '../../lib/auth-context';
import { classNameVariants } from '../../lib/class-name';
import { between, PRESENT_LIKE } from './compare-answer.data';
import { dates } from './day-answer.data';
import type { When } from './nlu/when';
import { writeReasons } from './reasons.data';
import { VALUES_HI } from './reply-labels-hi';
import { paymentsOf, type PendingScope } from './pending-fees.data';
import { subjectPattern } from './subject-name';
import type { RecordTopic } from './record-question';

export interface Entry { day: string; amount: number; by: (string | undefined)[] }
interface Facet { en: string; hi: string }

const dayOf = (d: Date) => new Date(new Date(d).getTime() + 330 * 60_000).toISOString().slice(0, 10);
const shortDay = (d: string, hindi: boolean) => new Date(`${d}T12:00:00Z`).toLocaleDateString(hindi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const word = (v: string, hindi: boolean) => (hindi && VALUES_HI[v]) || v.replace(/_/g, ' ').replace(/\b(?:upi|sse)\b/g, (w) => w.toUpperCase());

/** Kept free of the database so the sums can be tested. `before` is null when only one period was asked about. */
export function moveLines(now: Entry[], before: Entry[] | null, facets: Facet[], money: boolean, hindi: boolean): string[] {
  const show = (n: number) => (money ? `₹${Math.round(n).toLocaleString('en-IN')}` : String(n));
  const lines: string[] = [];
  facets.forEach((f, i) => {
    const sum = (rows: Entry[]) => {
      const m = new Map<string, number>();
      for (const r of rows) { const k = r.by[i]?.trim(); if (k) m.set(k, (m.get(k) ?? 0) + r.amount); }
      return m;
    };
    const [a, b] = [sum(now), sum(before ?? [])];
    const all = [...new Set([...a.keys(), ...b.keys()])].map((k) => ({ k, x: a.get(k) ?? 0, y: b.get(k) ?? 0 }));
    const top = (before ? all.filter((r) => r.x !== r.y).sort((p, q) => Math.abs(q.x - q.y) - Math.abs(p.x - p.y)) : all.sort((p, q) => q.x - p.x)).slice(0, 4);
    if (!top.length) return;
    const list = top.map((r) => (before ? `${word(r.k, hindi)} ${show(r.x)} (${hindi ? 'पहले' : 'was'} ${show(r.y)})` : `${word(r.k, hindi)} ${show(r.x)}`)).join(', ');
    lines.push(`${hindi ? f.hi : f.en}: ${list}${hindi ? '।' : '.'}`);
  });
  const days = new Map<string, number>();
  for (const r of now) days.set(r.day, (days.get(r.day) ?? 0) + r.amount);
  const [first, second] = [...days].sort((x, y) => y[1] - x[1]);
  if (first && second && first[1] > second[1]) lines.push(hindi ? `सबसे ज़्यादा ${shortDay(first[0], true)} को: ${show(first[1])}।` : `The busiest day was ${shortDay(first[0], false)}, with ${show(first[1])}.`);
  return lines;
}

type Loader = { facets: Facet[]; money?: boolean; load: (w: When) => Promise<Entry[]> };

function loaderFor(ctx: AuthContext, subject: RecordTopic['subject'], q: Pick<RecordTopic, 'className' | 'section' | 'lesson'>): Loader | null {
  const base = { schoolId: ctx.schoolId, isDeleted: false };
  const variants = q.className ? classNameVariants(q.className) : null;
  switch (subject) {
    case 'visitors': return {
      facets: [{ en: 'By reason for the visit', hi: 'आने की वजह के हिसाब से' }, { en: 'By who they came to meet', hi: 'किससे मिलने आए' }],
      load: async (w) => (await Visitor.find({ ...base, checkInTime: between(w) }).select('purpose personToVisit checkInTime').limit(50000).lean<{ purpose: string; personToVisit: string; checkInTime: Date }[]>())
        .map((v) => ({ day: dayOf(v.checkInTime), amount: 1, by: [v.purpose, v.personToVisit] })),
    };
    case 'enquiries': return {
      facets: [{ en: 'By where they came from', hi: 'कहाँ से आईं' }, { en: 'By class asked for', hi: 'कक्षा के हिसाब से' }],
      load: async (w) => (await Enquiry.find({ ...base, createdAt: between(w), ...(variants ? { interestedClass: { $in: variants } } : {}) }).select('source interestedClass createdAt').limit(50000).lean<{ source?: string; interestedClass?: string; createdAt: Date }[]>())
        .map((e) => ({ day: dayOf(e.createdAt), amount: 1, by: [e.source, variants || !e.interestedClass ? undefined : `class ${e.interestedClass}`] })),
    };
    case 'expenses': return {
      money: true, facets: [{ en: 'By type of expense', hi: 'खर्च के प्रकार से' }, { en: 'Biggest entries', hi: 'सबसे बड़ी एंट्री' }],
      load: async (w) => (await ExpenseRecord.find({ ...base, date: between(w) }).select('title category amount date').limit(50000).lean<{ title: string; category: string; amount: number; date: Date }[]>())
        .map((e) => ({ day: dayOf(e.date), amount: e.amount, by: [e.category, e.title] })),
    };
    case 'homework': return {
      facets: [{ en: 'By subject', hi: 'विषय के हिसाब से' }, { en: 'By teacher', hi: 'शिक्षक के हिसाब से' }],
      load: async (w) => (await SchoolPost.find({ ...base, kind: 'homework', createdAt: between(w) }).select('subject createdByName classes createdAt').limit(50000).lean<{ subject?: string; createdByName: string; classes: { class: string; section: string }[]; createdAt: Date }[]>())
        .filter((p) => (!variants || !p.classes.length || p.classes.some((c) => variants.map((v) => v.toLowerCase()).includes(c.class.toLowerCase()) && (!q.section || c.section.toUpperCase() === q.section)))
          && (!q.lesson || subjectPattern(q.lesson).test(p.subject ?? '')))
        .map((p) => ({ day: dayOf(p.createdAt), amount: 1, by: [p.subject, p.createdByName] })),
    };
    case 'plan': return {
      facets: [{ en: 'Lessons not ticked, by class and subject', hi: 'कक्षा और विषय के हिसाब से बिना टिक के पाठ' }],
      load: async (w) => {
        const range = between(w);
        const plans = await AcademicPlan.find({ schoolId: ctx.schoolId, days: { $elemMatch: { date: range } }, ...(variants ? { class: { $in: variants } } : {}), ...(q.section ? { section: q.section } : {}), ...(q.lesson ? { subject: subjectPattern(q.lesson) } : {}) })
          .select('class section subject days.date days.blockType days.status').lean<{ class: string; section?: string; subject: string; days: { date: Date; blockType: string; status: string }[] }[]>();
        return plans.flatMap((p) => p.days.filter((d) => d.blockType === 'teach' && d.status !== 'completed' && d.date >= range.$gte && d.date <= range.$lte)
          .map(() => ({ day: '', amount: 1, by: [`${p.class}${p.section ?? ''} ${p.subject}`] })));
      },
    };
    default: return null;
  }
}

async function answer(l: Loader, now: When, before: When | null, hindi: boolean): Promise<string | null> {
  const [a, b] = await Promise.all([l.load(now), before ? l.load(before) : null]);
  return writeReasons(moveLines(a, b, l.facets, !!l.money, hindi), hindi, false);
}

export async function recordReasons(ctx: AuthContext, q: Pick<RecordTopic, 'subject' | 'className' | 'section' | 'lesson'>, now: When, before: When | null, hindi: boolean): Promise<string | null> {
  if (q.subject === 'leave') {
    const load = async (w: When) => {
      const { from, to } = dates({ when: w });
      return LeaveRequest.find({ schoolId: ctx.schoolId, status: 'approved', dateFrom: { $lte: to }, dateTo: { $gte: from } }).sort({ dateFrom: 1 }).limit(200).select('teacherName reason').lean<{ teacherName: string; reason?: string }[]>();
    };
    const line = (rows: { teacherName: string; reason?: string }[]) => rows.slice(0, 8).map((r) => `${r.teacherName}${r.reason ? ` (${r.reason})` : ''}`).join(', ') + (rows.length > 8 ? (hindi ? ` और ${rows.length - 8}` : ` and ${rows.length - 8} more`) : '');
    const [a, b] = await Promise.all([load(now), before ? load(before) : []]);
    return writeReasons([
      ...(a.length ? [`${hindi ? 'छुट्टी पर' : 'On leave'}: ${line(a)}${hindi ? '।' : '.'}`] : []), ...(b.length ? [`${hindi ? 'पहले छुट्टी पर' : 'On leave in the earlier period'}: ${line(b)}${hindi ? '।' : '.'}`] : []),
    ], hindi, false);
  }
  const l = loaderFor(ctx, q.subject, q);
  return l ? answer(l, now, before, hindi) : null;
}

/** Fees collected: how they were paid, and the best day. */
export const collectionReasons = (ctx: AuthContext, room: PendingScope, now: When, before: When | null, hindi: boolean): Promise<string | null> => answer({
  money: true, facets: [{ en: 'By way of paying', hi: 'भुगतान के तरीके से' }],
  load: async (w) => (await FeePayment.find({ schoolId: ctx.schoolId, isDeleted: false, paymentDate: between(w), ...await paymentsOf(ctx, room) }).select('amount paymentMode paymentDate').limit(100000).lean<{ amount: number; paymentMode?: string; paymentDate: Date }[]>())
    .map((p) => ({ day: dayOf(p.paymentDate), amount: p.amount, by: [p.paymentMode] })),
}, now, before, hindi);

/** Teachers who missed the most days, with approved leave where there is any. */
export async function teacherReasons(ctx: AuthContext, now: When, hindi: boolean): Promise<string | null> {
  const { from, to } = dates({ when: now });
  const [teachers, marks, leaves] = await Promise.all([
    Teacher.find({ schoolId: ctx.schoolId, isDeleted: false }).select('fullName employeeId').lean<{ fullName: string; employeeId: string }[]>(),
    StaffAttendanceRecord.find({ schoolId: ctx.schoolId, date: { $gte: from, $lte: to } }).select('employeeId status date').lean<{ employeeId: string; status: string; date: string }[]>(),
    LeaveRequest.find({ schoolId: ctx.schoolId, status: 'approved', dateFrom: { $lte: to }, dateTo: { $gte: from } }).select('teacherName reason').lean<{ teacherName: string; reason?: string }[]>(),
  ]);
  const ids = new Set(teachers.map((t) => t.employeeId));
  const came = marks.filter((m) => ids.has(m.employeeId) && PRESENT_LIKE.includes(m.status));
  const days = new Set(came.map((m) => m.date)).size;
  const away = teachers.map((t) => ({ name: t.fullName, n: days - new Set(came.filter((m) => m.employeeId === t.employeeId).map((m) => m.date)).size })).filter((t) => t.n > 0).sort((x, y) => y.n - x.n);
  if (!away.length) return null;
  const list = away.slice(0, 6).map((t) => {
    const l = leaves.find((x) => x.teacherName.trim().toLowerCase() === t.name.trim().toLowerCase());
    return `${t.name} ${t.n}${l ? ` (${hindi ? 'स्वीकृत छुट्टी' : 'approved leave'}${l.reason ? `: ${l.reason}` : ''})` : ''}`;
  }).join(', ');
  return writeReasons([hindi ? `${days} दर्ज दिनों में बिना चेक-इन के दिन: ${list}।` : `Days with no check-in, out of ${days}: ${list}.`], hindi, false);
}
