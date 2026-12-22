import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, FileText, Loader2, Printer, X } from 'lucide-react';
import { toast } from 'sonner';
import type { AccountantHomeData, FeeHead, FeeRecord, PaymentMode } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { localDateString } from '@/lib/date';
import { useRecordPayment, useStudentFees, useUpdateAnyFeeRecord } from '@/features/fees/hooks/useFees';
import { accountantHomeApi } from '../../api/accountant-home.api';
import { useCreateFeeInvoice } from '../../hooks/useAccountantHome';
import { base64Pdf, printPdf } from '../../lib/print-pdf';
import { StudentPicker } from '../StudentPicker';
import { PayVendorPanel } from './PayVendorPanel';
import { Empty, HEADING, SCROLL, Segmented, Tick, TornEdge, inr } from './ui';

export interface InvoiceStudent { studentId: string; name: string; classLabel: string }

type Tab = 'fee' | 'vendor';

/** Fee card: tick what the parent is paying, then save and print the receipt in one click. Or record money paid to a vendor. */
export function InvoiceCard({ home, picked, onPick, onClear, onAdd, onRemove, active }: {
  home: AccountantHomeData; picked: InvoiceStudent | null; onPick: (s: InvoiceStudent) => void;
  onClear: () => void; onAdd: () => void; onRemove?: () => void; active?: boolean;
}) {
  const [tab, setTab] = useState<Tab>('fee');
  // Clicking a name in the defaulters list should show that bill even from the vendor tab.
  useEffect(() => { if (picked) setTab('fee'); }, [picked]);

  return (
    <section className={cn('h-full min-h-0 rounded-[20px] bg-[#FFE8A8] px-[22px] pt-5 pb-5 flex flex-col gap-2.5',
      // The search box, vendor form and buttons in here are also used elsewhere with round ends.
      '[&_.rounded-full]:!rounded-[13px]',
      active && 'ring-[3px] ring-[#C49B2B]')}>
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <Segmented<Tab> label="Fee or vendor payment" track="#F0CB61" stretch value={tab} onChange={setTab}
            options={[{ value: 'fee', label: 'Collect fee' }, { value: 'vendor', label: 'Pay a vendor' }]} />
        </div>
        <CardIcon label="Open another fee card for the next family" onClick={onAdd}><Copy className="w-[18px] h-[18px]" /></CardIcon>
        {onRemove && <CardIcon label="Close this card" onClick={onRemove}><X className="w-[18px] h-[18px]" /></CardIcon>}
      </div>
      {tab === 'fee' ? (
        <>
          <StudentPicker onPick={(s) => onPick({ studentId: s._id, name: s.fullName, classLabel: `${s.class} ${s.section}`.trim() })} />
          {picked
            ? <FeeBill key={picked.studentId} student={picked} monthEnd={home.monthEnd} onNext={onClear} />
            : <Empty>Search a student to collect their fee.</Empty>}
        </>
      ) : <PayVendorPanel today={home.today} />}
    </section>
  );
}

const CardIcon = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} title={label} aria-label={label}
    className="w-[43px] h-[43px] shrink-0 rounded-[15px] bg-[#F0CB61] hover:bg-white text-[#1B2A4E] flex items-center justify-center cursor-pointer">
    {children}
  </button>
);

export const MODES: { value: PaymentMode; label: string }[] = [
  { value: 'cash', label: 'Cash' }, { value: 'upi', label: 'UPI' }, { value: 'sse_upi', label: 'SSE UPI' },
  { value: 'online', label: 'Online' }, { value: 'sse_online', label: 'SSE Online' }, { value: 'challan', label: 'Challan' },
  { value: 'cheque', label: 'Cheque' }, { value: 'demand_draft', label: 'DD' }, { value: 'card', label: 'Card' },
];
const MODE_NEEDS_REF = new Set<PaymentMode>(['cheque', 'demand_draft', 'card', 'challan']);

const HEAD_NOUN: Record<FeeHead, string> = {
  tuition: 'fee', transport: 'bus fee', examination: 'exam fee', admission: 'admission fee', hostel: 'hostel fee', miscellaneous: 'other fee',
};
const dueDay = (r: FeeRecord) => new Date(r.dueDate).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export function feeLabel(r: FeeRecord): string {
  if (r.feeHead === 'miscellaneous') return r.customHead || r.description || 'Other fee';
  const month = r.month || new Date(r.dueDate).toLocaleDateString('en-IN', { month: 'long', timeZone: 'Asia/Kolkata' });
  return `${month} ${HEAD_NOUN[r.feeHead]}`;
}

/** Everything a fee bill does: its dues, ticks, payment mode, save & print, and the bill-only print. Shared by the winter home. */
export function useFeeBill(student: InvoiceStudent, monthEnd: string) {
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } = useStudentFees(student.studentId);
  const { mutate: makeBill, isPending: billing } = useCreateFeeInvoice();
  const { mutateAsync: recordPayment } = useRecordPayment();
  const { mutateAsync: updateFeeRecord } = useUpdateAnyFeeRecord();
  // Nothing is ticked to start with: the accountant ticks only what the parent is paying today.
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [lateFee, setLateFee] = useState(false);
  const [lateAmount, setLateAmount] = useState('100');
  const [mode, setMode] = useState<PaymentMode>('cash');
  const [refNumber, setRefNumber] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ receipt: string; total: number; paymentIds: string[] } | null>(null);
  const [reprinting, setReprinting] = useState(false);
  // One key per fee line for this card, so a double click never records a payment twice.
  const keys = useRef(new Map<string, string>());

  const dues = useMemo(() => (data ?? [])
    .filter((r) => r.balance > 0 && r.status !== 'paid' && r.status !== 'waived' && dueDay(r) <= monthEnd)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate)), [data, monthEnd]);
  const chosen = dues.filter((r) => ticked.has(r._id));
  const late = lateFee ? Math.max(0, Number(lateAmount) || 0) : 0;
  const total = chosen.reduce((s, r) => s + r.balance, 0) + (chosen.length ? late : 0);
  const nothingDue = !isLoading && !isError && dues.length === 0;
  const allTicked = dues.length > 0 && chosen.length === dues.length;
  const needsRef = MODE_NEEDS_REF.has(mode);

  const toggle = (id: string, on: boolean) => {
    setTicked((cur) => { const next = new Set(cur); if (on) next.add(id); else next.delete(id); return next; });
  };
  const collectAdvance = () => navigate(`/accountant/collect-fee?studentId=${encodeURIComponent(student.studentId)}`);

  const printReceipt = async (paymentIds: string[]) => {
    await printPdf(await accountantHomeApi.receiptsPdf(paymentIds), `Receipt-${student.name}.pdf`);
    // Printed at the counter, so it need not wait in "Receipts to give".
    accountantHomeApi.markReceiptsGiven(paymentIds, true).catch(() => {});
  };

  const save = async () => {
    if (!chosen.length) return;
    if (needsRef && !refNumber.trim()) { toast.error('Enter the cheque / DD / card / challan number first.'); return; }
    setSaving(true);
    const paymentIds: string[] = [];
    const receipts: string[] = [];
    try {
      const today = localDateString();
      for (const [i, original] of chosen.entries()) {
        let record: FeeRecord = original;
        // The late fee is added to the first fee as a fine, so it is on the receipt and in the books.
        if (i === 0 && late > 0) {
          record = await updateFeeRecord({ id: record._id, payload: { fineAmount: (record.fineAmount || 0) + late } });
        }
        if (!keys.current.has(record._id)) keys.current.set(record._id, crypto.randomUUID());
        const { payment } = await recordPayment({
          feeRecordId: record._id,
          amount: Math.round(record.balance * 100) / 100,
          paymentDate: today,
          paymentMode: mode,
          referenceNumber: refNumber.trim() || undefined,
          idempotencyKey: keys.current.get(record._id),
        });
        paymentIds.push(payment._id);
        if (payment.receiptNumber && !receipts.includes(payment.receiptNumber)) receipts.push(payment.receiptNumber);
      }
      setSaved({ receipt: receipts.join(' / '), total, paymentIds });
      toast.success(`${inr(total)} saved for ${student.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the payment');
      if (paymentIds.length) setSaved({ receipt: receipts.join(' / '), total, paymentIds }); // Some lines did save: still give their receipt.
      void refetch();
    } finally {
      setSaving(false);
    }
    if (paymentIds.length) {
      try { await printReceipt(paymentIds); } catch (err) { toast.error(err instanceof Error ? err.message : 'Saved, but the receipt would not print. Use Print again.'); }
    }
  };

  const reprint = async () => {
    if (!saved) return;
    setReprinting(true);
    try { await printReceipt(saved.paymentIds); } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not print'); }
    finally { setReprinting(false); }
  };

  const bill = () => makeBill(
    { studentId: student.studentId, feeRecordIds: chosen.map((r) => r._id), lateFee: late || undefined },
    {
      onSuccess: (made) => void printPdf(base64Pdf(made.pdfBase64), `${made.invoiceNumber}.pdf`),
      onError: (err: Error) => { toast.error(err.message); void refetch(); },
    },
  );

  return {
    data, isLoading, isError, dues, chosen, ticked, toggle, setTicked, allTicked, nothingDue, total,
    lateFee, setLateFee, lateAmount, setLateAmount, mode, setMode, needsRef, refNumber, setRefNumber,
    saving, saved, reprinting, billing, save, reprint, bill, collectAdvance,
  };
}

function FeeBill({ student, monthEnd, onNext }: { student: InvoiceStudent; monthEnd: string; onNext: () => void }) {
  const {
    isLoading, isError, dues, chosen, ticked, toggle, setTicked, allTicked, nothingDue, total,
    lateFee, setLateFee, lateAmount, setLateAmount, mode, setMode, needsRef, refNumber, setRefNumber,
    saving, saved, reprinting, billing, save, reprint, bill, collectAdvance,
  } = useFeeBill(student, monthEnd);

  if (saved) {
    return (
      <>
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 rounded-t-[18px] bg-white px-4 py-4 flex flex-col items-center justify-center text-center gap-1">
            <span className="text-[15px] font-semibold text-[#13713F]">Saved and sent to the printer</span>
            <span className={cn(HEADING, 'text-[30px] leading-[36px]')}>{inr(saved.total)}</span>
            <span className="text-[15px] text-[#1B2A4E]">{student.name}, {student.classLabel}</span>
            {saved.receipt && <span className="text-[14px] text-[#3B4660]">Receipt {saved.receipt}</span>}
          </div>
          <TornEdge />
        </div>
        <div className="shrink-0 flex items-center gap-2">
          <button type="button" onClick={() => void reprint()} disabled={reprinting}
            className="h-[46px] px-4 rounded-full bg-white hover:bg-[#FFF6DC] text-[#1B2A4E] text-[14.5px] font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50">
            {reprinting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}Print again
          </button>
          <button type="button" onClick={onNext}
            className="flex-1 h-[46px] rounded-full bg-[#1B294E] hover:bg-[#24479B] text-white text-[15px] font-semibold cursor-pointer">
            Next student
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 rounded-t-[18px] bg-white px-4 pt-2.5 flex flex-col">
          <div className="pb-1.5 flex items-center justify-between gap-3 border-b border-[#EED9A0]">
            <span className="truncate text-[16px] font-bold text-[#1B2A4E]">{student.name}, {student.classLabel}</span>
            <span className="shrink-0 text-[14.5px] font-semibold text-[#B3261E]">
              {dues.length > 0 && `${inr(dues.reduce((s, r) => s + r.balance, 0))} pending`}
            </span>
          </div>
          {isLoading ? (
            <div className="flex-1 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#1B2A4E]" /></div>
          ) : isError ? (
            <Empty>Could not load this student&apos;s fees.</Empty>
          ) : nothingDue ? (
            <Empty>Nothing is due till the end of this month.</Empty>
          ) : (
            <div className={cn(SCROLL, 'flex-1 min-h-0')}>
              {dues.length > 1 && (
                <label className="h-8 flex items-center gap-2.5 cursor-pointer">
                  <Tick checked={allTicked} onChange={(v) => setTicked(v ? new Set(dues.map((r) => r._id)) : new Set())} label="Tick all" color="#1B294E" />
                  <span className="flex-1 text-[13.5px] font-semibold text-[#6B6F7E]">Tick all</span>
                </label>
              )}
              {dues.map((r) => {
                const on = ticked.has(r._id);
                return (
                  <label key={r._id} className="h-9 flex items-center gap-2.5 cursor-pointer">
                    <Tick checked={on} onChange={(v) => toggle(r._id, v)} label={feeLabel(r)} color="#1B294E" />
                    <span className={cn('flex-1 truncate text-[15px]', on ? 'text-[#1B2A4E]' : 'text-[#6B6F7E]')}>{feeLabel(r)}</span>
                    <span className={cn('text-[15px]', on ? 'font-semibold text-[#1B2A4E]' : 'text-[#6B6F7E]')}>{inr(r.balance)}</span>
                  </label>
                );
              })}
              <div className="h-9 flex items-center gap-2.5">
                <label className="flex-1 flex items-center gap-2.5 cursor-pointer">
                  <Tick checked={lateFee} onChange={setLateFee} label="Late fee" color="#1B294E" />
                  <span className={cn('text-[15px]', lateFee ? 'text-[#1B2A4E]' : 'text-[#6B6F7E]')}>Late fee</span>
                </label>
                {lateFee ? (
                  <span className="flex items-center gap-1 text-[15px] font-semibold text-[#1B2A4E]">₹
                    <input type="number" inputMode="numeric" min="0" value={lateAmount} aria-label="Late fee amount"
                      onChange={(e) => setLateAmount(e.target.value)}
                      className="w-[68px] h-7 px-2 rounded-lg bg-[#FFF4D2] text-right font-semibold outline-none focus:ring-2 focus:ring-[#C49B2B]" />
                  </span>
                ) : <span className="text-[15px] text-[#6B6F7E]">{inr(Number(lateAmount) || 0)}</span>}
              </div>
            </div>
          )}
          <div className="pt-1 flex items-center justify-between gap-3 border-t-2 border-dashed border-[#D9B04A]">
            <span className="text-[16px] font-semibold text-[#1B2A4E]">Total</span>
            <div className="flex items-center gap-2 min-w-0">
              {needsRef && (
                <input value={refNumber} onChange={(e) => setRefNumber(e.target.value)} placeholder="Cheque / txn no." aria-label="Cheque, DD, card or challan number"
                  className="w-[128px] h-8 px-2.5 rounded-lg bg-[#FFF4D2] text-[14px] text-[#1B2A4E] outline-none focus:ring-2 focus:ring-[#C49B2B]" />
              )}
              <span className={cn(HEADING, 'text-[26px] leading-[32px]')}>{inr(total)}</span>
            </div>
          </div>
        </div>
        <TornEdge />
      </div>

      {nothingDue ? (
        <button type="button" onClick={collectAdvance}
          className="h-[46px] shrink-0 rounded-full bg-[#1B294E] hover:bg-[#24479B] text-white text-[15px] font-semibold flex items-center justify-center gap-2 cursor-pointer">
          Collect fee in advance
        </button>
      ) : (
        <div className="shrink-0 flex items-center gap-2">
          <select value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)} aria-label="How the parent paid"
            className="h-[46px] pl-3.5 pr-2 rounded-full bg-white text-[14.5px] font-semibold text-[#1B2A4E] cursor-pointer outline-none focus:ring-2 focus:ring-[#C49B2B]">
            {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
          <button type="button" onClick={bill} disabled={billing || saving || chosen.length === 0}
            title="Print a bill only. Nothing is marked as paid." aria-label="Print a bill only"
            className="w-[46px] h-[46px] shrink-0 rounded-full bg-white hover:bg-[#FFF6DC] text-[#1B2A4E] flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
            {billing ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-[18px] h-[18px]" />}
          </button>
          <button type="button" onClick={() => void save()} disabled={saving || isLoading || isError || chosen.length === 0}
            className="flex-1 min-w-0 h-[46px] rounded-full bg-[#1B294E] hover:bg-[#24479B] text-white text-[15px] font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : chosen.length > 0 && <Printer className="w-4 h-4 shrink-0" />}
            <span className="truncate">{chosen.length ? 'Save & print' : 'Tick months'}</span>
          </button>
        </div>
      )}
    </>
  );
}
