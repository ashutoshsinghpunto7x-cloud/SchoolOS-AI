import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Printer, CalendarDays, Scale, TrendingUp, Loader2, AlertCircle, Pencil } from 'lucide-react';
import type {
  FinanceBalanceSheetReport, FinanceIncomeExpenditureReport, FinanceMonthlyReport, FinanceSideTotal,
} from '@schoolos/types';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { exportToCSV } from '@/features/reports/components/ExportMenu';
import { cn } from '@/lib/utils';
import {
  useBalanceSheetReport, useFinanceOpening, useIncomeExpenditureReport, useMonthlyFinanceReport, useSetFinanceOpening,
} from '../hooks/useFinanceReports';

const fmt = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
const fmtDate = (ymd: string) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

/** Today on the Indian calendar, as YYYY-MM-DD. */
const todayIst = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const fyStartOf = (ymd: string) => {
  const [y, m] = ymd.split('-').map(Number);
  return `${m >= 4 ? y : y - 1}-04-01`;
};
const shiftYmd = (ymd: string, years: number) => `${Number(ymd.slice(0, 4)) + years}${ymd.slice(4)}`;

type Tab = 'monthly' | 'income-expenditure' | 'balance-sheet';
const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: 'monthly', label: 'Monthly Report', icon: CalendarDays },
  { id: 'income-expenditure', label: 'Revenue & Expenditure', icon: TrendingUp },
  { id: 'balance-sheet', label: 'Balance Sheet', icon: Scale },
];

// ── Small building blocks ───────────────────────────────────────────────────

function Stat({ label, value, sub, dark }: { label: string; value: string; sub?: string; dark?: boolean }) {
  return (
    <div className={cn('rounded-2xl p-4', dark ? 'bg-gray-900' : 'bg-white border border-gray-200')}>
      <p className={cn('text-xs', dark ? 'text-gray-300' : 'text-gray-400')}>{label}</p>
      <p className={cn('text-lg font-bold', dark ? 'text-white' : 'text-gray-900')}>{value}</p>
      {sub && <p className={cn('text-[11px] mt-0.5', dark ? 'text-gray-400' : 'text-gray-400')}>{sub}</p>}
    </div>
  );
}

function Card({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden break-inside-avoid">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
        <h3 className="text-sm font-bold text-gray-800">{title}</h3>
        {right}
      </div>
      {children}
    </div>
  );
}

function Row({ label, amount, bold, muted, note }: { label: string; amount: number; bold?: boolean; muted?: boolean; note?: string }) {
  return (
    <div className={cn('flex items-baseline justify-between px-4 py-2 text-sm', bold && 'bg-gray-50')}>
      <span className={cn(bold ? 'font-bold text-gray-900' : muted ? 'pl-3 text-gray-500' : 'font-semibold text-gray-700')}>
        {label}{note && <span className="ml-1.5 text-[11px] font-normal text-gray-400">{note}</span>}
      </span>
      <span className={cn('tabular-nums shrink-0 ml-3', bold ? 'font-bold text-gray-900' : muted ? 'text-gray-600' : 'font-semibold text-gray-800')}>{fmt(amount)}</span>
    </div>
  );
}

/** One side of a statement: every section with its lines, and the side total. */
function SideStatement({ title, side, totalLabel }: { title: string; side: FinanceSideTotal; totalLabel: string }) {
  return (
    <Card title={title} right={<span className="text-[11px] text-gray-400">Cash {fmt(side.cash)} · Bank {fmt(side.bank)}</span>}>
      <div className="divide-y divide-gray-50">
        {side.groups.map((g) => (
          <div key={g.group} className="py-1">
            <Row label={g.group} amount={g.total} />
            {g.heads.map((h) => <Row key={h.head} label={h.head} amount={h.amount} muted />)}
          </div>
        ))}
        {!side.groups.length && <p className="p-6 text-center text-sm text-gray-400">Nothing recorded in this period</p>}
        <Row label={totalLabel} amount={side.total} bold />
      </div>
    </Card>
  );
}

function MonthTable({ months }: { months: FinanceIncomeExpenditureReport['months'] }) {
  const max = Math.max(1, ...months.flatMap((m) => [m.income, m.expenditure]));
  return (
    <Card title="Month by month">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-gray-400 border-b border-gray-100">
              <th className="text-left font-semibold px-4 py-2">Month</th>
              <th className="text-right font-semibold px-4 py-2">Income</th>
              <th className="text-right font-semibold px-4 py-2">Expenditure</th>
              <th className="text-right font-semibold px-4 py-2">Surplus</th>
              <th className="px-4 py-2 w-40 print:hidden" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {months.map((m) => (
              <tr key={m.month}>
                <td className="px-4 py-2 font-medium text-gray-700">{m.label}</td>
                <td className="px-4 py-2 text-right tabular-nums">{fmt(m.income)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{fmt(m.expenditure)}</td>
                <td className={cn('px-4 py-2 text-right tabular-nums font-semibold', m.surplus < 0 ? 'text-red-600' : 'text-gray-900')}>{fmt(m.surplus)}</td>
                <td className="px-4 py-2 print:hidden">
                  <div className="space-y-1">
                    <div className="h-1.5 bg-gray-800 rounded-full" style={{ width: `${Math.max(2, (m.income / max) * 100)}%` }} />
                    <div className="h-1.5 bg-gray-300 rounded-full" style={{ width: `${Math.max(2, (m.expenditure / max) * 100)}%` }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function State({ loading, error }: { loading: boolean; error: Error | null }) {
  if (loading) return <div className="flex items-center justify-center py-16 text-sm text-gray-400"><Loader2 className="w-4 h-4 animate-spin mr-2" /> Preparing the report…</div>;
  if (error) return <div className="flex items-center gap-2 bg-red-50 border border-red-100 text-red-700 rounded-2xl p-4 text-sm"><AlertCircle className="w-4 h-4 shrink-0" /> {error.message}</div>;
  return null;
}

const surplusLabel = (n: number) => (n < 0 ? 'Deficit' : 'Surplus');
const change = (now: number, before: number) => {
  if (!before) return undefined;
  const pct = Math.round(((now - before) / Math.abs(before)) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}% vs last month`;
};

// ── CSV rows per tab ────────────────────────────────────────────────────────

const statementRows = (r: FinanceIncomeExpenditureReport) => [
  ...r.income.groups.flatMap((g) => g.heads.map((h) => ({ Side: 'Income', Section: g.group, Head: h.head, Entries: h.count, Amount: h.amount }))),
  { Side: 'Income', Section: 'TOTAL', Head: '', Entries: '', Amount: r.income.total },
  ...r.expenditure.groups.flatMap((g) => g.heads.map((h) => ({ Side: 'Expenditure', Section: g.group, Head: h.head, Entries: h.count, Amount: h.amount }))),
  { Side: 'Expenditure', Section: 'TOTAL', Head: '', Entries: '', Amount: r.expenditure.total },
  { Side: surplusLabel(r.surplus), Section: '', Head: '', Entries: '', Amount: r.surplus },
];

const sheetRows = (r: FinanceBalanceSheetReport) => [
  ...r.assets.current.map((l) => ({ Side: 'Assets', Item: l.label, Amount: l.amount })),
  ...r.assets.fixed.map((l) => ({ Side: 'Assets', Item: l.label, Amount: l.amount })),
  { Side: 'Assets', Item: 'TOTAL ASSETS', Amount: r.assets.total },
  ...r.liabilities.lines.map((l) => ({ Side: 'Liabilities', Item: l.label, Amount: l.amount })),
  { Side: 'Liabilities', Item: 'TOTAL LIABILITIES', Amount: r.liabilities.total },
  { Side: 'Fund', Item: 'School fund (assets less liabilities)', Amount: r.netWorth },
];

// ── Page ────────────────────────────────────────────────────────────────────

export function FinancialReportsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const role = user?.role ?? 'accountant';
  const home = role === 'principal' ? '/principal' : role === 'admin' ? '/admin' : '/accountant';
  const canSetOpening = role === 'accountant' || role === 'admin';

  const today = todayIst();
  const [tab, setTab] = useState<Tab>('monthly');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [from, setFrom] = useState(fyStartOf(today));
  const [to, setTo] = useState(today);
  const [asOf, setAsOf] = useState(today);

  const monthly = useMonthlyFinanceReport(month, tab === 'monthly');
  const ie = useIncomeExpenditureReport(from, to, tab === 'income-expenditure');
  const sheet = useBalanceSheetReport(asOf, tab === 'balance-sheet');

  const school = monthly.data?.school ?? ie.data?.school ?? sheet.data?.school ?? '';
  const printSubtitle =
    tab === 'monthly' ? `Monthly Financial Report · ${monthly.data?.label ?? month}`
      : tab === 'income-expenditure' ? `Revenue & Expenditure · ${fmtDate(from)} to ${fmtDate(to)}`
        : `Balance Sheet as at ${fmtDate(asOf)}`;

  function handleExport() {
    if (tab === 'monthly' && monthly.data) exportToCSV(statementRows(monthly.data), `monthly-report-${month}`);
    if (tab === 'income-expenditure' && ie.data) {
      exportToCSV([
        ...statementRows(ie.data),
        ...ie.data.months.map((m) => ({ Side: 'Month', Section: m.label, Head: 'Income / Expenditure / Surplus', Entries: `${m.income} / ${m.expenditure}`, Amount: m.surplus })),
      ], `revenue-expenditure-${from}-to-${to}`);
    }
    if (tab === 'balance-sheet' && sheet.data) exportToCSV(sheetRows(sheet.data), `balance-sheet-${asOf}`);
  }

  const setPreset = (preset: 'month' | 'fy' | 'last-fy') => {
    if (preset === 'month') { setFrom(`${today.slice(0, 7)}-01`); setTo(today); }
    if (preset === 'fy') { setFrom(fyStartOf(today)); setTo(today); }
    if (preset === 'last-fy') { const s = shiftYmd(fyStartOf(today), -1); setFrom(s); setTo(`${Number(s.slice(0, 4)) + 1}-03-31`); }
  };

  return (
    <div className="min-h-screen bg-[#FBF8F3]">
      <style>{`@media print { .report-print-header { display: block !important; } }`}</style>
      <div className="report-print-header hidden px-4 pt-4 pb-2 text-center">
        <p className="text-lg font-bold text-gray-900">{school}</p>
        <p className="text-xs text-gray-500">{printSubtitle}{' · Generated '}{fmtDate(today)}</p>
      </div>

      <div className="bg-white border-b border-gray-200 px-4 py-4 flex items-center gap-3 print:hidden">
        <button onClick={() => navigate(home)} aria-label="Back" className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-gray-100 transition-colors">
          <ArrowLeft className="w-5 h-5 text-gray-600" />
        </button>
        <h1 className="text-base font-bold text-gray-900 flex-1">Financial Reports</h1>
        <button onClick={() => window.print()} className="h-9 px-3 border border-gray-200 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-50 flex items-center gap-1.5">
          <Printer className="w-3.5 h-3.5" /> Print
        </button>
        <button onClick={handleExport} className="h-9 px-3 bg-[#1B2A4E] hover:bg-[#2C4177] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5">
          <Download className="w-3.5 h-3.5" /> Export CSV
        </button>
      </div>

      <div className="px-4 lg:px-8 py-4 w-full space-y-4">
        <div className="flex gap-2 overflow-x-auto pb-1 print:hidden">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={cn(
                'px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 flex items-center gap-1.5 transition-colors',
                tab === id ? 'bg-[#1B2A4E] text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50',
              )}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        {tab === 'monthly' && (
          <>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <span className="text-xs font-semibold text-gray-500">Month:</span>
              <input type="month" value={month} max={today.slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} className="h-9 px-2.5 rounded-lg border border-gray-200 text-xs" />
            </div>
            <State loading={monthly.isLoading} error={monthly.error} />
            {monthly.data && <MonthlyView r={monthly.data} />}
          </>
        )}

        {tab === 'income-expenditure' && (
          <>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <span className="text-xs font-semibold text-gray-500">Period:</span>
              <input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className="h-9 px-2.5 rounded-lg border border-gray-200 text-xs" />
              <span className="text-xs text-gray-400">to</span>
              <input type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className="h-9 px-2.5 rounded-lg border border-gray-200 text-xs" />
              <button onClick={() => setPreset('month')} className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-600 hover:bg-gray-50">This month</button>
              <button onClick={() => setPreset('fy')} className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-600 hover:bg-gray-50">This financial year</button>
              <button onClick={() => setPreset('last-fy')} className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-600 hover:bg-gray-50">Last financial year</button>
            </div>
            <State loading={ie.isLoading} error={ie.error} />
            {ie.data && <IncomeExpenditureView r={ie.data} />}
          </>
        )}

        {tab === 'balance-sheet' && (
          <>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <span className="text-xs font-semibold text-gray-500">As at:</span>
              <input type="date" value={asOf} max={today} onChange={(e) => e.target.value && setAsOf(e.target.value)} className="h-9 px-2.5 rounded-lg border border-gray-200 text-xs" />
              <button onClick={() => setAsOf(today)} className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-600 hover:bg-gray-50">Today</button>
              <button onClick={() => setAsOf(`${Number(fyStartOf(today).slice(0, 4))}-03-31`)} className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-600 hover:bg-gray-50">Last year end (31 Mar)</button>
            </div>
            <State loading={sheet.isLoading} error={sheet.error} />
            {sheet.data && <BalanceSheetView r={sheet.data} canSetOpening={canSetOpening} />}
          </>
        )}
      </div>
    </div>
  );
}

function MonthlyView({ r }: { r: FinanceMonthlyReport }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Total income" value={fmt(r.income.total)} sub={change(r.income.total, r.previous.income)} />
        <Stat label="Total expenditure" value={fmt(r.expenditure.total)} sub={change(r.expenditure.total, r.previous.expenditure)} />
        <Stat label={surplusLabel(r.surplus)} value={fmt(Math.abs(r.surplus))} sub={`${r.previous.label}: ${fmt(r.previous.surplus)}`} dark />
        <Stat label="Fees outstanding at month end" value={fmt(r.fees.outstandingAtMonthEnd)} sub={`${r.fees.outstandingCount} unpaid entries`} />
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <Card title="Fees this month">
          <div className="divide-y divide-gray-50">
            <Row label="Fees due this month" amount={r.fees.billed} note={`${r.fees.billedCount} entries`} />
            <Row label="Paid against them by month end" amount={r.fees.collectedOnBilled} note={r.fees.collectionRate !== null ? `${r.fees.collectionRate}%` : undefined} />
            <Row label="All fees collected in the month" amount={r.fees.collectedInMonth} />
          </div>
          {!!r.fees.topClasses.length && (
            <div className="border-t border-gray-100">
              <p className="px-4 pt-3 pb-1 text-xs font-semibold text-gray-400">Most outstanding, by class</p>
              {r.fees.topClasses.map((c) => <Row key={c.className} label={`Class ${c.className}`} amount={c.outstanding} note={`${c.students} student${c.students === 1 ? '' : 's'}`} muted />)}
            </div>
          )}
        </Card>
        <Card title="Salaries for the month">
          <div className="divide-y divide-gray-50">
            <Row label="Salary bill" amount={r.salaries.total} note={`${r.salaries.count} staff`} />
            <Row label="Paid" amount={r.salaries.paid} />
            <Row label="Still to pay" amount={r.salaries.unpaid} note={r.salaries.unpaidCount ? `${r.salaries.unpaidCount} staff` : undefined} />
          </div>
          {r.pendingExpenses.count > 0 && (
            <p className="px-4 py-3 border-t border-gray-100 text-xs text-amber-700 bg-amber-50">
              {r.pendingExpenses.count} expense{r.pendingExpenses.count === 1 ? '' : 's'} worth {fmt(r.pendingExpenses.amount)} await approval and are not counted.
            </p>
          )}
        </Card>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <SideStatement title="Income" side={r.income} totalLabel="Total income" />
        <SideStatement title="Expenditure" side={r.expenditure} totalLabel="Total expenditure" />
      </div>
    </div>
  );
}

function IncomeExpenditureView({ r }: { r: FinanceIncomeExpenditureReport }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Total revenue" value={fmt(r.income.total)} sub={`Cash ${fmt(r.income.cash)} · Bank ${fmt(r.income.bank)}`} />
        <Stat label="Total expenditure" value={fmt(r.expenditure.total)} sub={`Cash ${fmt(r.expenditure.cash)} · Bank ${fmt(r.expenditure.bank)}`} />
        <Stat label={`${surplusLabel(r.surplus)} for the period`} value={fmt(Math.abs(r.surplus))} dark />
        <Stat label="Expenses awaiting approval" value={fmt(r.pendingExpenses.amount)} sub={`${r.pendingExpenses.count} not counted`} />
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <SideStatement title="Revenue (income)" side={r.income} totalLabel="Total revenue" />
        <SideStatement title="Expenditure" side={r.expenditure} totalLabel="Total expenditure" />
      </div>
      <div className={cn('rounded-2xl p-4 flex items-center justify-between', r.surplus < 0 ? 'bg-red-50 border border-red-100' : 'bg-emerald-50 border border-emerald-100')}>
        <span className="text-sm font-bold text-gray-800">
          {r.surplus < 0 ? 'Excess of expenditure over income' : 'Excess of income over expenditure'}
        </span>
        <span className={cn('text-lg font-bold tabular-nums', r.surplus < 0 ? 'text-red-700' : 'text-emerald-700')}>{fmt(Math.abs(r.surplus))}</span>
      </div>
      {r.months.length > 1 && <MonthTable months={r.months} />}
    </div>
  );
}

function BalanceSheetView({ r, canSetOpening }: { r: FinanceBalanceSheetReport; canSetOpening: boolean }) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="space-y-4">
      <div className="grid md:grid-cols-2 gap-4">
        <Card title="Assets">
          <div className="divide-y divide-gray-50">
            <p className="px-4 pt-3 pb-1 text-xs font-semibold text-gray-400">Current assets</p>
            {r.assets.current.map((l) => <Row key={l.label} label={l.label} amount={l.amount} note={l.note} muted />)}
            <p className="px-4 pt-3 pb-1 text-xs font-semibold text-gray-400">Fixed assets</p>
            {r.assets.fixed.map((l) => <Row key={l.label} label={l.label} amount={l.amount} note={l.note} muted />)}
            <Row label="Total assets" amount={r.assets.total} bold />
          </div>
        </Card>
        <Card title="Liabilities & fund">
          <div className="divide-y divide-gray-50">
            <p className="px-4 pt-3 pb-1 text-xs font-semibold text-gray-400">Liabilities</p>
            {r.liabilities.lines.map((l) => <Row key={l.label} label={l.label} amount={l.amount} note={l.note} muted />)}
            <Row label="Total liabilities" amount={r.liabilities.total} />
            <p className="px-4 pt-3 pb-1 text-xs font-semibold text-gray-400">School fund</p>
            <Row label="Accumulated fund (assets less liabilities)" amount={r.netWorth} muted />
            <Row label="Total liabilities & fund" amount={r.liabilities.total + r.netWorth} bold />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Stat label={`Revenue since ${fmtDate(r.yearToDate.from)}`} value={fmt(r.yearToDate.income)} />
        <Stat label="Expenditure in the same period" value={fmt(r.yearToDate.expenditure)} />
        <Stat label={`${surplusLabel(r.yearToDate.surplus)} for the year so far`} value={fmt(Math.abs(r.yearToDate.surplus))} dark />
      </div>

      <Card
        title="Opening balance"
        right={canSetOpening && !editing ? (
          <button onClick={() => setEditing(true)} className="text-xs font-semibold text-[#1B2A4E] flex items-center gap-1 print:hidden"><Pencil className="w-3 h-3" /> {r.opening ? 'Change' : 'Enter'}</button>
        ) : undefined}
      >
        {editing ? (
          <OpeningForm initial={r.opening} onDone={() => setEditing(false)} />
        ) : (
          <p className="px-4 py-3 text-sm text-gray-600">
            {r.opening
              ? <>Cash {fmt(r.opening.cash)} and bank {fmt(r.opening.bank)} brought forward on {fmtDate(r.opening.asOf)}.</>
              : <>None entered yet.{canSetOpening ? ' Enter the cash and bank balances the school started with so the sheet matches your cash book.' : ' The accountant can enter it.'}</>}
          </p>
        )}
      </Card>

      {!!r.notes.length && (
        <ul className="text-xs text-gray-500 space-y-1 list-disc pl-5">
          {r.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}
    </div>
  );
}

function OpeningForm({ initial, onDone }: { initial: FinanceBalanceSheetReport['opening']; onDone: () => void }) {
  const opening = useFinanceOpening();
  const save = useSetFinanceOpening();
  const start = initial ?? opening.data ?? null;
  const [asOf, setAsOf] = useState(start?.asOf ?? `${Number(fyStartOf(todayIst()).slice(0, 4))}-03-31`);
  const [cash, setCash] = useState(String(start?.cash ?? ''));
  const [bank, setBank] = useState(String(start?.bank ?? ''));
  const valid = asOf && cash.trim() !== '' && bank.trim() !== '' && Number.isFinite(Number(cash)) && Number.isFinite(Number(bank));

  const submit = async () => {
    if (!valid) return;
    try {
      await save.mutateAsync({ asOf, cash: Number(cash), bank: Number(bank) });
      onDone();
    } catch { /* message shown below */ }
  };

  return (
    <div className="px-4 py-3 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="text-xs font-semibold text-gray-500 space-y-1">
          <span>Balances at the end of</span>
          <input type="date" value={asOf} max={todayIst()} onChange={(e) => setAsOf(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-gray-200 text-sm font-normal text-gray-800" />
        </label>
        <label className="text-xs font-semibold text-gray-500 space-y-1">
          <span>Cash in hand (₹)</span>
          <input inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-gray-200 text-sm font-normal text-gray-800" />
        </label>
        <label className="text-xs font-semibold text-gray-500 space-y-1">
          <span>Bank balance (₹)</span>
          <input inputMode="decimal" value={bank} onChange={(e) => setBank(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-gray-200 text-sm font-normal text-gray-800" />
        </label>
      </div>
      <p className="text-[11px] text-gray-400">Entries after this date are added to these balances.</p>
      {save.error && <p className="text-xs text-red-600">{save.error.message}</p>}
      <div className="flex gap-2">
        <button disabled={!valid || save.isPending} onClick={submit} className="h-9 px-4 bg-[#1B2A4E] hover:bg-[#2C4177] disabled:opacity-50 text-white rounded-xl text-xs font-semibold">
          {save.isPending ? 'Saving…' : 'Save opening balance'}
        </button>
        <button onClick={onDone} className="h-9 px-4 border border-gray-200 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-50">Cancel</button>
      </div>
    </div>
  );
}
