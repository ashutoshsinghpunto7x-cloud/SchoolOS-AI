/**
 * Reads the school's money records and turns them into the plain shapes that
 * finance-compute.ts works on. Every source the accountant's desk already
 * counts is used here, and counted the same way:
 *
 *   money in   fee payments, other receipts (desk entries)
 *   money out  paid salaries (plus HR payroll paid only there), approved
 *              expenses, vendor payments, cash vouchers (desk entries)
 */
import { FeePayment } from '../fees/fee.payment.model';
import { FeeRecord } from '../fees/fee.model';
import { Student } from '../students/student.model';
import { DeskEntry } from '../receipts-center/desk-entry.model';
import { ExpenseRecord } from '../expenses/expense.model';
import { VendorPayment } from '../vendors/vendor.payment.model';
import { VendorBill } from '../vendors/vendor.bill.model';
import { Vendor } from '../vendors/vendor.model';
import { SalaryRecord } from '../salary/salary.model';
import { PayrollRecord } from '../payroll/payroll.model';
import { Asset } from '../assets/asset.model';
import { InventoryItem } from '../inventory/inventory-item.model';
import { FeeDue, LedgerLine, MoneyMode, round2, salaryKey, toMoneyMode } from './finance-compute';

export const GROUP = {
  FEES: 'Fee collection',
  OTHER_RECEIPTS: 'Other receipts',
  SALARIES: 'Salaries',
  EXPENSES: 'School expenses',
  VENDORS: 'Vendor payments',
  VOUCHERS: 'Cash vouchers',
} as const;

const cap = (s: string | undefined): string => {
  const t = (s ?? '').trim().replace(/_/g, ' ');
  return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}` : 'Other';
};

const feeHeadLabel = (r: { feeHead?: string; customHead?: string } | undefined): string =>
  r ? (r.customHead?.trim() || cap(r.feeHead)) : 'Other fees';

const netSalary = (s: { amount: number; lwpAmount?: number }): number => Math.max(0, s.amount - (s.lwpAmount ?? 0));

type DateRange = { $gte?: Date; $gt?: Date; $lte: Date };
const range = (start: Date | null, end: Date, startExclusive = false): DateRange =>
  start ? (startExclusive ? { $gt: start, $lte: end } : { $gte: start, $lte: end }) : { $lte: end };

/**
 * Every movement of money between `start` and `end`. A null start reads from
 * the beginning of the records; `startExclusive` reads strictly after `start`
 * (used when counting forward from an opening balance).
 */
export async function loadLedger(schoolId: string, start: Date | null, end: Date, startExclusive = false): Promise<LedgerLine[]> {
  const base = { schoolId, isDeleted: false };
  const r = range(start, end, startExclusive);

  const [payments, desk, expenses, vendorPays, salaries, payroll] = await Promise.all([
    FeePayment.find({ ...base, paymentDate: r }).select('amount paymentDate paymentMode feeRecordId').lean(),
    DeskEntry.find({ ...base, entryDate: r }).select('kind category amount paymentMode entryDate').lean(),
    ExpenseRecord.find({ ...base, status: 'approved', date: r }).select('category amount date paymentMode').lean(),
    VendorPayment.find({ ...base, paymentDate: r }).select('amount paymentDate paymentMode vendorId billId').lean(),
    SalaryRecord.find({ ...base, status: 'paid', paidDate: r }).select('employeeName month year amount lwpAmount paidDate paymentMode').lean(),
    PayrollRecord.find({ ...base, status: 'paid', paidAt: r }).select('employeeName month year netSalary paidAt paymentMode').lean(),
  ]);

  const recordIds = [...new Set(payments.map((p) => p.feeRecordId).filter(Boolean))];
  const billIds = [...new Set(vendorPays.map((p) => p.billId).filter((x): x is string => !!x))];
  const vendorIds = [...new Set(vendorPays.map((p) => p.vendorId).filter(Boolean))];
  const [records, bills, vendors, salaryKeys] = await Promise.all([
    recordIds.length ? FeeRecord.find({ _id: { $in: recordIds }, schoolId }).select('feeHead customHead').lean() : [],
    billIds.length ? VendorBill.find({ _id: { $in: billIds }, schoolId }).select('category').lean() : [],
    vendorIds.length ? Vendor.find({ _id: { $in: vendorIds }, schoolId }).select('category').lean() : [],
    payroll.length ? salaryRegisterKeys(schoolId, payroll.map((p) => p.year)) : new Set<string>(),
  ]);
  const recordMap = new Map(records.map((x) => [String(x._id), x]));
  const billMap = new Map(bills.map((x) => [String(x._id), x.category]));
  const vendorMap = new Map(vendors.map((x) => [String(x._id), x.category]));

  const lines: LedgerLine[] = [];
  for (const p of payments) {
    lines.push({ side: 'in', group: GROUP.FEES, head: feeHeadLabel(recordMap.get(p.feeRecordId)), amount: p.amount, date: p.paymentDate, mode: toMoneyMode(p.paymentMode) });
  }
  for (const e of desk) {
    const isVoucher = e.kind === 'voucher';
    lines.push({
      side: isVoucher ? 'out' : 'in',
      group: isVoucher ? GROUP.VOUCHERS : GROUP.OTHER_RECEIPTS,
      head: cap(e.category),
      amount: e.amount,
      date: e.entryDate,
      mode: toMoneyMode(e.paymentMode),
    });
  }
  for (const e of expenses) {
    lines.push({ side: 'out', group: GROUP.EXPENSES, head: cap(e.category), amount: e.amount, date: e.date, mode: toMoneyMode(e.paymentMode) });
  }
  for (const v of vendorPays) {
    const category = (v.billId && billMap.get(v.billId)) || vendorMap.get(v.vendorId);
    lines.push({ side: 'out', group: GROUP.VENDORS, head: cap(category), amount: v.amount, date: v.paymentDate, mode: toMoneyMode(v.paymentMode) });
  }
  for (const s of salaries) {
    if (!s.paidDate) continue;
    lines.push({ side: 'out', group: GROUP.SALARIES, head: 'Staff salaries', amount: netSalary(s), date: s.paidDate, mode: toMoneyMode(s.paymentMode) });
  }
  for (const p of payroll) {
    if (!p.paidAt || salaryKeys.has(salaryKey(p.employeeName, p.month, p.year))) continue;
    lines.push({ side: 'out', group: GROUP.SALARIES, head: 'Staff salaries (HR payroll)', amount: p.netSalary, date: p.paidAt, mode: toMoneyMode(p.paymentMode) });
  }
  return lines;
}

/** Name+month+year keys of every salary-register entry in the given years. */
async function salaryRegisterKeys(schoolId: string, years: number[]): Promise<Set<string>> {
  const rows = await SalaryRecord.find({ schoolId, isDeleted: false, year: { $in: [...new Set(years)] } })
    .select('employeeName month year').lean();
  return new Set(rows.map((r) => salaryKey(r.employeeName, r.month, r.year)));
}

export async function loadPendingExpenses(schoolId: string, start: Date | null, end: Date): Promise<{ count: number; amount: number }> {
  const [row] = await ExpenseRecord.aggregate<{ count: number; amount: number }>([
    { $match: { schoolId, isDeleted: false, status: 'pending', date: range(start, end) } },
    { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$amount' } } },
  ]);
  return { count: row?.count ?? 0, amount: round2(row?.amount ?? 0) };
}

/** Staff security deposits collected (money held for staff, not income). */
export async function loadSecurityDeposits(schoolId: string, start: Date | null, end: Date, startExclusive = false): Promise<number> {
  const r = range(start, end, startExclusive);
  const [row] = await SalaryRecord.aggregate<{ total: number }>([
    { $match: { schoolId, isDeleted: false, 'securityDeposit.history.0': { $exists: true } } },
    { $unwind: '$securityDeposit.history' },
    { $match: { 'securityDeposit.history.date': r } },
    { $group: { _id: null, total: { $sum: '$securityDeposit.history.amount' } } },
  ]);
  return round2(row?.total ?? 0);
}

/** Open dues sitting on students who were deleted from the roster (a data problem, see removed-student-dues.ts). */
export async function loadDeletedStudentDues(schoolId: string): Promise<{ count: number; amount: number }> {
  const ids = (await Student.find({ schoolId, isDeleted: true }).select('_id').lean<{ _id: unknown }[]>()).map((s) => String(s._id));
  if (!ids.length) return { count: 0, amount: 0 };
  const [row] = await FeeRecord.aggregate<{ count: number; amount: number }>([
    { $match: { schoolId, isDeleted: false, studentId: { $in: ids }, balance: { $gt: 0 } } },
    { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$balance' } } },
  ]);
  return { count: row?.count ?? 0, amount: round2(row?.amount ?? 0) };
}

/** Every fee entry whose charge exists, with what had been paid on it by `asOf`. */
export async function loadFeeDues(schoolId: string, asOf: Date, filter: Record<string, unknown> = {}): Promise<Array<FeeDue & { id: string; className: string; studentId: string }>> {
  const [records, paid] = await Promise.all([
    FeeRecord.find({ schoolId, isDeleted: false, ...filter })
      .select('totalAmount fineAmount discountAmount waivedAmount dueDate class section studentId').lean(),
    FeePayment.aggregate<{ _id: string; total: number }>([
      { $match: { schoolId, isDeleted: false, paymentDate: { $lte: asOf } } },
      { $group: { _id: '$feeRecordId', total: { $sum: '$amount' } } },
    ]),
  ]);
  const paidMap = new Map(paid.map((p) => [String(p._id), p.total]));
  return records.map((r) => ({
    id: String(r._id),
    studentId: r.studentId,
    className: `${r.class}-${r.section}`,
    net: round2((r.totalAmount ?? 0) + (r.fineAmount ?? 0) - (r.discountAmount ?? 0) - (r.waivedAmount ?? 0)),
    dueDate: r.dueDate,
    paidToDate: paidMap.get(String(r._id)) ?? 0,
  }));
}

/** Vendor bills dated by `asOf`, less payments made on them by then; on-account payments are advances. */
export async function loadVendorPosition(schoolId: string, asOf: Date): Promise<{ payable: number; advances: number; billCount: number }> {
  const [bills, pays] = await Promise.all([
    VendorBill.find({ schoolId, isDeleted: false, billDate: { $lte: asOf } }).select('amount').lean(),
    VendorPayment.find({ schoolId, isDeleted: false, paymentDate: { $lte: asOf } }).select('amount billId').lean(),
  ]);
  const paidOnBill = new Map<string, number>();
  let advances = 0;
  for (const p of pays) {
    if (p.billId) paidOnBill.set(p.billId, (paidOnBill.get(p.billId) ?? 0) + p.amount);
    else advances += p.amount;
  }
  let payable = 0;
  let billCount = 0;
  for (const b of bills) {
    const owed = b.amount - (paidOnBill.get(String(b._id)) ?? 0);
    if (owed > 0.004) { payable += owed; billCount += 1; }
  }
  return { payable: round2(payable), advances: round2(advances), billCount };
}

/** Salaries that had fallen due by `asOf` and were not paid by then. */
export async function loadSalariesPayable(schoolId: string, asOf: Date): Promise<{ amount: number; count: number }> {
  const rows = await SalaryRecord.find({
    schoolId, isDeleted: false, dueDate: { $lte: asOf },
    $or: [{ status: { $ne: 'paid' } }, { paidDate: { $gt: asOf } }],
  }).select('amount lwpAmount').lean();
  return { amount: round2(rows.reduce((s, r) => s + netSalary(r), 0)), count: rows.length };
}

/** Assets bought by `asOf` and not disposed of, at purchase cost. */
export async function loadFixedAssets(schoolId: string, asOf: Date): Promise<{ amount: number; count: number }> {
  const [row] = await Asset.aggregate<{ total: number; count: number }>([
    { $match: { schoolId, isDeleted: false, status: { $ne: 'disposed' }, $or: [{ purchaseDate: { $lte: asOf } }, { purchaseDate: null }] } },
    { $group: { _id: null, total: { $sum: { $ifNull: ['$purchaseCost', 0] } }, count: { $sum: 1 } } },
  ]);
  return { amount: round2(row?.total ?? 0), count: row?.count ?? 0 };
}

/** Stock on hand at its unit price (inventory keeps no history, so this is today's stock). */
export async function loadInventoryValue(schoolId: string): Promise<number> {
  const [row] = await InventoryItem.aggregate<{ total: number }>([
    { $match: { schoolId, isDeleted: false } },
    { $group: { _id: null, total: { $sum: { $multiply: [{ $ifNull: ['$qtyAvailable', 0] }, { $ifNull: ['$unitPrice', 0] }] } } } },
  ]);
  return round2(row?.total ?? 0);
}

type ModeSum = { _id: MoneyMode; total: number };
const modeOf = (field = '$paymentMode') => ({ $cond: [{ $or: [{ $eq: [field, 'cash'] }, { $eq: [{ $ifNull: [field, null] }, null] }] }, 'cash', 'bank'] });
const sumByMode = (amount: unknown = '$amount', field?: string) => ({ $group: { _id: modeOf(field), total: { $sum: amount } } });
const toModes = (rows: ModeSum[]): Record<MoneyMode, number> => {
  const out: Record<MoneyMode, number> = { cash: 0, bank: 0 };
  for (const r of rows) out[r._id] += r.total;
  return out;
};

/**
 * Cash and bank movement over a span, summed in the database so a balance sheet
 * over years of records stays cheap. Counted exactly like loadLedger, plus
 * staff security deposits (money received that is not income).
 */
export async function loadNetCashBank(schoolId: string, start: Date | null, end: Date, startExclusive = false): Promise<Record<MoneyMode, number>> {
  const base = { schoolId, isDeleted: false };
  const r = range(start, end, startExclusive);
  const [fees, deskIn, deskOut, expenses, vendors, salaries, payroll, deposits] = await Promise.all([
    FeePayment.aggregate<ModeSum>([{ $match: { ...base, paymentDate: r } }, sumByMode()]),
    DeskEntry.aggregate<ModeSum>([{ $match: { ...base, kind: 'other_receipt', entryDate: r } }, sumByMode()]),
    DeskEntry.aggregate<ModeSum>([{ $match: { ...base, kind: 'voucher', entryDate: r } }, sumByMode()]),
    ExpenseRecord.aggregate<ModeSum>([{ $match: { ...base, status: 'approved', date: r } }, sumByMode()]),
    VendorPayment.aggregate<ModeSum>([{ $match: { ...base, paymentDate: r } }, sumByMode()]),
    SalaryRecord.aggregate<ModeSum>([
      { $match: { ...base, status: 'paid', paidDate: r } },
      sumByMode({ $max: [0, { $subtract: ['$amount', { $ifNull: ['$lwpAmount', 0] }] }] }),
    ]),
    PayrollRecord.find({ ...base, status: 'paid', paidAt: r }).select('employeeName month year netSalary paymentMode').lean(),
    loadSecurityDeposits(schoolId, start, end, startExclusive),
  ]);

  const keys = payroll.length ? await salaryRegisterKeys(schoolId, payroll.map((p) => p.year)) : new Set<string>();
  const payrollOut: Record<MoneyMode, number> = { cash: 0, bank: 0 };
  for (const p of payroll) {
    if (!keys.has(salaryKey(p.employeeName, p.month, p.year))) payrollOut[toMoneyMode(p.paymentMode)] += p.netSalary;
  }

  const ins = [toModes(fees), toModes(deskIn)];
  const outs = [toModes(deskOut), toModes(expenses), toModes(vendors), toModes(salaries), payrollOut];
  const net = (m: MoneyMode) => ins.reduce((s, x) => s + x[m], 0) - outs.reduce((s, x) => s + x[m], 0);
  // Security deposit collections carry no payment mode; they are taken in cash.
  return { cash: round2(net('cash') + deposits), bank: round2(net('bank')) };
}
