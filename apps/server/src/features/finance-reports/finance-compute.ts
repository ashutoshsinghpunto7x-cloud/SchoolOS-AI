/**
 * Pure arithmetic for the school's financial statements. Nothing here touches
 * the database: the loaders in finance-data.ts turn records into these shapes,
 * which keeps every figure on the statements testable on its own.
 */

export type MoneyMode = 'cash' | 'bank';

/** One movement of money in or out of the school. */
export interface LedgerLine {
  side: 'in' | 'out';
  /** Statement section, e.g. "Fee collection", "Salaries", "Vendor payments". */
  group: string;
  /** Line inside the section, e.g. "Tuition", "Electricity". */
  head: string;
  amount: number;
  date: Date;
  mode: MoneyMode;
}

export interface HeadTotal { head: string; amount: number; count: number }
export interface GroupTotal { group: string; total: number; heads: HeadTotal[] }
export interface SideTotal { total: number; cash: number; bank: number; groups: GroupTotal[] }
export interface MonthTotal { month: string; label: string; income: number; expenditure: number; surplus: number }

export interface IncomeExpenditure {
  income: SideTotal;
  expenditure: SideTotal;
  /** Income minus expenditure: positive is a surplus, negative a deficit. */
  surplus: number;
  months: MonthTotal[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const IST_OFFSET_MS = 330 * 60_000;

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/** Payment modes other than cash all settle through the bank. */
export const toMoneyMode = (mode: string | undefined | null): MoneyMode =>
  !mode || mode === 'cash' ? 'cash' : 'bank';

/** "2026-04" for a date, read on the Indian calendar. */
export const monthKey = (d: Date): string => {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}`;
};

export const monthLabel = (key: string): string => {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

/** Every month key from the month of `start` to the month of `end`, inclusive. */
export const monthKeysBetween = (start: Date, end: Date): string[] => {
  const keys: string[] = [];
  let [y, m] = monthKey(start).split('-').map(Number);
  const last = monthKey(end);
  for (let guard = 0; guard < 240; guard++) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    keys.push(key);
    if (key === last) break;
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return keys;
};

function sumSide(lines: LedgerLine[]): SideTotal {
  const groups = new Map<string, Map<string, HeadTotal>>();
  let cash = 0;
  let bank = 0;
  for (const l of lines) {
    if (!(l.amount > 0)) continue;
    if (l.mode === 'cash') cash += l.amount; else bank += l.amount;
    let heads = groups.get(l.group);
    if (!heads) { heads = new Map(); groups.set(l.group, heads); }
    const h = heads.get(l.head) ?? { head: l.head, amount: 0, count: 0 };
    h.amount += l.amount;
    h.count += 1;
    heads.set(l.head, h);
  }
  const out: GroupTotal[] = [...groups.entries()].map(([group, heads]) => {
    const list = [...heads.values()]
      .map((h) => ({ ...h, amount: round2(h.amount) }))
      .sort((a, b) => b.amount - a.amount);
    return { group, total: round2(list.reduce((s, h) => s + h.amount, 0)), heads: list };
  }).sort((a, b) => b.total - a.total);
  return { total: round2(out.reduce((s, g) => s + g.total, 0)), cash: round2(cash), bank: round2(bank), groups: out };
}

/**
 * Folds a free-text heading list (voucher purposes, receipt categories) down to
 * the biggest `keep` lines plus one "Other" line, so a statement stays readable.
 */
export function foldSmallHeads(group: GroupTotal, keep = 10): GroupTotal {
  if (group.heads.length <= keep + 1) return group;
  const top = group.heads.slice(0, keep);
  const rest = group.heads.slice(keep);
  const other: HeadTotal = {
    head: 'Other',
    amount: round2(rest.reduce((s, h) => s + h.amount, 0)),
    count: rest.reduce((s, h) => s + h.count, 0),
  };
  return { ...group, heads: [...top, other] };
}

export function buildIncomeExpenditure(lines: LedgerLine[], start: Date, end: Date, foldGroups: string[] = []): IncomeExpenditure {
  const inRange = lines.filter((l) => l.date >= start && l.date <= end);
  const fold = (s: SideTotal): SideTotal => ({
    ...s,
    groups: s.groups.map((g) => (foldGroups.includes(g.group) ? foldSmallHeads(g) : g)),
  });
  const income = fold(sumSide(inRange.filter((l) => l.side === 'in')));
  const expenditure = fold(sumSide(inRange.filter((l) => l.side === 'out')));

  const byMonth = new Map<string, { income: number; expenditure: number }>(
    monthKeysBetween(start, end).map((k) => [k, { income: 0, expenditure: 0 }]),
  );
  for (const l of inRange) {
    if (!(l.amount > 0)) continue;
    const m = byMonth.get(monthKey(l.date));
    if (!m) continue;
    if (l.side === 'in') m.income += l.amount; else m.expenditure += l.amount;
  }
  const months = [...byMonth.entries()].map(([month, v]) => ({
    month,
    label: monthLabel(month),
    income: round2(v.income),
    expenditure: round2(v.expenditure),
    surplus: round2(v.income - v.expenditure),
  }));

  return { income, expenditure, surplus: round2(income.total - expenditure.total), months };
}

// ── Fees ──────────────────────────────────────────────────────────────────────

export interface FeeDue {
  /** totalAmount + fineAmount − discountAmount − waivedAmount */
  net: number;
  dueDate: Date;
  /** Payments received against this fee up to the statement date. */
  paidToDate: number;
}

/** What is owed on a fee at a date, and what was paid ahead of its due date. */
export function feePosition(fees: FeeDue[], asOf: Date): { receivable: number; receivableCount: number; advance: number } {
  let receivable = 0;
  let receivableCount = 0;
  let advance = 0;
  for (const f of fees) {
    const net = Math.max(0, f.net);
    if (f.dueDate <= asOf) {
      const owed = net - f.paidToDate;
      if (owed > 0.004) { receivable += owed; receivableCount += 1; }
    } else {
      advance += Math.min(net, Math.max(0, f.paidToDate));
    }
  }
  return { receivable: round2(receivable), receivableCount, advance: round2(advance) };
}

// ── Balance sheet ─────────────────────────────────────────────────────────────

export interface SheetLine { label: string; amount: number; note?: string }

export interface BalanceSheetInput {
  cash: number;
  bank: number;
  feesReceivable: number;
  feesReceivableCount: number;
  vendorAdvances: number;
  inventoryValue: number;
  fixedAssets: number;
  vendorPayable: number;
  salariesPayable: number;
  securityDeposits: number;
  feesInAdvance: number;
}

export interface BalanceSheet {
  assets: { current: SheetLine[]; fixed: SheetLine[]; total: number };
  liabilities: { lines: SheetLine[]; total: number };
  /** Assets minus liabilities: the school's own accumulated fund. */
  netWorth: number;
}

export function buildBalanceSheet(i: BalanceSheetInput): BalanceSheet {
  const current: SheetLine[] = [
    { label: 'Cash in hand', amount: round2(i.cash) },
    { label: 'Bank balance', amount: round2(i.bank) },
    { label: 'Fees receivable', amount: round2(i.feesReceivable), note: `${i.feesReceivableCount} unpaid fee entr${i.feesReceivableCount === 1 ? 'y' : 'ies'}` },
    { label: 'Advances to vendors', amount: round2(i.vendorAdvances) },
    { label: 'Stock / inventory', amount: round2(i.inventoryValue) },
  ];
  const fixed: SheetLine[] = [{ label: 'Fixed assets (at cost)', amount: round2(i.fixedAssets) }];
  const lines: SheetLine[] = [
    { label: 'Vendor bills payable', amount: round2(i.vendorPayable) },
    { label: 'Salaries payable', amount: round2(i.salariesPayable) },
    { label: 'Staff security deposits held', amount: round2(i.securityDeposits) },
    { label: 'Fees received in advance', amount: round2(i.feesInAdvance) },
  ];
  const assetsTotal = round2([...current, ...fixed].reduce((s, l) => s + l.amount, 0));
  const liabilitiesTotal = round2(lines.reduce((s, l) => s + l.amount, 0));
  return {
    assets: { current, fixed, total: assetsTotal },
    liabilities: { lines, total: liabilitiesTotal },
    netWorth: round2(assetsTotal - liabilitiesTotal),
  };
}

// ── Payroll de-duplication ────────────────────────────────────────────────────

/**
 * The accountant's salary register and HR's payroll are kept separately and do
 * not write to each other. A payroll payment counts only when the salary
 * register has no entry for the same person and month, so a salary paid in
 * both places is never counted twice.
 */
export const salaryKey = (name: string, month: string | number, year: number): string => {
  const m = typeof month === 'number' ? MONTHS[month - 1] ?? '' : month.slice(0, 3);
  return `${name.trim().toLowerCase().replace(/\s+/g, ' ')}|${m.toLowerCase()}|${year}`;
};
