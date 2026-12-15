import { useMemo, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Download, FilePlus2, Loader2, Printer, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import type { AccountantDashboardData, FeeDefaulter } from '@schoolos/types';
import { useCreateDeskEntry } from '../hooks/useReceiptsCenter';
import { useGroupedDefaulters } from '../hooks/useAccountantWorkspace';
import { DESK_PAYMENT_MODE_OPTIONS, type DeskEntry, type DeskPaymentMode } from '../api/receipts-center.api';
import { deliverEntryPdf } from './DeskEntryList';
import {
  BentoCard,
  BentoShell,
  BentoTitle,
  DesktopLeftIconRail,
  BentoGreeting,
  type RailItem,
} from '@/components/dashboard/DesktopBentoBlocks';

// Accountant (fees desk) home on a laptop / desktop: today's money, create an
// invoice without leaving the page, the defaulter list and pending fees by
// class. Phones keep the existing layout in AccountantDashboard.

const inr = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
const sum = (s?: { cash?: number; online?: number; bankTransfer?: number }) =>
  (s?.cash ?? 0) + (s?.online ?? 0) + (s?.bankTransfer ?? 0);
const MODE_LABEL: Record<string, string> = { cash: 'Cash', online: 'Online', upi: 'UPI', bank_transfer: 'Bank', cheque: 'Cheque', card: 'Card' };

export function AccountantDesktopBento({
  firstName,
  greetingText,
  railItems,
  data,
  isLoading,
  onNavigate,
  onOpenTab,
}: {
  firstName: string;
  greetingText: string;
  railItems: RailItem[];
  data?: AccountantDashboardData;
  isLoading: boolean;
  onNavigate: (path: string) => void;
  onOpenTab: (tab: 'invoice' | 'other-payment') => void;
}) {
  const invoiceRef = useRef<HTMLInputElement>(null);
  const focusInvoice = () => {
    invoiceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    invoiceRef.current?.focus({ preventScroll: true });
  };
  const rail = railItems.map((r) => (r.label === 'Create Invoice' ? { ...r, path: undefined, onClick: focusInvoice } : r));

  return (
    <BentoShell rail={<DesktopLeftIconRail items={rail} onNavigate={onNavigate} maxVisible={11} />}>
      <div className="flex-[1.15] min-h-0 grid grid-cols-12 gap-4">
        <MoneyHero firstName={firstName} greetingText={greetingText} data={data} isLoading={isLoading}
          onNavigate={onNavigate} onCreateInvoice={focusInvoice} onOtherPayment={() => onOpenTab('other-payment')} />
        <div className="col-span-4 min-h-0">
          <RecentCollectionsCard data={data} isLoading={isLoading} onNavigate={onNavigate} />
        </div>
      </div>
      <div className="flex-1 min-h-0 grid grid-cols-3 gap-4">
        <QuickInvoiceCard inputRef={invoiceRef} onOpenFull={() => onOpenTab('invoice')} />
        <DefaultersCard data={data} isLoading={isLoading} onNavigate={onNavigate} />
        <PendingByClassCard data={data} onNavigate={onNavigate} />
      </div>
    </BentoShell>
  );
}

// ── Hero ─────────────────────────────────────────────────────────────────────

function MoneyHero({
  firstName, greetingText, data, isLoading, onNavigate, onCreateInvoice, onOtherPayment,
}: {
  firstName: string; greetingText: string; data?: AccountantDashboardData; isLoading: boolean;
  onNavigate: (p: string) => void; onCreateInvoice: () => void; onOtherPayment: () => void;
}) {
  const inToday = sum(data?.todayCollected);
  const outToday = sum(data?.todayPaidOut);
  const fs = data?.feeSummary;
  const tile = (label: string, value: string, sub: string, color: string, path?: string) => (
    <button type="button" onClick={() => path && onNavigate(path)} disabled={!path}
      className="bg-white/85 hover:bg-white rounded-2xl px-3.5 py-3 text-left transition-colors cursor-pointer disabled:cursor-default min-w-0">
      <div className="text-[12px] font-medium text-[#55607A] truncate">{label}</div>
      <div className={`text-[22px] leading-tight font-extrabold mt-0.5 truncate ${color}`}>{isLoading ? '…' : value}</div>
      <div className="text-[11.5px] text-[#55607A] mt-0.5 truncate">{isLoading ? '' : sub}</div>
    </button>
  );

  return (
    <BentoCard tone="lavender" className="col-span-8 overflow-y-auto">
      <div className="flex items-start justify-between gap-3 flex-wrap shrink-0">
        <BentoGreeting greetingText={greetingText} firstName={firstName} />
        <div className="flex gap-2.5 flex-wrap">
          <button type="button" onClick={() => onNavigate('/accountant/collect-fee')}
            className="h-9 px-4 rounded-full bg-[#1B2A4E] hover:bg-[#152240] text-white text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer">
            <Wallet className="w-4 h-4" /> Collect fee
          </button>
          <button type="button" onClick={onCreateInvoice}
            className="h-9 px-4 rounded-full bg-white hover:bg-white/80 text-[#1B2A4E] text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer">
            <FilePlus2 className="w-4 h-4" /> Create invoice
          </button>
          <button type="button" onClick={onOtherPayment}
            className="h-9 px-4 rounded-full bg-white hover:bg-white/80 text-[#1B2A4E] text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer">
            Other payment
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2.5 mt-4 shrink-0">
        {tile('Fees collected today', inr(inToday), `Cash ${inr(data?.todayCollected?.cash ?? 0)} · Online ${inr((data?.todayCollected?.online ?? 0) + (data?.todayCollected?.bankTransfer ?? 0))}`, 'text-[#2B8A3E]', '/accountant/fee-records')}
        {tile('Paid out today', inr(outToday), 'Expenses and vendor payments', 'text-[#C2410C]', '/accountant/expenses')}
        {tile('Pending fees', inr(fs?.totalOutstanding ?? 0), `${fs?.pendingCount ?? 0} fee records unpaid`, 'text-[#C92A2A]', '/accountant/pending-fees')}
        {tile('Overdue', String(fs?.overdueCount ?? 0), 'past their due date', 'text-[#1B2A4E]', '/accountant/pending-fees')}
      </div>

      {!isLoading && (data?.overdueVendorBills?.length ?? 0) > 0 && (
        <button type="button" onClick={() => onNavigate('/accountant/vendors')}
          className="mt-auto pt-3 shrink-0 text-left text-[14px] text-[#1B2A4E] hover:underline cursor-pointer">
          {data!.overdueVendorBills.length} vendor bill{data!.overdueVendorBills.length === 1 ? ' is' : 's are'} overdue
          {data!.vendorOutstandingTotal ? <> (<b>{inr(data!.vendorOutstandingTotal)}</b> outstanding to vendors)</> : null}.
        </button>
      )}
    </BentoCard>
  );
}

// ── Today's collections ──────────────────────────────────────────────────────

function RecentCollectionsCard({ data, isLoading, onNavigate }: { data?: AccountantDashboardData; isLoading: boolean; onNavigate: (p: string) => void }) {
  const rows = data?.recentCollections ?? [];
  return (
    <BentoCard tone="sky" className="h-full">
      <BentoTitle right={<button type="button" onClick={() => onNavigate('/accountant/fee-records')} className="text-[13px] font-semibold text-[#1B2A4E] hover:underline cursor-pointer">All records →</button>}>
        Latest receipts
      </BentoTitle>
      {isLoading ? (
        <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#1B2A4E]" /></div>
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-[14px] text-[#55607A]">No fees collected yet.</p>
      ) : (
        <ul className="flex-1 min-h-0 divide-y divide-[#1B2A4E]/10 overflow-y-auto">
          {rows.slice(0, 8).map((r) => (
            <li key={r.paymentId} className="py-2.5 flex items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold text-[#1B2A4E] truncate">{r.studentName}</span>
                <span className="block text-[12.5px] text-[#3B4660]">
                  {r.class}-{r.section} · {MODE_LABEL[r.paymentMode] ?? r.paymentMode} ·{' '}
                  {new Date(r.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                </span>
              </span>
              <span className="text-[15px] font-bold text-[#2B8A3E] shrink-0">{inr(r.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </BentoCard>
  );
}

// ── Create invoice (daily voucher) ───────────────────────────────────────────

function QuickInvoiceCard({ inputRef, onOpenFull }: { inputRef: React.RefObject<HTMLInputElement>; onOpenFull: () => void }) {
  const [party, setParty] = useState('');
  const [purpose, setPurpose] = useState('');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<DeskPaymentMode>('cash');
  const [ref, setRef] = useState('');
  const [saved, setSaved] = useState<DeskEntry | null>(null);
  const [pdfBusy, setPdfBusy] = useState<'print' | 'download' | null>(null);
  const { mutateAsync: createEntry, isPending } = useCreateDeskEntry();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!party.trim()) { toast.error('Who is it paid to?'); return; }
    if (!Number.isFinite(amt) || amt <= 0) { toast.error('Enter an amount above ₹0'); return; }
    try {
      const entry = await createEntry({
        kind: 'voucher',
        party: party.trim(),
        category: purpose.trim() || 'Daily Cash Voucher',
        amount: amt,
        paymentMode: mode,
        referenceNumber: ref.trim() || undefined,
      });
      setSaved(entry);
      setParty(''); setPurpose(''); setAmount(''); setRef('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the invoice');
    }
  };
  const pdf = async (action: 'print' | 'download') => {
    if (!saved) return;
    setPdfBusy(action);
    try { await deliverEntryPdf(saved, action); } finally { setPdfBusy(null); }
  };

  const field = 'w-full h-10 px-3.5 rounded-xl bg-white text-[14px] text-[#1B2A4E] placeholder:text-[#ADB5BD] border border-transparent focus:border-[#1B2A4E]/20 focus:outline-none';

  return (
    <BentoCard tone="mint" className="h-full">
      <BentoTitle right={<button type="button" onClick={onOpenFull} className="text-[13px] font-semibold text-[#1B2A4E] hover:underline cursor-pointer">Today&apos;s invoices →</button>}>
        Create invoice
      </BentoTitle>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-2 flex-1 min-h-0 overflow-y-auto -mx-1 px-1">
        <input ref={inputRef} value={party} onChange={(e) => setParty(e.target.value)} placeholder="Paid to (vendor, staff…)" aria-label="Paid to" className={field} />
        <input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="For (e.g. lab supplies, repairs)" aria-label="Purpose" className={field} />
        <div className="grid grid-cols-2 gap-2">
          <input type="number" inputMode="decimal" min="1" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount ₹" aria-label="Amount in rupees" className={field} />
          <select value={mode} onChange={(e) => setMode(e.target.value as DeskPaymentMode)} aria-label="Payment mode" className={`${field} cursor-pointer`}>
            {DESK_PAYMENT_MODE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        {mode !== 'cash' && (
          <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Cheque / UTR / reference no. (optional)" aria-label="Reference number" className={field} />
        )}
        {saved && (
          <div className="flex items-center gap-2 bg-white/70 rounded-2xl px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#2B8A3E] mr-auto">
              <CheckCircle2 className="w-4 h-4" /> {saved.entryNumber} saved
            </span>
            <button type="button" onClick={() => void pdf('print')} disabled={!!pdfBusy}
              className="h-8 px-3 rounded-lg bg-white text-[12.5px] font-semibold text-[#1B2A4E] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
              {pdfBusy === 'print' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />} Print
            </button>
            <button type="button" onClick={() => void pdf('download')} disabled={!!pdfBusy}
              className="h-8 px-3 rounded-lg bg-white text-[12.5px] font-semibold text-[#1B2A4E] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
              {pdfBusy === 'download' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />} PDF
            </button>
          </div>
        )}
        <button type="submit" disabled={isPending}
          className="mt-auto shrink-0 h-10 rounded-full bg-[#1E6B3A] hover:bg-[#185A30] text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer">
          {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <FilePlus2 className="w-4 h-4" />} Save invoice
        </button>
      </form>
    </BentoCard>
  );
}

// ── Defaulter list ───────────────────────────────────────────────────────────

interface StudentDue { studentId: string; studentName: string; label: string; balance: number; daysOverdue: number; heads: number }

function groupByStudent(rows: FeeDefaulter[]): StudentDue[] {
  const map = new Map<string, StudentDue>();
  rows.forEach((d) => {
    const cur = map.get(d.studentId) ?? { studentId: d.studentId, studentName: d.studentName, label: `${d.class}-${d.section}`, balance: 0, daysOverdue: 0, heads: 0 };
    cur.balance += d.balance;
    cur.daysOverdue = Math.max(cur.daysOverdue, d.daysOverdue);
    cur.heads += 1;
    map.set(d.studentId, cur);
  });
  return [...map.values()].sort((a, b) => b.daysOverdue - a.daysOverdue || b.balance - a.balance);
}

function DefaultersCard({ data, isLoading, onNavigate }: { data?: AccountantDashboardData; isLoading: boolean; onNavigate: (p: string) => void }) {
  const students = useMemo(() => groupByStudent(data?.defaulters ?? []), [data]);
  return (
    <BentoCard tone="rose" className="h-full">
      <BentoTitle right={<button type="button" onClick={() => onNavigate('/accountant/pending-fees')} className="text-[13px] font-semibold text-[#1B2A4E] hover:underline cursor-pointer">Full list →</button>}>
        Defaulter list
      </BentoTitle>
      {isLoading ? (
        <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#1B2A4E]" /></div>
      ) : students.length === 0 ? (
        <p className="py-8 text-center text-[14px] text-[#55607A]">No fee defaulters right now.</p>
      ) : (
        <ul className="flex-1 min-h-0 divide-y divide-[#1B2A4E]/10 overflow-y-auto">
          {students.slice(0, 10).map((s) => (
            <li key={s.studentId} className="py-2.5 flex items-center gap-3">
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-semibold text-[#1B2A4E] truncate">{s.studentName}</span>
                <span className="block text-[12.5px] text-[#3B4660]">
                  {s.label} · {s.daysOverdue > 0 ? `${s.daysOverdue} day${s.daysOverdue === 1 ? '' : 's'} overdue` : 'due now'}
                  {s.heads > 1 ? ` · ${s.heads} fees` : ''}
                </span>
              </span>
              <span className="text-[15px] font-bold text-[#C92A2A] shrink-0">{inr(s.balance)}</span>
              <button type="button" onClick={() => onNavigate(`/accountant/collect-fee?studentId=${encodeURIComponent(s.studentId)}`)}
                className="h-9 px-3.5 rounded-full bg-[#1B2A4E] hover:bg-[#152240] text-white text-[12.5px] font-bold cursor-pointer shrink-0">
                Collect
              </button>
            </li>
          ))}
        </ul>
      )}
    </BentoCard>
  );
}

// ── Pending fees by class ────────────────────────────────────────────────────

function PendingByClassCard({ data, onNavigate }: { data?: AccountantDashboardData; onNavigate: (p: string) => void }) {
  const { data: groups, isLoading, isError } = useGroupedDefaulters();
  const rows = useMemo(() => [...(groups ?? [])].sort((a, b) => b.totalBalance - a.totalBalance), [groups]);
  const max = rows[0]?.totalBalance ?? 0;

  return (
    <BentoCard tone="butter" className="h-full">
      <BentoTitle right={<span className="text-[15px] font-bold text-[#C92A2A]">{data ? inr(data.feeSummary.totalOutstanding) : ''}</span>}>
        Pending fees
      </BentoTitle>
      {isLoading ? (
        <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#1B2A4E]" /></div>
      ) : isError ? (
        <p className="py-8 text-center text-[14px] text-[#55607A]">Couldn&apos;t load pending fees.</p>
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-[14px] text-[#55607A]">Nothing pending in any class.</p>
      ) : (
        <ul className="flex-1 min-h-0 space-y-2.5 overflow-y-auto pr-1">
          {rows.slice(0, 10).map((g) => (
            <li key={`${g.class}-${g.section}`}>
              <button type="button" onClick={() => onNavigate('/accountant/pending-fees')} className="w-full text-left cursor-pointer group">
                <div className="flex items-baseline justify-between gap-2 text-[14px]">
                  <span className="font-semibold text-[#1B2A4E] group-hover:underline">
                    Class {g.class}-{g.section}
                    <span className="font-normal text-[#3B4660]"> · {g.students.length} student{g.students.length === 1 ? '' : 's'}</span>
                  </span>
                  <span className="font-bold text-[#1B2A4E]">{inr(g.totalBalance)}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-white/70 overflow-hidden">
                  <div className="h-full rounded-full bg-[#E8590C]" style={{ width: `${max > 0 ? Math.max(4, (g.totalBalance / max) * 100) : 0}%` }} />
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </BentoCard>
  );
}
