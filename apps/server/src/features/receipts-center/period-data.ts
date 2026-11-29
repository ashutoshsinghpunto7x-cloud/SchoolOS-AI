import { z } from 'zod';
import { FeePayment, IFeePayment } from '../fees/fee.payment.model';
import { FeeRecord, IFeeRecord } from '../fees/fee.model';
import { Student, IStudent } from '../students/student.model';
import { DeskEntry, IDeskEntry } from './desk-entry.model';
import { ValidationError } from '../../middlewares/errorHandler';
import { feeDescription } from './receipt-docs';

/** Hard ceiling for a single submission pack — keeps PDF generation bounded. */
export const MAX_RECEIPTS_PER_PACK = 2500;

export const periodQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'from must be YYYY-MM-DD'),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'to must be YYYY-MM-DD'),
});

export interface Period { from: string; to: string; start: Date; end: Date }

/** Interprets the YYYY-MM-DD bounds as whole IST days, inclusive. */
export function parsePeriod(raw: unknown): Period {
  const { from, to } = periodQuerySchema.parse(raw);
  const start = new Date(`${from}T00:00:00+05:30`);
  const end = new Date(`${to}T23:59:59.999+05:30`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new ValidationError('Invalid date range');
  if (start > end) throw new ValidationError('"From" date must be on or before the "To" date');
  if (end.getTime() - start.getTime() > 400 * 86_400_000) throw new ValidationError('Date range is too long — choose 13 months or less');
  return { from, to, start, end };
}

export type RowKind = 'fee' | 'other' | 'voucher';

export interface PeriodRow {
  kind: RowKind;
  id: string;
  number: string;
  date: Date;
  party: string;
  /** Fee description / receipt category / voucher purpose. */
  detail: string;
  /** "5-A" for fee rows. */
  className?: string;
  feeHead?: string;
  mode: string;
  reference?: string;
  amount: number;
  recordedBy: string;
  fee?: { record?: IFeeRecord; payment: IFeePayment; student?: IStudent };
  desk?: IDeskEntry;
}

export interface PeriodData {
  period: Period;
  fees: PeriodRow[];
  other: PeriodRow[];
  vouchers: PeriodRow[];
}

const cap = (s: string): string => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : s);

export async function loadPeriodData(schoolId: string, period: Period): Promise<PeriodData> {
  const [payments, entries] = await Promise.all([
    FeePayment.find({ schoolId, isDeleted: false, paymentDate: { $gte: period.start, $lte: period.end } })
      .sort({ paymentDate: 1, createdAt: 1 })
      .limit(MAX_RECEIPTS_PER_PACK + 1)
      .lean<IFeePayment[]>(),
    DeskEntry.find({ schoolId, isDeleted: false, entryDate: { $gte: period.start, $lte: period.end } })
      .sort({ entryDate: 1, createdAt: 1 })
      .limit(MAX_RECEIPTS_PER_PACK + 1)
      .lean<IDeskEntry[]>(),
  ]);

  if (payments.length + entries.length > MAX_RECEIPTS_PER_PACK) {
    throw new ValidationError(`More than ${MAX_RECEIPTS_PER_PACK} receipts in this range — please choose a shorter date range`);
  }

  const recordIds = [...new Set(payments.map((p) => p.feeRecordId))];
  const studentIds = [...new Set(payments.map((p) => p.studentId))];
  const [records, students] = await Promise.all([
    recordIds.length ? FeeRecord.find({ _id: { $in: recordIds }, schoolId }).lean<IFeeRecord[]>() : Promise.resolve([] as IFeeRecord[]),
    studentIds.length ? Student.find({ _id: { $in: studentIds }, schoolId }).lean<IStudent[]>() : Promise.resolve([] as IStudent[]),
  ]);
  const recordMap = new Map(records.map((r) => [String(r._id), r]));
  const studentMap = new Map(students.map((s) => [String(s._id), s]));

  const fees: PeriodRow[] = payments.map((p) => {
    const record = recordMap.get(p.feeRecordId);
    const student = studentMap.get(p.studentId);
    return {
      kind: 'fee',
      id: String(p._id),
      number: p.receiptNumber || '—',
      date: p.paymentDate,
      party: student?.fullName ?? record?.studentName ?? 'Unknown student',
      detail: feeDescription(record),
      className: record ? `${record.class}-${record.section}` : undefined,
      feeHead: record ? (record.customHead || cap(record.feeHead)) : 'Other',
      mode: p.paymentMode,
      reference: p.referenceNumber,
      amount: p.amount,
      recordedBy: p.recordedByName,
      fee: { record, payment: p, student },
    };
  });

  const toRow = (e: IDeskEntry): PeriodRow => ({
    kind: e.kind === 'voucher' ? 'voucher' : 'other',
    id: String(e._id),
    number: e.entryNumber,
    date: e.entryDate,
    party: e.party,
    detail: e.category,
    mode: e.paymentMode,
    reference: e.referenceNumber,
    amount: e.amount,
    recordedBy: e.recordedByName,
    desk: e,
  });

  return {
    period,
    fees,
    other: entries.filter((e) => e.kind === 'other_receipt').map(toRow),
    vouchers: entries.filter((e) => e.kind === 'voucher').map(toRow),
  };
}

// ── Aggregation shared by the on-screen summary and the PDF report ───────────

export interface Bucket { key: string; label: string; count: number; amount: number }

function bucketize<T>(rows: T[], keyOf: (r: T) => string, labelOf: (r: T) => string, amountOf: (r: T) => number, sort: 'key' | 'amount' = 'amount'): Bucket[] {
  const map = new Map<string, Bucket>();
  for (const r of rows) {
    const key = keyOf(r);
    const b = map.get(key) ?? { key, label: labelOf(r), count: 0, amount: 0 };
    b.count += 1;
    b.amount += amountOf(r);
    map.set(key, b);
  }
  const list = [...map.values()];
  return sort === 'key' ? list.sort((a, b) => a.key.localeCompare(b.key)) : list.sort((a, b) => b.amount - a.amount);
}

export const istDayKey = (d: Date): string =>
  new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); // YYYY-MM-DD

export interface DayBucket { day: string; receipts: number; cash: number; digital: number; income: number; vouchers: number }

export interface PeriodSummary {
  counts: { fee: number; other: number; voucher: number; receipts: number };
  totals: { feeCollected: number; otherReceived: number; totalIncome: number; vouchersPaid: number; net: number };
  byMode: Bucket[];
  byDay: DayBucket[];
  byClass: Bucket[];
  byFeeHead: Bucket[];
  byCategory: Bucket[];
  byPurpose: Bucket[];
}

const sum = (rows: PeriodRow[]): number => rows.reduce((s, r) => s + r.amount, 0);

export function summarize(data: PeriodData, modeName: (m: string) => string): PeriodSummary {
  const income = [...data.fees, ...data.other];
  const feeCollected = sum(data.fees);
  const otherReceived = sum(data.other);
  const vouchersPaid = sum(data.vouchers);

  const days = new Map<string, DayBucket>();
  const day = (d: Date): DayBucket => {
    const key = istDayKey(d);
    const b = days.get(key) ?? { day: key, receipts: 0, cash: 0, digital: 0, income: 0, vouchers: 0 };
    days.set(key, b);
    return b;
  };
  for (const r of income) {
    const b = day(r.date);
    b.receipts += 1;
    b.income += r.amount;
    if (r.mode === 'cash') b.cash += r.amount; else b.digital += r.amount;
  }
  for (const r of data.vouchers) day(r.date).vouchers += r.amount;

  return {
    counts: { fee: data.fees.length, other: data.other.length, voucher: data.vouchers.length, receipts: income.length },
    totals: {
      feeCollected, otherReceived, totalIncome: feeCollected + otherReceived, vouchersPaid,
      net: feeCollected + otherReceived - vouchersPaid,
    },
    byMode: bucketize(income, (r) => r.mode, (r) => modeName(r.mode), (r) => r.amount),
    byDay: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    byClass: bucketize(data.fees, (r) => r.className ?? '—', (r) => r.className ?? '—', (r) => r.amount, 'key'),
    byFeeHead: bucketize(data.fees, (r) => r.feeHead ?? 'Other', (r) => r.feeHead ?? 'Other', (r) => r.amount),
    byCategory: bucketize(data.other, (r) => r.detail, (r) => r.detail, (r) => r.amount),
    byPurpose: bucketize(data.vouchers, (r) => r.detail, (r) => r.detail, (r) => r.amount),
  };
}
