import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type { PaymentMode } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useRecordVendorPayment, useVendorBills, useVendorList } from '@/features/vendors/hooks/useVendors';
import { useRefreshHome } from '../../hooks/useAccountantHome';
import { Empty, SCROLL, TornEdge, inr } from './ui';

const MODES: { value: PaymentMode; label: string }[] = [
  { value: 'cash', label: 'Cash' }, { value: 'online', label: 'Online' }, { value: 'cheque', label: 'Cheque' },
];
const FIELD = 'w-full min-w-0 h-10 px-3 rounded-xl bg-[#FFF4D2] text-[15px] text-[#1B2A4E] placeholder:text-[#6B6F7E] outline-none focus:ring-2 focus:ring-[#C49B2B]';
const NAVY = 'h-[46px] shrink-0 rounded-full bg-[#1B294E] hover:bg-[#24479B] text-white text-[15px] font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50';

/** Records money already handed to a vendor, against one of their open bills or as an advance. */
export function PayVendorPanel({ today }: { today: string }) {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useVendorList({ status: 'active', limit: 100 });
  const [vendorId, setVendorId] = useState('');
  const vendors = [...(data?.data ?? [])].sort((a, b) => a.name.localeCompare(b.name));

  if (!isLoading && vendors.length === 0) {
    return (
      <>
        <Empty>{isError ? 'Could not load the vendors.' : 'No vendors added yet.'}</Empty>
        <button type="button" onClick={() => navigate('/accountant/vendors')} className={NAVY}>Open vendors</button>
      </>
    );
  }
  return (
    <>
      <select value={vendorId} onChange={(e) => setVendorId(e.target.value)} aria-label="Vendor" disabled={isLoading}
        className="h-[46px] shrink-0 px-4 rounded-full bg-white border-2 border-[#C49B2B] text-[15px] text-[#1B2A4E] cursor-pointer outline-none focus:border-[#1B2A4E]">
        <option value="">{isLoading ? 'Loading vendors' : 'Choose a vendor'}</option>
        {vendors.map((v) => <option key={v._id} value={v._id}>{v.name}</option>)}
      </select>
      {vendorId
        ? <VendorPayment key={vendorId} vendorId={vendorId} today={today} />
        : <Empty>Choose a vendor to see their unpaid bills.</Empty>}
    </>
  );
}

function VendorPayment({ vendorId, today }: { vendorId: string; today: string }) {
  const { data, isLoading } = useVendorBills(vendorId);
  const { mutate: pay, isPending } = useRecordVendorPayment(vendorId);
  const refreshHome = useRefreshHome();
  // null = not chosen yet (the oldest bill is used), '' = not for a bill.
  const [billId, setBillId] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [mode, setMode] = useState<PaymentMode>('cash');
  const [reference, setReference] = useState('');
  const [key, setKey] = useState(() => crypto.randomUUID());

  const open = (data?.data ?? [])
    .filter((b) => b.balance > 0)
    .sort((a, b) => (a.dueDate ?? a.billDate).localeCompare(b.dueDate ?? b.billDate));
  const bill = open.find((b) => b._id === (billId ?? open[0]?._id));
  const amount = typed ?? (bill ? String(bill.balance) : '');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = Number(amount);
    if (!(value > 0)) { toast.error('Enter an amount above ₹0'); return; }
    if (bill && value > bill.balance) { toast.error(`Only ${inr(bill.balance)} is left on this bill`); return; }
    pay({
      billId: bill?._id,
      amount: value,
      paymentDate: today,
      paymentMode: mode,
      referenceNumber: mode === 'cash' ? undefined : reference.trim() || undefined,
      idempotencyKey: key,
    }, {
      onSuccess: () => {
        toast.success(`${inr(value)} payment saved`);
        setTyped(null); setBillId(null); setReference(''); setKey(crypto.randomUUID());
        void refreshHome();
      },
      onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not save the payment'),
    });
  };

  return (
    <form onSubmit={submit} className="flex-1 min-h-0 flex flex-col gap-2.5">
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 rounded-t-[18px] bg-white px-4 pt-2 pb-1 flex flex-col gap-2">
          <div className={cn(SCROLL, 'flex-1 min-h-0')}>
            {isLoading ? (
              <div className="h-full flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-[#1B2A4E]" /></div>
            ) : (
              <>
                {open.map((b) => (
                  <BillRow key={b._id} on={bill?._id === b._id} label={b.billNumber ? `${b.billNumber}, ${b.description}` : b.description}
                    amount={inr(b.balance)} onPick={() => { setBillId(b._id); setTyped(null); }} />
                ))}
                <BillRow on={!bill} label={open.length ? 'Not for a bill' : 'No unpaid bill. Save as advance.'}
                  onPick={() => { setBillId(''); setTyped(null); }} />
              </>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 shrink-0">
            <input type="number" inputMode="decimal" min="1" step="any" value={amount} onChange={(e) => setTyped(e.target.value)}
              aria-label="Amount in rupees" placeholder="Amount ₹" className={cn(FIELD, 'font-semibold')} />
            <input value={reference} onChange={(e) => setReference(e.target.value)} disabled={mode === 'cash'} aria-label="Cheque or reference number"
              placeholder={mode === 'cheque' ? 'Cheque no.' : 'Reference no.'} className={cn(FIELD, 'disabled:opacity-50')} />
          </div>
          <div className="flex gap-1.5 shrink-0" role="radiogroup" aria-label="Paid by">
            {MODES.map((m) => (
              <button key={m.value} type="button" role="radio" aria-checked={mode === m.value} onClick={() => setMode(m.value)}
                className={cn('flex-1 h-9 rounded-xl text-[14px] font-semibold cursor-pointer text-[#1B2A4E]',
                  mode === m.value ? 'bg-[#F0CB61]' : 'bg-[#FFF4D2] hover:bg-[#FFECB8]')}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <TornEdge />
      </div>
      <button type="submit" disabled={isPending || isLoading} className={NAVY}>
        {isPending && <Loader2 className="w-4 h-4 animate-spin" />} Save payment
      </button>
    </form>
  );
}

const BillRow = ({ on, label, amount, onPick }: { on: boolean; label: string; amount?: string; onPick: () => void }) => (
  <label className="h-[34px] flex items-center gap-2.5 cursor-pointer">
    <input type="radio" name="vendor-bill" checked={on} onChange={onPick} style={{ accentColor: '#1B294E' }} className="w-[18px] h-[18px] shrink-0 cursor-pointer" />
    <span className="flex-1 min-w-0 truncate text-[15px] text-[#1B2A4E]" title={label}>{label}</span>
    {amount && <span className="text-[15px] font-semibold text-[#1B2A4E]">{amount}</span>}
  </label>
);
