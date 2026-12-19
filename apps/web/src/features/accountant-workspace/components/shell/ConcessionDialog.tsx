import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Student } from '@schoolos/types';
import { useCreateDiscountRequest } from '@/features/fees/hooks/useFeeStructure';
import { StudentPicker } from '../StudentPicker';

const FIELD = 'w-full h-12 px-4 rounded-2xl bg-[#F6F4FC] text-[15px] text-[#1B2A4E] placeholder:text-[#6B6F7E] outline-none focus:ring-2 focus:ring-[#24479B]';

/** Asks the principal for a fee concession. Nothing changes until the principal approves it. */
export function ConcessionDialog({ onClose }: { onClose: () => void }) {
  const [student, setStudent] = useState<Student | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const { mutate, isPending } = useCreateDiscountRequest();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = Number(amount);
    if (!student) { toast.error('Choose a student'); return; }
    if (!(value > 0)) { toast.error('Enter an amount above ₹0'); return; }
    if (reason.trim().length < 3) { toast.error('Write the reason'); return; }
    mutate({ studentId: student._id, requestedAmount: value, reason: reason.trim() }, {
      onSuccess: () => { toast.success('Sent to the principal for approval'); onClose(); },
      onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not send the request'),
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-[#1B2A4E]/40 flex items-center justify-center p-6 font-['DM_Sans',sans-serif]"
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="concession-title"
        className="w-full max-w-[460px] rounded-[28px] bg-white p-7 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="concession-title" className="font-['Baloo_2','DM_Sans',sans-serif] text-[24px] leading-tight font-bold text-[#1B2A4E]">Ask for a concession</h2>
            <p className="mt-1 text-[14px] leading-snug text-[#55607A]">After the principal approves, this amount comes off every unpaid and future fee of the student.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 shrink-0 rounded-full bg-[#F3F1FC] flex items-center justify-center cursor-pointer">
            <X className="w-5 h-5 text-[#1B2A4E]" />
          </button>
        </div>
        {student ? (
          <div className="h-12 pl-4 pr-2 rounded-2xl bg-[#E9E4FB] flex items-center justify-between gap-3">
            <span className="truncate text-[15px] font-semibold text-[#1B2A4E]">{student.fullName}, {student.class} {student.section}</span>
            <button type="button" onClick={() => setStudent(null)} className="h-9 px-3 rounded-xl text-[14px] font-semibold text-[#24479B] cursor-pointer">Change</button>
          </div>
        ) : <StudentPicker onPick={setStudent} autoFocus />}
        <input type="number" inputMode="decimal" min="1" step="any" value={amount} onChange={(e) => setAmount(e.target.value)}
          aria-label="Amount off each fee in rupees" placeholder="Amount off each fee (₹)" className={FIELD} />
        <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} aria-label="Reason" placeholder="Reason, e.g. brother also studies here" className={FIELD} />
        <button type="submit" disabled={isPending}
          className="h-12 rounded-full bg-[#1B2A4E] hover:bg-[#24479B] text-white text-[15px] font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer">
          {isPending && <Loader2 className="w-4 h-4 animate-spin" />} Send to principal
        </button>
      </form>
    </div>,
    document.body,
  );
}
