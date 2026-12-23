import { beforeEach, describe, expect, it, vi } from 'vitest';
import { financeReportsService, financialYearStart } from './finance-reports.service';
import {
  LedgerLine, buildBalanceSheet, buildIncomeExpenditure, feePosition, foldSmallHeads, monthKey, monthKeysBetween,
  salaryKey, toMoneyMode,
} from './finance-compute';

const d = (s: string) => new Date(`${s}+05:30`);
const line = (p: Partial<LedgerLine>): LedgerLine => ({
  side: 'in', group: 'Fee collection', head: 'Tuition', amount: 100, date: d('2026-04-10T10:00:00'), mode: 'cash', ...p,
});

describe('finance-compute', () => {
  it('reads payment modes as cash or bank', () => {
    expect(toMoneyMode('cash')).toBe('cash');
    expect(toMoneyMode(undefined)).toBe('cash');
    for (const m of ['upi', 'cheque', 'online', 'challan', 'sse_upi']) expect(toMoneyMode(m)).toBe('bank');
  });

  it('puts a payment made just after midnight IST in the right month', () => {
    expect(monthKey(d('2026-05-01T00:10:00'))).toBe('2026-05');
    expect(monthKey(d('2026-04-30T23:50:00'))).toBe('2026-04');
  });

  it('lists every month in a span, across a year end', () => {
    expect(monthKeysBetween(d('2026-11-15T00:00:00'), d('2027-02-01T00:00:00'))).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('totals income and expenditure by section, head, mode and month', () => {
    const lines = [
      line({ amount: 5000 }),
      line({ amount: 2500, mode: 'bank', head: 'Transport' }),
      line({ amount: 700, group: 'Other receipts', head: 'Donation', date: d('2026-05-02T10:00:00') }),
      line({ side: 'out', group: 'Salaries', head: 'Staff salaries', amount: 4000, mode: 'bank', date: d('2026-05-05T10:00:00') }),
      line({ side: 'out', group: 'School expenses', head: 'Electricity', amount: 1200 }),
      line({ amount: 999, date: d('2026-07-01T10:00:00') }), // outside the period
      line({ amount: 0 }), // ignored
    ];
    const r = buildIncomeExpenditure(lines, d('2026-04-01T00:00:00'), d('2026-05-31T23:59:59'));
    expect(r.income.total).toBe(8200);
    expect(r.income.cash).toBe(5700);
    expect(r.income.bank).toBe(2500);
    expect(r.income.groups[0]).toMatchObject({ group: 'Fee collection', total: 7500 });
    expect(r.income.groups[0].heads.map((h) => h.head)).toEqual(['Tuition', 'Transport']);
    expect(r.expenditure.total).toBe(5200);
    expect(r.surplus).toBe(3000);
    expect(r.months).toEqual([
      { month: '2026-04', label: 'Apr 2026', income: 7500, expenditure: 1200, surplus: 6300 },
      { month: '2026-05', label: 'May 2026', income: 700, expenditure: 4000, surplus: -3300 },
    ]);
  });

  it('shows a month with no entries as zero rather than leaving it out', () => {
    const r = buildIncomeExpenditure([], d('2026-04-01T00:00:00'), d('2026-06-30T23:59:59'));
    expect(r.months).toHaveLength(3);
    expect(r.surplus).toBe(0);
  });

  it('folds long free-text heading lists into "Other"', () => {
    const heads = Array.from({ length: 15 }, (_, i) => ({ head: `h${i}`, amount: 100 - i, count: 1 }));
    const g = foldSmallHeads({ group: 'Cash vouchers', total: 0, heads });
    expect(g.heads).toHaveLength(11);
    expect(g.heads[10]).toEqual({ head: 'Other', amount: 86 + 87 + 88 + 89 + 90, count: 5 });
  });

  it('splits fees into owed and paid in advance at a date', () => {
    const asOf = d('2026-06-30T23:59:59');
    const r = feePosition([
      { net: 1000, dueDate: d('2026-05-10T00:00:00'), paidToDate: 400 }, // owes 600
      { net: 1000, dueDate: d('2026-06-10T00:00:00'), paidToDate: 1000 }, // settled
      { net: 1000, dueDate: d('2026-07-10T00:00:00'), paidToDate: 300 }, // 300 in advance
      { net: 500, dueDate: d('2026-08-10T00:00:00'), paidToDate: 800 }, // advance capped at the charge
      { net: -50, dueDate: d('2026-05-10T00:00:00'), paidToDate: 0 }, // over-discounted: nothing owed
    ], asOf);
    expect(r).toEqual({ receivable: 600, receivableCount: 1, advance: 800 });
  });

  it('balances the sheet: fund is assets less liabilities', () => {
    const s = buildBalanceSheet({
      cash: 10_000, bank: 50_000, feesReceivable: 20_000, feesReceivableCount: 3, vendorAdvances: 1_000,
      inventoryValue: 4_000, fixedAssets: 100_000, vendorPayable: 6_000, salariesPayable: 30_000,
      securityDeposits: 5_000, feesInAdvance: 2_000,
    });
    expect(s.assets.total).toBe(185_000);
    expect(s.liabilities.total).toBe(43_000);
    expect(s.netWorth).toBe(142_000);
    expect(s.assets.current.find((l) => l.label === 'Fees receivable')?.note).toBe('3 unpaid fee entries');
  });

  it('matches a payroll entry to the salary register by name, month and year', () => {
    expect(salaryKey(' Ravi  Kumar ', 'April', 2026)).toBe(salaryKey('ravi kumar', 4, 2026));
    expect(salaryKey('Ravi Kumar', 'April', 2026)).not.toBe(salaryKey('Ravi Kumar', 5, 2026));
  });
});

// ── Service assembly, with the database loaders replaced ─────────────────────

const data = vi.hoisted(() => ({
  loadLedger: vi.fn(),
  loadPendingExpenses: vi.fn(),
  loadFeeDues: vi.fn(),
  loadVendorPosition: vi.fn(),
  loadSalariesPayable: vi.fn(),
  loadSecurityDeposits: vi.fn(),
  loadFixedAssets: vi.fn(),
  loadInventoryValue: vi.fn(),
  loadNetCashBank: vi.fn(),
  loadDeletedStudentDues: vi.fn(),
}));
const settings = vi.hoisted(() => ({ value: { schoolName: 'Test School', financeOpening: undefined as unknown } }));
const salaryRows = vi.hoisted(() => ({ value: [] as unknown[] }));

vi.mock('./finance-data', async (orig) => ({ ...(await orig<typeof import('./finance-data')>()), ...data }));
vi.mock('../school-settings/school-settings.service', () => ({
  schoolSettingsService: { getSettings: vi.fn(async () => settings.value) },
}));
vi.mock('../salary/salary.model', () => ({
  SalaryRecord: { find: () => ({ select: () => ({ lean: async () => salaryRows.value }) }) },
}));
vi.mock('../audit/audit.service', () => ({ auditService: { log: vi.fn() } }));

const ctx = { userId: 'u1', schoolId: 'S1', displayName: 'Acc', role: 'accountant' };

describe('financeReportsService', () => {
  beforeEach(() => {
    Object.values(data).forEach((f) => f.mockReset());
    data.loadLedger.mockResolvedValue([]);
    data.loadPendingExpenses.mockResolvedValue({ count: 0, amount: 0 });
    data.loadFeeDues.mockResolvedValue([]);
    data.loadVendorPosition.mockResolvedValue({ payable: 0, advances: 0, billCount: 0 });
    data.loadSalariesPayable.mockResolvedValue({ amount: 0, count: 0 });
    data.loadSecurityDeposits.mockResolvedValue(0);
    data.loadFixedAssets.mockResolvedValue({ amount: 0, count: 0 });
    data.loadInventoryValue.mockResolvedValue(0);
    data.loadNetCashBank.mockResolvedValue({ cash: 0, bank: 0 });
    data.loadDeletedStudentDues.mockResolvedValue({ count: 0, amount: 0 });
    settings.value = { schoolName: 'Test School', financeOpening: undefined };
    salaryRows.value = [];
  });

  it('starts the financial year on 1 April', () => {
    expect(financialYearStart('2026-03-31')).toBe('2025-04-01');
    expect(financialYearStart('2026-04-01')).toBe('2026-04-01');
    expect(financialYearStart('2026-12-23')).toBe('2026-04-01');
  });

  it('builds the revenue and expenditure statement for a range', async () => {
    data.loadLedger.mockResolvedValue([line({ amount: 300 }), line({ side: 'out', group: 'Salaries', head: 'Staff salaries', amount: 120 })]);
    data.loadPendingExpenses.mockResolvedValue({ count: 2, amount: 900 });
    const r = await financeReportsService.incomeExpenditure({ from: '2026-04-01', to: '2026-04-30' }, ctx);
    expect(r).toMatchObject({ school: 'Test School', period: { from: '2026-04-01', to: '2026-04-30' }, surplus: 180, pendingExpenses: { count: 2, amount: 900 } });
    expect(r.months).toHaveLength(1);
  });

  it('refuses a reversed or malformed range', async () => {
    await expect(financeReportsService.incomeExpenditure({ from: '2026-05-01', to: '2026-04-01' }, ctx)).rejects.toThrow();
    await expect(financeReportsService.incomeExpenditure({ from: '1 April' , to: '2026-04-01' }, ctx)).rejects.toThrow();
  });

  it('builds the monthly report with the previous month, fees billed and salaries', async () => {
    data.loadLedger.mockResolvedValue([
      line({ amount: 800, date: d('2026-05-04T10:00:00') }),
      line({ amount: 500, date: d('2026-04-20T10:00:00') }),
      line({ side: 'out', group: 'School expenses', head: 'Fuel', amount: 200, date: d('2026-05-09T10:00:00') }),
    ]);
    data.loadFeeDues
      .mockResolvedValueOnce([ // fees that fell due in May
        { id: 'a', studentId: 's1', className: '5-A', net: 1000, dueDate: d('2026-05-10T00:00:00'), paidToDate: 800 },
        { id: 'b', studentId: 's2', className: '5-A', net: 1000, dueDate: d('2026-05-10T00:00:00'), paidToDate: 0 },
      ])
      .mockResolvedValueOnce([ // everything due by the end of May
        { id: 'a', studentId: 's1', className: '5-A', net: 1000, dueDate: d('2026-05-10T00:00:00'), paidToDate: 800 },
        { id: 'b', studentId: 's2', className: '5-A', net: 1000, dueDate: d('2026-05-10T00:00:00'), paidToDate: 0 },
        { id: 'c', studentId: 's3', className: '6-B', net: 400, dueDate: d('2026-04-10T00:00:00'), paidToDate: 0 },
      ]);
    salaryRows.value = [
      { amount: 30000, lwpAmount: 1000, status: 'paid' },
      { amount: 20000, status: 'pending' },
    ];
    const r = await financeReportsService.monthly({ month: '2026-05' }, ctx);
    expect(r.label).toBe('May 2026');
    expect(r.period).toEqual({ from: '2026-05-01', to: '2026-05-31' });
    expect(r.income.total).toBe(800);
    expect(r.expenditure.total).toBe(200);
    expect(r.previous).toMatchObject({ label: 'Apr 2026', income: 500, expenditure: 0, surplus: 500 });
    expect(r.fees).toMatchObject({ billed: 2000, billedCount: 2, collectedOnBilled: 800, collectionRate: 40, collectedInMonth: 800, outstandingAtMonthEnd: 1600, outstandingCount: 3 });
    expect(r.fees.topClasses[0]).toEqual({ className: '5-A', outstanding: 1200, students: 2 });
    expect(r.salaries).toEqual({ count: 2, total: 49000, paid: 29000, unpaid: 20000, unpaidCount: 1 });
  });

  it('refuses a month that has not started', async () => {
    await expect(financeReportsService.monthly({ month: '2099-01' }, ctx)).rejects.toThrow(/not started/);
    await expect(financeReportsService.monthly({ month: '2026-13' }, ctx)).rejects.toThrow();
  });

  it('counts cash and bank on from the opening balance when one is set', async () => {
    settings.value = { schoolName: 'Test School', financeOpening: { asOf: d('2026-03-31T23:59:59'), cash: 1000, bank: 9000 } };
    data.loadNetCashBank.mockResolvedValue({ cash: 500, bank: -2000 });
    data.loadFeeDues.mockResolvedValue([{ id: 'a', studentId: 's', className: '1-A', net: 700, dueDate: d('2026-04-10T00:00:00'), paidToDate: 200 }]);
    data.loadSalariesPayable.mockResolvedValue({ amount: 3000, count: 1 });
    const r = await financeReportsService.balanceSheet({ asOf: '2026-06-30' }, ctx);
    expect(r.basis).toBe('opening');
    expect(data.loadNetCashBank).toHaveBeenCalledWith('S1', expect.any(Date), expect.any(Date), true);
    expect(r.assets.current.find((l) => l.label === 'Cash in hand')?.amount).toBe(1500);
    expect(r.assets.current.find((l) => l.label === 'Bank balance')?.amount).toBe(7000);
    expect(r.assets.current.find((l) => l.label === 'Fees receivable')?.amount).toBe(500);
    expect(r.liabilities.total).toBe(3000);
    expect(r.netWorth).toBe(1500 + 7000 + 500 - 3000);
    expect(r.yearToDate.from).toBe('2026-04-01');
    expect(r.notes.join(' ')).toMatch(/1 salary due/);
  });

  it('counts from the first record, and says so, when no opening balance is set', async () => {
    data.loadNetCashBank.mockResolvedValue({ cash: 200, bank: 300 });
    const r = await financeReportsService.balanceSheet({ asOf: '2026-06-30' }, ctx);
    expect(r.basis).toBe('records');
    expect(data.loadNetCashBank).toHaveBeenCalledWith('S1', null, expect.any(Date));
    expect(r.notes[0]).toMatch(/No opening balance/);
  });

  it('refuses a balance sheet dated in the future', async () => {
    await expect(financeReportsService.balanceSheet({ asOf: '2099-01-01' }, ctx)).rejects.toThrow(/up to today/);
  });

  it('refuses an opening balance dated in the future', async () => {
    await expect(financeReportsService.setOpening({ asOf: '2099-01-01', cash: 1, bank: 1 }, ctx)).rejects.toThrow(/future/);
    await expect(financeReportsService.setOpening({ asOf: '2026-04-01', cash: 'x', bank: 1 }, ctx)).rejects.toThrow();
  });
});

describe('balance sheet notes from live-data findings', () => {
  beforeEach(() => {
    Object.values(data).forEach((f) => f.mockReset());
    data.loadLedger.mockResolvedValue([]);
    data.loadFeeDues.mockResolvedValue([]);
    data.loadVendorPosition.mockResolvedValue({ payable: 0, advances: 0, billCount: 0 });
    data.loadSalariesPayable.mockResolvedValue({ amount: 0, count: 0 });
    data.loadSecurityDeposits.mockResolvedValue(0);
    data.loadFixedAssets.mockResolvedValue({ amount: 0, count: 0 });
    data.loadInventoryValue.mockResolvedValue(0);
    settings.value = { schoolName: 'Test School', financeOpening: undefined };
  });

  it('explains a bank below zero and flags dues of deleted students', async () => {
    data.loadNetCashBank.mockResolvedValue({ cash: 27100, bank: -111000 });
    data.loadDeletedStudentDues.mockResolvedValue({ count: 558, amount: 1002800 });
    const r = await financeReportsService.balanceSheet({ asOf: '2026-12-24' }, ctx);
    expect(r.notes.some((n) => n.startsWith('Bank shows below zero') && n.includes('−₹83,900'))).toBe(true);
    expect(r.notes.some((n) => n.includes('₹10,02,800') && n.includes('558 fee entries'))).toBe(true);
  });

  it('adds neither note when the books are clean', async () => {
    data.loadNetCashBank.mockResolvedValue({ cash: 5000, bank: 1000 });
    data.loadDeletedStudentDues.mockResolvedValue({ count: 0, amount: 0 });
    const r = await financeReportsService.balanceSheet({ asOf: '2026-12-24' }, ctx);
    expect(r.notes.some((n) => /below zero|deleted from the roster/.test(n))).toBe(false);
  });
});
