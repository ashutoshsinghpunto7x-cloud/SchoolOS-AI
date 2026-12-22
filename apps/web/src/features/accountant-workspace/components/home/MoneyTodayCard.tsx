import { useState } from 'react';
import { Loader2, Printer } from 'lucide-react';
import { toast } from 'sonner';
import type { AccountantHomeData, AccountantMoneyRow } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { receiptsCenterApi } from '../../api/receipts-center.api';
import type { usePrintReceipts } from '../../hooks/useAccountantHome';
import { printPdf } from '../../lib/print-pdf';
import { Empty, HEADING, SCROLL, Segmented, clock, inr } from './ui';

type Tab = 'in' | 'out';

/** Everything received and paid out today, whichever screen it was entered on. */
export function MoneyTodayCard({ home, receipts }: { home: AccountantHomeData; receipts: ReturnType<typeof usePrintReceipts> }) {
  const { money } = home;
  const [tab, setTab] = useState<Tab>('in');
  const [busy, setBusy] = useState<string | null>(null);
  const rows = tab === 'in' ? money.cameIn : money.wentOut;

  const print = async (r: AccountantMoneyRow) => {
    if (r.paymentIds) { await receipts.print(r.id, r.paymentIds); return; }
    setBusy(r.id);
    try { await printPdf(await receiptsCenterApi.entryReceiptBlob(r.id)); }
    catch (err) { toast.error(err instanceof Error ? err.message : 'Could not print the receipt'); }
    finally { setBusy(null); }
  };

  const total = (label: string, amount: number) => (
    <div className="min-w-0">
      <div className="text-[11.5px] min-[1400px]:text-[13px] leading-[17px] text-[#55607A] truncate">{label}</div>
      <div className="text-[13px] min-[1400px]:text-[15px] leading-[21px] font-semibold text-[#1B2A4E] tabular-nums truncate" title={inr(amount)}>{inr(amount)}</div>
    </div>
  );

  return (
    <section className="h-full min-h-0 rounded-[20px] bg-[#DFF3E5] px-4 min-[1400px]:px-[22px] pt-[15px] pb-4 flex flex-col">
      <div className="flex items-center justify-between gap-2">
        <h2 className={cn(HEADING, 'text-[17px] min-[1400px]:text-[20px] leading-[43px] whitespace-nowrap')}>Money today</h2>
        <Segmented<Tab> label="Money today" track="#B5DDC3" ink="#1D4A31" value={tab} onChange={setTab}
          options={[{ value: 'in', label: 'Came in' }, { value: 'out', label: 'Went out' }]} />
      </div>
      <div className="mt-2.5 px-2 min-[1400px]:px-3.5 py-2 rounded-[13px] bg-white grid grid-cols-[1.35fr_1fr_1fr_1fr] gap-1.5 min-[1400px]:gap-2.5 items-end shrink-0">
        <div className="min-w-0" title="Cash received today minus cash paid out today">
          <div className="text-[11.5px] min-[1400px]:text-[13px] leading-[17px] text-[#55607A] truncate">Cash box now</div>
          <div className={cn(HEADING, 'text-[17px] min-[1400px]:text-[21px] leading-[25px] truncate')}>{inr(money.cashBox)}</div>
        </div>
        {total('Online', money.online)}
        {total('At counter', money.counter)}
        {total('Paid out', money.paidOut)}
      </div>
      {rows.length === 0 ? (
        <Empty>{tab === 'in' ? 'No money received yet today.' : 'No money paid out yet today.'}</Empty>
      ) : (
        <ul className={cn(SCROLL, 'mt-2 flex-1 min-h-0 divide-y divide-[#C5E5D0]')}>
          {rows.map((r) => {
            // Expenses, vendor payments and salaries have no receipt of their own to print.
            const printable = !!r.paymentIds || r.kind === 'other' || r.kind === 'voucher';
            const printing = busy === r.id || receipts.printing === r.id;
            return (
              <li key={r.id} className="h-[52px] flex items-center gap-3">
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-[15.5px] leading-[19px] font-semibold text-[#1B2A4E]">{r.title}</span>
                  <span className="block truncate text-[13.5px] leading-[17px] text-[#3C5547]">{r.detail}, {clock(r.at)}</span>
                </span>
                <span className="text-[14.5px] whitespace-nowrap text-[#3C5547]">{r.modeLabel.replace(' Transfer', '')}</span>
                <span className="min-w-[62px] text-right text-[16px] font-semibold text-[#1B2A4E] tabular-nums">{inr(r.amount)}</span>
                {printable ? (
                  <button type="button" onClick={() => void print(r)} disabled={printing} aria-label={`Print receipt for ${r.title}`} title="Print"
                    className="w-10 h-[38px] -mr-2 shrink-0 rounded-[11px] hover:bg-white flex items-center justify-center text-[#13713F] cursor-pointer disabled:cursor-wait">
                    {printing ? <Loader2 className="w-[18px] h-[18px] animate-spin" /> : <Printer className="w-[18px] h-[18px]" />}
                  </button>
                ) : <span className="w-10 -mr-2 shrink-0" />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
