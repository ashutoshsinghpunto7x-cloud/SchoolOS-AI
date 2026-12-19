import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Loader2, Printer, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import type { AccountantHomeData, FeeHead, FeeInvoiceResult, FeeRecord } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useStudentFees } from '@/features/fees/hooks/useFees';
import { saveBlob } from '../../api/receipts-center.api';
import { useCreateFeeInvoice } from '../../hooks/useAccountantHome';
import { base64Pdf, printPdf } from '../../lib/print-pdf';
import { StudentPicker } from '../StudentPicker';
import { PayVendorPanel } from './PayVendorPanel';
import { Empty, HEADING, SCROLL, Segmented, Tick, TornEdge, inr } from './ui';

export interface InvoiceStudent { studentId: string; name: string; classLabel: string }

type Tab = 'fee' | 'vendor';

/** Right-hand card: bill a student, or record money paid to a vendor. */
export function InvoiceCard({ home, picked, onPick }: {
  home: AccountantHomeData; picked: InvoiceStudent | null; onPick: (s: InvoiceStudent) => void;
}) {
  const [tab, setTab] = useState<Tab>('fee');
  // Clicking a name in the defaulters list should show that bill even from the vendor tab.
  useEffect(() => { if (picked) setTab('fee'); }, [picked]);

  // Until someone is chosen, start with the family that owes the most months.
  const top = home.defaulters.rows[0];
  const student = picked ?? (top ? { studentId: top.studentId, name: top.studentName, classLabel: top.classLabel } : null);

  return (
    <section className="h-full min-h-0 rounded-[32px] bg-[#FFE8A8] px-[22px] pt-4 pb-[17px] flex flex-col gap-2.5">
      <Segmented<Tab> label="Invoice or vendor payment" track="#F0CB61" stretch value={tab} onChange={setTab}
        options={[{ value: 'fee', label: 'Fee invoice' }, { value: 'vendor', label: 'Pay a vendor' }]} />
      {tab === 'fee' ? (
        <>
          <StudentPicker onPick={(s) => onPick({ studentId: s._id, name: s.fullName, classLabel: `${s.class} ${s.section}`.trim() })} />
          {student
            ? <FeeBill key={student.studentId} student={student} monthEnd={home.monthEnd} />
            : <Empty>Search a student to make their fee bill.</Empty>}
        </>
      ) : <PayVendorPanel today={home.today} />}
    </section>
  );
}

const HEAD_NOUN: Record<FeeHead, string> = {
  tuition: 'fee', transport: 'bus fee', examination: 'exam fee', admission: 'admission fee', hostel: 'hostel fee', miscellaneous: 'other fee',
};
const dueDay = (r: FeeRecord) => new Date(r.dueDate).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

function feeLabel(r: FeeRecord): string {
  if (r.feeHead === 'miscellaneous') return r.customHead || r.description || 'Other fee';
  const month = r.month || new Date(r.dueDate).toLocaleDateString('en-IN', { month: 'long', timeZone: 'Asia/Kolkata' });
  return `${month} ${HEAD_NOUN[r.feeHead]}`;
}

function FeeBill({ student, monthEnd }: { student: InvoiceStudent; monthEnd: string }) {
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } = useStudentFees(student.studentId);
  const { mutate: create, isPending } = useCreateFeeInvoice();
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [lateFee, setLateFee] = useState(false);
  const [lateAmount, setLateAmount] = useState('100');
  const [made, setMade] = useState<FeeInvoiceResult | null>(null);

  const dues = useMemo(() => (data ?? [])
    .filter((r) => r.balance > 0 && r.status !== 'paid' && r.status !== 'waived' && dueDay(r) <= monthEnd)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate)), [data, monthEnd]);
  const chosen = dues.filter((r) => !skipped.has(r._id));
  const late = lateFee ? Math.max(0, Number(lateAmount) || 0) : 0;
  const total = chosen.reduce((s, r) => s + r.balance, 0) + late;
  const nothingDue = !isLoading && !isError && dues.length === 0;

  const toggle = (id: string, on: boolean) => {
    setMade(null);
    setSkipped((cur) => { const next = new Set(cur); if (on) next.delete(id); else next.add(id); return next; });
  };
  const collect = () => navigate(`/accountant/collect-fee?studentId=${encodeURIComponent(student.studentId)}`);

  const submit = () => create(
    { studentId: student.studentId, feeRecordIds: chosen.map((r) => r._id), lateFee: late || undefined },
    { onSuccess: setMade, onError: (err: Error) => { toast.error(err.message); void refetch(); } },
  );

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
              {dues.map((r) => {
                const on = !skipped.has(r._id);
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
                  <Tick checked={lateFee} onChange={(v) => { setMade(null); setLateFee(v); }} label="Late fee" color="#1B294E" />
                  <span className={cn('text-[15px]', lateFee ? 'text-[#1B2A4E]' : 'text-[#6B6F7E]')}>Late fee</span>
                </label>
                {lateFee ? (
                  <span className="flex items-center gap-1 text-[15px] font-semibold text-[#1B2A4E]">₹
                    <input type="number" inputMode="numeric" min="0" value={lateAmount} aria-label="Late fee amount"
                      onChange={(e) => { setMade(null); setLateAmount(e.target.value); }}
                      className="w-[68px] h-7 px-2 rounded-lg bg-[#FFF4D2] text-right font-semibold outline-none focus:ring-2 focus:ring-[#C49B2B]" />
                  </span>
                ) : <span className="text-[15px] text-[#6B6F7E]">{inr(Number(lateAmount) || 0)}</span>}
              </div>
            </div>
          )}
          <div className="pt-1 flex items-center justify-between border-t-2 border-dashed border-[#D9B04A]">
            <span className="text-[16px] font-semibold text-[#1B2A4E]">Total</span>
            <span className={cn(HEADING, 'text-[26px] leading-[32px]')}>{inr(total)}</span>
          </div>
        </div>
        <TornEdge />
      </div>

      {made ? (
        <div className="shrink-0 flex items-center gap-2">
          <span className="flex-1 min-w-0 text-[13.5px] leading-tight font-semibold text-[#1B2A4E]">{made.invoiceNumber}<br />is ready</span>
          <BillButton primary label="Print" onClick={() => void printPdf(base64Pdf(made.pdfBase64), `${made.invoiceNumber}.pdf`)}><Printer className="w-4 h-4" /></BillButton>
          <BillButton label="Save" onClick={() => saveBlob(base64Pdf(made.pdfBase64), `${made.invoiceNumber}.pdf`)}><Download className="w-4 h-4" /></BillButton>
          <BillButton label="Collect" onClick={collect}><Wallet className="w-4 h-4" /></BillButton>
        </div>
      ) : (
        <button type="button" onClick={nothingDue ? collect : submit} disabled={isPending || isLoading || isError || (!nothingDue && chosen.length === 0)}
          className="h-[46px] shrink-0 rounded-full bg-[#1B294E] hover:bg-[#24479B] text-white text-[15px] font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
          {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
          {nothingDue ? 'Collect fee in advance' : 'Create invoice'}
        </button>
      )}
    </>
  );
}

const BillButton = ({ label, primary, onClick, children }: { label: string; primary?: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick}
    className={cn('h-[46px] px-3.5 rounded-full text-[14.5px] font-semibold inline-flex items-center gap-2 cursor-pointer',
      primary ? 'bg-[#1B294E] hover:bg-[#24479B] text-white' : 'bg-white hover:bg-[#FFF6DC] text-[#1B2A4E]')}>
    {children}{label}
  </button>
);
