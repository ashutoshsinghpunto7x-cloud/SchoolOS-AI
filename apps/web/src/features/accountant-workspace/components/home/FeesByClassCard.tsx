import { useState } from 'react';
import { PanelTopClose } from 'lucide-react';
import type { AccountantHomeData } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useSendFeeReminders } from '../../hooks/useAccountantHome';
import { ConfirmButton } from './ConfirmButton';
import { Empty, HEADING, inr, plural } from './ui';

const LOW = 70;

/** This month's collection so far, and how many students in each class have paid. */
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
    <section className="h-full min-h-0 rounded-[20px] bg-[#E3D2FC] px-6 pt-4 pb-5 flex flex-col">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="m-0 text-[15px] leading-5 text-[#3B4368]">Collected so far</p>
          <p className="m-0 flex items-baseline gap-3 whitespace-nowrap">
            <span className={cn(HEADING, 'text-[38px] leading-[44px]')}>{inr(fees.collected)}</span>
            <span className="truncate text-[15px] text-[#3B4368]">{fees.percent}% of {inr(fees.collected + fees.pending)}</span>
          </p>
        </div>
        <div className="shrink-0 flex items-start gap-3">
          <div className="text-right">
            <p className="m-0 text-[15px] leading-5 text-[#3B4368]">Still pending, {plural(fees.pendingStudents, 'student', 'students')}</p>
            <p className={cn(HEADING, 'm-0 text-[25px] leading-[36px]')}>{inr(fees.pending)}</p>
          </div>
          <button type="button" onClick={onCollapse} title="Hide this to make room for fee collection" aria-label="Hide fees by class"
            className="w-9 h-9 shrink-0 rounded-[11px] bg-white/55 hover:bg-white text-[#1B2A4E] flex items-center justify-center cursor-pointer">
            <PanelTopClose className="w-[18px] h-[18px]" />
          </button>
        </div>
      </div>
      <div role="progressbar" aria-label={`Collected for ${month}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={fees.percent}
        className="mt-1.5 h-2 shrink-0 rounded-full bg-white/70 overflow-hidden">
        <div className="h-full rounded-full bg-[#5B35AE] transition-[width] duration-500" style={{ width: `${fees.percent}%` }} />
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-4">
        <h2 className={cn(HEADING, 'text-[19px] leading-7')}>Students paid, by class</h2>
        {fees.classes.length > 0 && (
          <div className="flex items-center gap-[18px] text-[14.5px] text-[#3B4368] whitespace-nowrap">
            {sizes.size === 1 && <span>Each class has {plural([...sizes][0], 'student', 'students')}</span>}
            <span className="flex items-center gap-2"><i className="w-3 h-3 rounded-[4px] bg-[#B4470B]" />Under {LOW}% paid</span>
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
                  <span className="relative block w-full flex-1 min-h-0 rounded-[10px] bg-[#F5EFFE] overflow-hidden group-hover:bg-white group-focus-visible:ring-2 ring-inset ring-[#1B2A4E]">
                    <span style={{ height: `${percent}%`, minHeight: 30 }}
                      className={cn('absolute inset-x-0 bottom-0 rounded-[10px] pt-1.5 text-center text-[15px] leading-5 font-semibold tabular-nums transition-[height] duration-500',
                        !c.paid ? 'text-[#B4470B]' : percent < LOW ? 'bg-[#B4470B] text-white' : 'bg-[#A98FE6] text-[#1B2A4E]')}>{c.paid}</span>
                  </span>
                  <span className={cn('mt-1.5 self-center px-2.5 h-6 rounded-[8px] flex items-center text-[14px] font-semibold whitespace-nowrap',
                    on ? 'bg-[#1B2A4E] text-white' : 'text-[#1B2A4E]')}>{c.label}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 min-h-[52px] pl-4 pr-1 rounded-[14px] bg-white flex items-center justify-between gap-4">
            <p className="min-w-0 truncate text-[16px] text-[#1B2A4E]">
              {shown && unpaid > 0 ? (
                <><b>Class {shown.label}</b> {shown.key === most?.key ? 'has the most pending' : 'still pending'}: {plural(unpaid, 'student', 'students')}, {inr(shown.pendingAmount)}</>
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
