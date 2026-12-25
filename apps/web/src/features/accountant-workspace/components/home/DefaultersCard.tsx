import { useMemo, useState } from 'react';
import type { AccountantHomeData, AccountantHomeDefaulter } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { useSendFeeReminders } from '../../hooks/useAccountantHome';
import { ConfirmButton } from './ConfirmButton';
import type { InvoiceStudent } from './InvoiceCard';
import { Empty, HEADING, SCROLL, Segmented, Tick, dayLabel, inr, plural } from './ui';

type Tab = 'list' | 'message';

/** Students who owe two or more months, with a WhatsApp reminder for the ones ticked. */
export function DefaultersCard({ home, onOpen }: { home: AccountantHomeData; onOpen: (s: InvoiceStudent) => void }) {
  const { families, rows } = home.defaulters;
  const [tab, setTab] = useState<Tab>('list');
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const { mutate: remind, isPending } = useSendFeeReminders();

  const reachable = useMemo(() => rows.filter((r) => r.hasPhone), [rows]);
  // Someone who paid since being ticked drops out of the list, and so out of the message.
  const chosen = reachable.filter((r) => ticked.has(r.studentId));
  const chosenFamilies = new Set(chosen.map((r) => r.familyKey)).size;

  const toggle = (id: string, on: boolean) =>
    setTicked((cur) => { const next = new Set(cur); if (on) next.add(id); else next.delete(id); return next; });

  return (
    <section className="h-full min-h-0 rounded-[20px] bg-[#FEE2DF] px-6 pt-3.5 pb-[18px] flex flex-col">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className={cn(HEADING, 'text-[20px] leading-[25px]')}>Defaulters</h2>
          <span className="block truncate text-[14px] leading-[18px] text-[#5A4048]">{plural(families, 'family', 'families')}, 2 months or more</span>
        </div>
        <Segmented<Tab> label="Defaulters view" track="#F5BFBC" ink="#5A2327" value={tab} onChange={setTab}
          options={[{ value: 'list', label: 'List' }, { value: 'message', label: 'Message' }]} />
      </div>

      {rows.length === 0 ? (
        <Empty>No family owes two months or more.</Empty>
      ) : tab === 'list' ? (
        <ul className={cn(SCROLL, 'mt-2 flex-1 min-h-0 divide-y divide-[#F3CBC8] border-t border-[#F3CBC8]')}>
          {rows.map((r) => (
            <li key={r.studentId} className="h-[44px] flex items-center gap-3">
              <Tick checked={ticked.has(r.studentId) && r.hasPhone} disabled={!r.hasPhone} color="#1B2A4E"
                label={`Choose ${r.studentName}`} onChange={(on) => toggle(r.studentId, on)} />
              <button type="button" title="Show this student's bill"
                onClick={() => onOpen({ studentId: r.studentId, name: r.studentName, classLabel: r.classLabel })}
                className="group flex-1 min-w-0 truncate text-left text-[15.5px] text-[#1B2A4E] cursor-pointer">
                <span className="font-semibold group-hover:underline">{r.studentName}</span>
                <span className="ml-2 text-[14.5px] text-[#5A4048]">Class {r.classLabel}</span>
              </button>
              <span className={cn('text-[14.5px] whitespace-nowrap', r.hasPhone && r.months >= 3 ? 'font-semibold text-[#A8201A]' : 'text-[#5A4048]')}>{r.hasPhone ? `${r.months} months` : 'No phone'}</span>
              <span className="min-w-[78px] text-right text-[16px] font-semibold text-[#1B2A4E] tabular-nums">{inr(r.amount)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <MessagePreview sample={chosen[0] ?? reachable[0]} />
      )}

      {rows.length > 0 && (
        <div className="mt-2.5 flex items-center justify-between gap-3">
          {chosen.length > 0 ? (
            <span className="text-[15.5px] font-semibold text-[#1B2A4E]">
              {plural(chosenFamilies, 'family', 'families')}, {inr(chosen.reduce((s, r) => s + r.amount, 0))}
            </span>
          ) : (
            <button type="button" disabled={reachable.length === 0} onClick={() => setTicked(new Set(reachable.map((r) => r.studentId)))}
              className="h-11 px-5 rounded-[12px] bg-white/70 hover:bg-white text-[14.5px] font-semibold text-[#1B2A4E] cursor-pointer disabled:opacity-50">Select all</button>
          )}
          <ConfirmButton
            label="Send on WhatsApp"
            confirmLabel={`Tap again to send ${chosen.length}`}
            resetKey={chosen.map((r) => r.studentId).join()}
            disabled={chosen.length === 0}
            busy={isPending}
            onConfirm={() => remind(
              { studentIds: chosen.map((r) => r.studentId), dueBefore: home.today },
              { onSuccess: () => setTicked(new Set()) },
            )}
          />
        </div>
      )}
    </section>
  );
}

/** Same words as the school's WhatsApp fee reminder (fnic_fee_reminder on the server). */
function MessagePreview({ sample }: { sample?: AccountantHomeDefaulter }) {
  const { data: settings } = useSchoolSettings();
  return (
    <div className="mt-2.5 flex-1 min-h-0 overflow-y-auto">
      <p className="text-[14.5px] text-[#4A3340]">Each parent gets this with their own child&apos;s name and amount.</p>
      <div className="mt-2 rounded-[18px] rounded-tl-[4px] bg-white px-4 py-3 text-[15px] leading-[22px] text-[#1B2A4E]">
        Dear Parent, this is a reminder that school fees of <b>{sample ? inr(sample.amount) : 'the amount'}</b> for{' '}
        <b>{sample?.studentName ?? 'your child'}</b> are pending. The due date is <b>{sample ? dayLabel(sample.oldestDue) : 'the due date'}</b>. Please pay at the school office. If you have already paid, please ignore this message.
        {settings?.schoolName && <span className="block mt-2">– {settings.schoolName}</span>}
      </div>
    </div>
  );
}
