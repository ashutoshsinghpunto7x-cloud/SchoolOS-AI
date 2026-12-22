import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Printer } from 'lucide-react';
import type { AccountantHomeData } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useUpcomingEvents } from '@/features/events/hooks/useEvents';
import type { usePrintReceipts } from '../../hooks/useAccountantHome';
import { Empty, SCROLL, Segmented, whenPaid } from './ui';

type Tab = 'receipts' | 'calendar';
type Receipts = ReturnType<typeof usePrintReceipts>;
/** The server prints at most 200 payments in one PDF. */
const PRINT_LIMIT = 200;
const BLUE = 'mt-2.5 h-10 shrink-0 rounded-[12px] bg-[#1B294E] hover:bg-[#24479B] text-white text-[14.5px] font-semibold flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60';

/** Parents who paid online still need a paper receipt; printing one takes it off this list. */
export function ReceiptsCard({ home, receipts }: { home: AccountantHomeData; receipts: Receipts }) {
  const [tab, setTab] = useState<Tab>('receipts');
  return (
    <section className="h-full min-h-0 rounded-[20px] bg-[#D9EEF8] px-[18px] pt-[15px] pb-[14px] flex flex-col">
      <Segmented<Tab> label="Receipts or calendar" track="#A9D8EB" ink="#12435A" stretch value={tab} onChange={setTab}
        options={[{ value: 'receipts', label: 'Receipts to give' }, { value: 'calendar', label: 'Calendar' }]} />
      {tab === 'receipts' ? <ToGive home={home} receipts={receipts} /> : <Coming today={home.today} />}
    </section>
  );
}

function ToGive({ home, receipts }: { home: AccountantHomeData; receipts: Receipts }) {
  const rows = home.receiptsToGive;
  const { print, printing } = receipts;
  if (rows.length === 0) return <Empty>No receipts left to give. Online payments from the last 7 days show here.</Empty>;
  return (
    <>
      <p className="mt-1.5 text-[13.5px] leading-[18px] text-[#16384A]">{rows.length} paid online and {rows.length === 1 ? 'needs' : 'need'} a printed copy</p>
      <ul className={cn(SCROLL, 'mt-2 flex-1 min-h-0 divide-y divide-[#BCDFEE]')}>
        {rows.map((r) => {
          const key = r.paymentIds[0];
          return (
            <li key={key} className="h-[48px] flex items-center gap-2">
              <span className="flex-1 min-w-0">
                <span className="block truncate text-[15.5px] leading-[19px] font-semibold text-[#1B2A4E]">{r.studentName}</span>
                <span className="block truncate text-[13.5px] leading-[17px] text-[#16384A]">Class {r.classLabel}, {whenPaid(r.at, home.today)}</span>
              </span>
              <button type="button" onClick={() => void print(key, r.paymentIds, { toGive: true })} disabled={!!printing}
                aria-label={`Print receipt for ${r.studentName}`}
                className="w-[74px] h-[38px] shrink-0 rounded-[11px] bg-white hover:bg-[#F1FAFE] text-[#1B2A4E] text-[14px] font-semibold flex items-center justify-center cursor-pointer disabled:cursor-wait">
                {printing === key ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Print'}
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" disabled={!!printing} className={BLUE}
        onClick={() => void print('all', rows.flatMap((r) => r.paymentIds).slice(0, PRINT_LIMIT), { toGive: true })}>
        {printing === 'all' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />} Print all {rows.length}
      </button>
    </>
  );
}

function Coming({ today }: { today: string }) {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useUpcomingEvents({ limit: 12, days: 60 });
  // Event days are stored as midnight UTC, so read them back the same way.
  const day = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' });
  return (
    <>
      {isLoading ? <Empty><Loader2 className="w-6 h-6 animate-spin" /></Empty>
        : isError ? <Empty>Could not load the calendar.</Empty>
        : !data?.length ? <Empty>Nothing on the school calendar for the next 60 days.</Empty>
        : (
          <ul className={cn(SCROLL, 'mt-2.5 flex-1 min-h-0 divide-y divide-[#BCDFEE]')}>
            {data.map((e) => {
              const start = e.startDate.slice(0, 10);
              const end = e.endDate.slice(0, 10);
              return (
                <li key={e._id}>
                  <button type="button" onClick={() => navigate(`/calendar/${e._id}`)} className="w-full py-2 flex items-center gap-3 text-left cursor-pointer group">
                    <span className="w-11 h-11 shrink-0 rounded-[13px] bg-white flex flex-col items-center justify-center text-[#1B2A4E]">
                      <b className="text-[16px] leading-[17px]">{day(e.startDate, { day: 'numeric' })}</b>
                      <span className="text-[12px] leading-[13px]">{day(e.startDate, { month: 'short' })}</span>
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-medium text-[#1B2A4E] group-hover:underline">{e.title}</span>
                      <span className="block truncate text-[13.5px] text-[#16384A]">
                        {start <= today && today <= end ? 'Today' : day(e.startDate, { weekday: 'long' })}
                        {end > start && `, till ${day(e.endDate, { day: 'numeric', month: 'short' })}`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      <button type="button" onClick={() => navigate('/calendar')} className={BLUE}>Open calendar</button>
    </>
  );
}
