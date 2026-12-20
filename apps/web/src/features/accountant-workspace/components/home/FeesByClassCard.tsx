import { useState } from 'react';
import { PanelTopClose } from 'lucide-react';
import type { AccountantHomeData } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useSendFeeReminders } from '../../hooks/useAccountantHome';
import { ConfirmButton } from './ConfirmButton';
import { Empty, HEADING, inr, plural } from './ui';

const LOW = 70;

function greeting(): string {
  const hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

/** Greeting, this month's two totals, and how many students in each class have paid. */
export function FeesByClassCard({ home, onCollapse }: { home: AccountantHomeData; onCollapse: () => void }) {
  const { fees, today, monthEnd } = home;
  const [chosen, setChosen] = useState<string | null>(null);
  const { mutate: remind, isPending } = useSendFeeReminders();

  const todayDate = new Date(`${today}T12:00:00+05:30`);
  const month = todayDate.toLocaleDateString('en-IN', { month: 'long', timeZone: 'Asia/Kolkata' });
  const most = fees.classes.reduce<(typeof fees.classes)[number] | null>(
    (best, c) => (c.pendingAmount > (best?.pendingAmount ?? 0) ? c : best), null);
  const shown = fees.classes.find((c) => c.key === chosen) ?? most;
  const sizes = new Set(fees.classes.map((c) => c.total));
  const unpaid = shown?.unpaidStudentIds.length ?? 0;

  return (
    <section className="h-full min-h-0 rounded-[32px] bg-[#E3D2FC] px-7 pt-5 pb-5 flex flex-col">
      <div className="flex items-start justify-between gap-4">
        <button type="button" onClick={onCollapse} title="Hide this to make room for fee collection" aria-label="Hide fees by class"
          className="-ml-3 -mt-1 w-10 h-10 shrink-0 rounded-full bg-white/60 hover:bg-white text-[#1B2A4E] flex items-center justify-center cursor-pointer">
          <PanelTopClose className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1 pt-0.5">
          <h1 className={cn(HEADING, 'text-[34px] leading-[38px] truncate')}>{greeting()}</h1>
          <p className="text-[16px] leading-6 text-[#3B4368]">
            {todayDate.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}
          </p>
        </div>
        <div className="flex gap-2.5 shrink-0">
          <div className="h-[70px] px-5 pt-[9px] rounded-[20px] bg-white">
            <div className="text-[14px] leading-5 font-medium text-[#13713F]">Collected, {fees.percent}%</div>
            <div className={cn(HEADING, 'text-[26px] leading-[30px]')}>{inr(fees.collected)}</div>
          </div>
          <div className="h-[70px] px-5 pt-[9px] rounded-[20px] bg-[#1B294E]">
            <div className="text-[14px] leading-5 font-medium text-[#FFB27A]">Pending, {plural(fees.pendingStudents, 'student', 'students')}</div>
            <div className={cn(HEADING, 'text-[26px] leading-[30px] !text-white')}>{inr(fees.pending)}</div>
          </div>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-4">
        <h2 className={cn(HEADING, 'text-[20px] leading-8')}>{month} fees by class</h2>
        {fees.classes.length > 0 && (
          <div className="flex items-center gap-[18px] text-[14.5px] text-[#1B2A4E]">
            <span className="flex items-center gap-2"><i className="w-3 h-3 rounded-[3px] bg-[#6A4AB9]" />
              {sizes.size === 1 ? `Students paid, out of ${[...sizes][0]}` : 'Students paid'}
            </span>
            <span className="flex items-center gap-2"><i className="w-3 h-3 rounded-[3px] bg-[#F08B3D]" />Under {LOW}% paid</span>
          </div>
        )}
      </div>

      {fees.classes.length === 0 ? (
        <Empty>No fees are due in {month}. Add them from Fee plans.</Empty>
      ) : (
        <>
          <div className="mt-2 flex-1 min-h-0 flex gap-[9px] overflow-x-auto overflow-y-hidden [scrollbar-width:thin]">
            {fees.classes.map((c) => {
              const percent = c.total ? (c.paid / c.total) * 100 : 0;
              const on = shown?.key === c.key;
              return (
                <button key={c.key} type="button" onClick={() => setChosen(c.key)} aria-pressed={on}
                  aria-label={`Class ${c.label}: ${c.paid} of ${c.total} have paid`}
                  title={`${c.paid} of ${c.total} have paid`}
                  className="group flex-1 min-w-[34px] h-full flex flex-col cursor-pointer outline-none">
                  <span className={cn('relative block w-full flex-1 min-h-0 rounded-[13px] bg-[#F6F0FE] overflow-hidden group-hover:bg-white group-focus-visible:ring-2 ring-inset ring-[#1B2A4E]')}>
                    <span style={{ height: `${percent}%`, minHeight: c.paid ? 40 : 0 }}
                      className={cn('absolute inset-x-0 bottom-0 rounded-[13px] transition-[height] duration-500', percent < LOW ? 'bg-[#F08B3D]' : 'bg-[#6A4AB9]')} />
                    <span className="absolute bottom-[7px] left-1/2 -translate-x-1/2 min-w-[30px] h-[26px] px-1 rounded-[9px] bg-[#222C50] text-white text-[15px] font-bold flex items-center justify-center tabular-nums">{c.paid}</span>
                  </span>
                  <span className={cn('block h-[30px] pt-1.5 text-center text-[14px] whitespace-nowrap text-[#1B2A4E]', on ? 'font-extrabold underline underline-offset-4 decoration-2' : 'font-semibold')}>{c.label}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 min-h-[52px] pl-5 pr-1 rounded-full bg-white flex items-center justify-between gap-4">
            <p className="min-w-0 truncate text-[16px] text-[#1B2A4E]">
              {shown && unpaid > 0 ? (
                <>{shown.key === most?.key && 'Most pending. '}<b>Class {shown.label}:</b> {shown.paid} of {shown.total} have paid. {inr(shown.pendingAmount)} is pending.</>
              ) : shown ? <><b>Class {shown.label}:</b> everyone has paid.</> : `Every class has paid for ${month}.`}
            </p>
            {shown && unpaid > 0 && (
              <ConfirmButton
                label={`Remind ${plural(unpaid, 'parent', 'parents')}`}
                confirmLabel="Tap again to send"
                resetKey={shown.key}
                busy={isPending}
                onConfirm={() => remind({ studentIds: shown.unpaidStudentIds, dueBefore: monthEnd })}
              />
            )}
          </div>
        </>
      )}
    </section>
  );
}
