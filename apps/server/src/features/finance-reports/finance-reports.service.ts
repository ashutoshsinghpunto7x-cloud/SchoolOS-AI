import { z } from 'zod';
import type {
  FinanceBalanceSheetReport as BalanceSheetReport, FinanceIncomeExpenditureReport as IncomeExpenditureReport,
  FinanceMonthlyReport as MonthlyReport, FinanceOpeningBalance,
} from '@schoolos/types';
import { AuthContext } from '../../lib/auth-context';
import { ValidationError } from '../../middlewares/errorHandler';
import { auditService } from '../audit/audit.service';
import { parsePeriod } from '../receipts-center/period-data';
import { SalaryRecord } from '../salary/salary.model';
import { SchoolSettings } from '../school-settings/school-settings.model';
import { schoolSettingsService } from '../school-settings/school-settings.service';
import {
  buildBalanceSheet, buildIncomeExpenditure, feePosition, monthLabel, round2,
} from './finance-compute';
import {
  GROUP, loadDeletedStudentDues, loadFeeDues, loadFixedAssets, loadInventoryValue, loadLedger, loadNetCashBank, loadPendingExpenses,
  loadSalariesPayable, loadSecurityDeposits, loadVendorPosition,
} from './finance-data';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const inr = (n: number): string => `${n < 0 ? '−' : ''}₹${Math.abs(round2(n)).toLocaleString('en-IN')}`;
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Free-text headings get folded to their biggest lines plus "Other". */
const FOLD = [GROUP.VOUCHERS, GROUP.OTHER_RECEIPTS];

const monthQuerySchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month must be YYYY-MM') });
const asOfQuerySchema = z.object({ asOf: z.string().regex(DATE, 'asOf must be YYYY-MM-DD').optional() });
export const openingBalanceSchema = z.object({
  asOf: z.string().regex(DATE, 'asOf must be YYYY-MM-DD'),
  cash: z.number().finite().min(-1e10).max(1e10),
  bank: z.number().finite().min(-1e10).max(1e10),
});

const istStart = (ymd: string): Date => new Date(`${ymd}T00:00:00+05:30`);
const istEnd = (ymd: string): Date => new Date(`${ymd}T23:59:59.999+05:30`);
const todayIst = (): string => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const ymdIst = (d: Date): string => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);

async function schoolName(schoolId: string): Promise<string> {
  const s = await schoolSettingsService.getSettings(schoolId);
  return s.schoolName;
}

/** 1 April of the Indian financial year that contains `ymd`. */
export const financialYearStart = (ymd: string): string => {
  const [y, m] = ymd.split('-').map(Number);
  return `${m >= 4 ? y : y - 1}-04-01`;
};

export const financeReportsService = {
  async incomeExpenditure(query: unknown, ctx: AuthContext): Promise<IncomeExpenditureReport> {
    const period = parsePeriod(query);
    const [lines, pendingExpenses, school] = await Promise.all([
      loadLedger(ctx.schoolId, period.start, period.end),
      loadPendingExpenses(ctx.schoolId, period.start, period.end),
      schoolName(ctx.schoolId),
    ]);
    return {
      school,
      period: { from: period.from, to: period.to },
      ...buildIncomeExpenditure(lines, period.start, period.end, FOLD),
      pendingExpenses,
      generatedAt: new Date().toISOString(),
    };
  },

  async monthly(query: unknown, ctx: AuthContext): Promise<MonthlyReport> {
    const { month } = monthQuerySchema.parse(query);
    const [y, m] = month.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const start = istStart(`${month}-01`);
    const end = istEnd(`${month}-${String(lastDay).padStart(2, '0')}`);
    if (start.getTime() > Date.now() + 86_400_000) throw new ValidationError('That month has not started yet');

    const prevY = m === 1 ? y - 1 : y;
    const prevM = m === 1 ? 12 : m - 1;
    const prevKey = `${prevY}-${String(prevM).padStart(2, '0')}`;
    const prevStart = istStart(`${prevKey}-01`);

    const [lines, pendingExpenses, school, monthDues, allDues, salaryRows] = await Promise.all([
      loadLedger(ctx.schoolId, prevStart, end),
      loadPendingExpenses(ctx.schoolId, start, end),
      schoolName(ctx.schoolId),
      loadFeeDues(ctx.schoolId, end, { dueDate: { $gte: start, $lte: end } }),
      loadFeeDues(ctx.schoolId, end, { dueDate: { $lte: end } }),
      SalaryRecord.find({ schoolId: ctx.schoolId, isDeleted: false, year: y, month: FULL_MONTHS[m - 1] })
        .select('amount lwpAmount status paidDate').lean(),
    ]);

    const current = buildIncomeExpenditure(lines, start, end, FOLD);
    const prev = buildIncomeExpenditure(lines, prevStart, new Date(start.getTime() - 1));

    const billed = round2(monthDues.reduce((s, f) => s + Math.max(0, f.net), 0));
    const collectedOnBilled = round2(monthDues.reduce((s, f) => s + Math.min(Math.max(0, f.net), f.paidToDate), 0));
    const outstanding = feePosition(allDues, end);

    const byClass = new Map<string, { outstanding: number; students: Set<string> }>();
    for (const f of allDues) {
      const owed = Math.max(0, f.net) - f.paidToDate;
      if (owed <= 0.004) continue;
      const c = byClass.get(f.className) ?? { outstanding: 0, students: new Set<string>() };
      c.outstanding += owed;
      c.students.add(f.studentId);
      byClass.set(f.className, c);
    }
    const topClasses = [...byClass.entries()]
      .map(([className, c]) => ({ className, outstanding: round2(c.outstanding), students: c.students.size }))
      .sort((a, b) => b.outstanding - a.outstanding)
      .slice(0, 5);

    const net = (s: { amount: number; lwpAmount?: number }) => Math.max(0, s.amount - (s.lwpAmount ?? 0));
    const paidRows = salaryRows.filter((s) => s.status === 'paid');
    const unpaidRows = salaryRows.filter((s) => s.status !== 'paid');

    return {
      school,
      month,
      label: monthLabel(month),
      period: { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, '0')}` },
      ...current,
      previous: { month: prevKey, label: monthLabel(prevKey), income: prev.income.total, expenditure: prev.expenditure.total, surplus: prev.surplus },
      pendingExpenses,
      fees: {
        billed,
        billedCount: monthDues.length,
        collectedOnBilled,
        collectionRate: billed > 0 ? Math.round((collectedOnBilled / billed) * 1000) / 10 : null,
        collectedInMonth: current.income.groups.find((g) => g.group === GROUP.FEES)?.total ?? 0,
        outstandingAtMonthEnd: outstanding.receivable,
        outstandingCount: outstanding.receivableCount,
        topClasses,
      },
      salaries: {
        count: salaryRows.length,
        total: round2(salaryRows.reduce((s, r) => s + net(r), 0)),
        paid: round2(paidRows.reduce((s, r) => s + net(r), 0)),
        unpaid: round2(unpaidRows.reduce((s, r) => s + net(r), 0)),
        unpaidCount: unpaidRows.length,
      },
      generatedAt: new Date().toISOString(),
    };
  },

  async balanceSheet(query: unknown, ctx: AuthContext): Promise<BalanceSheetReport> {
    const parsed = asOfQuerySchema.parse(query);
    const asOfYmd = parsed.asOf ?? todayIst();
    if (asOfYmd > todayIst()) throw new ValidationError('A balance sheet can only be drawn up to today');
    const asOf = istEnd(asOfYmd);

    const settings = await schoolSettingsService.getSettings(ctx.schoolId);
    const o = settings.financeOpening;
    const useOpening = !!o && o.asOf.getTime() <= asOf.getTime();

    const fyStart = financialYearStart(asOfYmd);
    const [flows, dues, vendor, salaries, deposits, assets, inventory, ytdLines] = await Promise.all([
      useOpening ? loadNetCashBank(ctx.schoolId, o!.asOf, asOf, true) : loadNetCashBank(ctx.schoolId, null, asOf),
      loadFeeDues(ctx.schoolId, asOf),
      loadVendorPosition(ctx.schoolId, asOf),
      loadSalariesPayable(ctx.schoolId, asOf),
      loadSecurityDeposits(ctx.schoolId, null, asOf),
      loadFixedAssets(ctx.schoolId, asOf),
      loadInventoryValue(ctx.schoolId),
      loadLedger(ctx.schoolId, istStart(fyStart), asOf),
    ]);
    const fees = feePosition(dues, asOf);
    const ytd = buildIncomeExpenditure(ytdLines, istStart(fyStart), asOf);

    const sheet = buildBalanceSheet({
      cash: (useOpening ? o!.cash : 0) + flows.cash,
      bank: (useOpening ? o!.bank : 0) + flows.bank,
      feesReceivable: fees.receivable,
      feesReceivableCount: fees.receivableCount,
      vendorAdvances: vendor.advances,
      inventoryValue: inventory,
      fixedAssets: assets.amount,
      vendorPayable: vendor.payable,
      salariesPayable: salaries.amount,
      securityDeposits: deposits,
      feesInAdvance: fees.advance,
    });

    const notes: string[] = [];
    if (!useOpening) {
      notes.push(o
        ? `The opening balance is dated after ${asOfYmd}, so cash and bank are counted from the first recorded entry.`
        : 'No opening balance has been entered, so cash and bank are counted from the first recorded entry. Enter the balances brought forward to make them match the cash book and bank statement.');
    }
    notes.push('Payments by UPI, card, cheque, online and challan are counted as bank; cash as cash in hand.');
    notes.push('Stock is valued at today\'s quantity and unit price; fixed assets at purchase cost, without depreciation.');
    if (salaries.count) notes.push(`${salaries.count} salar${salaries.count === 1 ? 'y' : 'ies'} due by this date had not been paid.`);
    if (vendor.billCount) notes.push(`${vendor.billCount} vendor bill${vendor.billCount === 1 ? '' : 's'} had a balance left to pay.`);
    const cashNow = (useOpening ? o!.cash : 0) + flows.cash;
    const bankNow = (useOpening ? o!.bank : 0) + flows.bank;
    if (bankNow < 0 || cashNow < 0) {
      // Seen on the live books: fees are all taken in cash while salaries go
      // out by bank transfer, and the cash deposited into the bank is never
      // entered — so the bank goes "negative" although cash covers it.
      notes.push(`${bankNow < 0 ? 'Bank' : 'Cash'} shows below zero: more was paid out of it than recorded coming in. Usually the opening balance is missing, or cash deposited into the bank (or withdrawn) has not been entered. Cash and bank together: ${inr(cashNow + bankNow)}.`);
    }
    const removed = await loadDeletedStudentDues(ctx.schoolId);
    if (removed.count) {
      notes.push(`Fees receivable includes ${inr(removed.amount)} on ${removed.count} fee entr${removed.count === 1 ? 'y' : 'ies'} of students who were deleted from the roster. Close these dues (or restore the students) for a true figure.`);
    }

    return {
      school: settings.schoolName,
      asOf: asOfYmd,
      basis: useOpening ? 'opening' : 'records',
      opening: o ? { asOf: ymdIst(o.asOf), cash: o.cash, bank: o.bank } : null,
      ...sheet,
      yearToDate: { from: fyStart, income: ytd.income.total, expenditure: ytd.expenditure.total, surplus: ytd.surplus },
      notes,
      generatedAt: new Date().toISOString(),
    };
  },

  async getOpening(ctx: AuthContext): Promise<FinanceOpeningBalance | null> {
    const s = await schoolSettingsService.getSettings(ctx.schoolId);
    const o = s.financeOpening;
    return o ? { asOf: ymdIst(o.asOf), cash: o.cash, bank: o.bank } : null;
  },

  async setOpening(rawInput: unknown, ctx: AuthContext): Promise<FinanceOpeningBalance> {
    const data = openingBalanceSchema.parse(rawInput);
    if (data.asOf > todayIst()) throw new ValidationError('The opening balance date cannot be in the future');
    await schoolSettingsService.getSettings(ctx.schoolId); // make sure the settings document exists
    // The balance is the position at the END of that day; entries after it are counted on top.
    const financeOpening = { asOf: istEnd(data.asOf), cash: round2(data.cash), bank: round2(data.bank) };
    await SchoolSettings.updateOne({ schoolId: ctx.schoolId }, { $set: { financeOpening, updatedBy: ctx.displayName } });
    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'finance.opening_balance_set', resource: 'school_settings', resourceId: ctx.schoolId,
      details: { asOf: data.asOf, cash: financeOpening.cash, bank: financeOpening.bank },
      ip: ctx.ip, schoolId: ctx.schoolId,
    });
    return { asOf: data.asOf, cash: financeOpening.cash, bank: financeOpening.bank };
  },
};
