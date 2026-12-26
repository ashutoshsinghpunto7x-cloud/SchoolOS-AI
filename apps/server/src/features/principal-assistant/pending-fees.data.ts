// ── Fees still unpaid on a given day ────────────────────────────────────────
// The records keep only today's balance. What was owed on an earlier day is that
// balance with every payment made since then put back, for the fees whose due date
// had passed by then. Money entered without a dated payment counts as already paid.

import { FeePayment } from '../fees/fee.payment.model';
import { FeeRecord } from '../fees/fee.model';
import type { AuthContext } from '../../lib/auth-context';
import { classNameVariants } from '../../lib/class-name';
import { Student } from '../students/student.model';
import { cap, dayName, list } from './day-answer.data';
import type { When } from './nlu/when';

export interface PendingScope { className: string | null; section: string | null }
export interface OpenFee { id: string; studentId: string; balance: number; dueDate: Date }

/** Pending fees are a position on a day, so a week or a month is read at its last day. */
export const asOf = (when: When): When => ({ kind: 'day', date: when.kind === 'day' ? when.date : when.to });
const endOfDay = (date: string) => new Date(`${date}T23:59:59.999+05:30`);

export const NOT_YET = {
  en: "How much will be pending on a day still to come can't be known in advance. Ask for any day up to today.",
  hi: 'आगे किसी दिन कितनी फीस बाकी रहेगी, यह पहले से नहीं बताया जा सकता। आज तक का किसी भी दिन का पूछिए।',
};

/** Kept free of the database so the arithmetic can be tested. */
export function owedOn(fees: OpenFee[], paidSince: Map<string, number>, day: Date): { amount: number; students: number; fees: number } {
  let amount = 0;
  let count = 0;
  const students = new Set<string>();
  for (const f of fees) {
    if (f.dueDate > day) continue;
    const owed = Math.max(0, f.balance) + (paidSince.get(f.id) ?? 0);
    if (owed < 0.005) continue;
    amount += owed;
    count += 1;
    students.add(f.studentId);
  }
  return { amount: Math.round(amount * 100) / 100, students: students.size, fees: count };
}

const openFees = async (ctx: AuthContext, s: PendingScope, studentIds?: string[]): Promise<OpenFee[]> =>
  (await FeeRecord.find({
    schoolId: ctx.schoolId, isDeleted: false, status: { $ne: 'waived' },
    ...(s.className ? { class: { $in: classNameVariants(s.className) } } : {}), ...(s.section ? { section: s.section } : {}), ...(studentIds ? { studentId: { $in: studentIds } } : {}),
  }).select('studentId balance dueDate').lean<{ _id: unknown; studentId: string; balance: number; dueDate: Date }[]>())
    .map((r) => ({ id: String(r._id), studentId: r.studentId, balance: r.balance ?? 0, dueDate: r.dueDate }));

/** Payments carry no class, so one class's are found through the fee they were paid for. */
export const paymentsOf = async (ctx: AuthContext, s: PendingScope): Promise<Record<string, unknown>> => (s.className
  ? { feeRecordId: { $in: (await FeeRecord.find({ schoolId: ctx.schoolId, class: { $in: classNameVariants(s.className) }, ...(s.section ? { section: s.section } : {}) }).select('_id').lean<{ _id: unknown }[]>()).map((r) => String(r._id)) } } : {});

export async function pendingOn(ctx: AuthContext, s: PendingScope, date: string, studentIds?: string[]): Promise<{ amount: number; students: number; fees: number }> {
  const day = endOfDay(date);
  const [fees, since] = await Promise.all([
    openFees(ctx, s, studentIds),
    paidAfter(ctx, day),
  ]);
  return owedOn(fees, since, day);
}

const paidAfter = async (ctx: AuthContext, day: Date) => new Map((await FeePayment.aggregate<{ _id: string; total: number }>([
  { $match: { schoolId: ctx.schoolId, isDeleted: false, paymentDate: { $gt: day } } },
  { $group: { _id: '$feeRecordId', total: { $sum: '$amount' } } },
])).map((p) => [String(p._id), p.total]));

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

/** Who the figure is made of, so "नाम?" lists the same students that were counted. */
export async function pendingNames(ctx: AuthContext, s: PendingScope, date: string, today: string, hindi: boolean, studentIds?: string[]): Promise<string> {
  const day = endOfDay(date);
  const [fees, since] = await Promise.all([openFees(ctx, s, studentIds), paidAfter(ctx, day)]);
  const per = new Map<string, OpenFee[]>();
  for (const f of fees) per.set(f.studentId, [...(per.get(f.studentId) ?? []), f]);
  const owing = [...per].map(([id, own]) => ({ id, amount: owedOn(own, since, day).amount })).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount);
  const span = dayName(date, today, hindi);
  const room = s.className ? `${s.className}${s.section ?? ''}` : '';
  if (!owing.length) return hindi ? `${span}:${room ? ` कक्षा ${room} में` : ''} किसी की फीस बाकी नहीं।` : `${cap(span)}: nobody${room ? ` in class ${room}` : ''} had fees pending.`;
  const students = await Student.find({ schoolId: ctx.schoolId, _id: { $in: owing.map((x) => x.id).filter((id) => /^[a-f\d]{24}$/i.test(id)) } }).select('fullName class section').lean<{ _id: unknown; fullName: string; class: string; section: string }[]>();
  const known = new Map(students.map((p) => [String(p._id), `${p.fullName} (${p.class}-${p.section})`]));
  const total = rupees(owing.reduce((n, x) => n + x.amount, 0));
  const title = hindi ? `${span}:${room ? ` कक्षा ${room} के` : ''} ${owing.length} ${owing.length === 1 ? 'छात्र' : 'छात्रों'} की फीस बाकी, कुल ${total}:`
    : `${cap(span)}: ${owing.length} student${owing.length === 1 ? '' : 's'}${room ? ` in class ${room}` : ''} with fees pending, ${total} in all:`;
  return `${title}\n${list(owing.map((x) => `${known.get(x.id) ?? (hindi ? 'अज्ञात छात्र' : 'Unknown student')} — ${rupees(x.amount)}`), hindi)}`;
}

/** What the figures count, and how they fit with the "pending fees" total, which includes months still to come. */
export async function pendingNote(ctx: AuthContext, s: PendingScope, today: string, hindi: boolean, earlierDay = true, studentIds?: string[]): Promise<string> {
  const day = endOfDay(today);
  const later = (await openFees(ctx, s, studentIds)).filter((f) => f.dueDate > day).reduce((n, f) => n + Math.max(0, f.balance), 0);
  return hindi
    ? `सिर्फ़ वही फीस गिनी है जिसकी आख़िरी तारीख निकल चुकी थी।${later ? ` आगे के महीनों की ${rupees(later)} अभी देय नहीं, इसलिए शामिल नहीं।` : ''}${earlierDay ? ' बाद में दी गई छूट पहले के आँकड़े से भी घटी है।' : ''}`
    : `Only fees already due by that day are counted.${later ? ` ${rupees(later)} for later months is not due yet, so it is left out.` : ''}${earlierDay ? ' Discounts given since are already taken off the earlier figure.' : ''}`;
}
