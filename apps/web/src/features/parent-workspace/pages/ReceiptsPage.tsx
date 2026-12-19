import { Download, Loader2 } from 'lucide-react';
import { CARD, LoadError, Loading, Notice, Page, ScreenHeader } from '../components/ui';
import { useFees } from '../hooks/useFees';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { useSaveReceipts } from '../hooks/useReceipt';
import { dayMonth } from '../lib/parentDates';
import { useParentLang } from '../lib/ParentLangContext';
import { cn } from '@/lib/utils';

export function ReceiptsPage() {
  const { children } = useParentWorkspace();
  const { lang, t, both } = useParentLang();
  const names = useNames();
  const { saveReceipts, savingIds } = useSaveReceipts();
  const { data, isLoading, isError, refetch } = useFees();
  const payments = data?.payments ?? [];

  return (
    <>
      <ScreenHeader title={t('पिछले भुगतान', 'Past payments')} backTo="/parent/fees" />
      <Page>
        {isLoading && <Loading rows={3} />}
        {isError && <LoadError onRetry={() => void refetch()} />}
        {data && payments.length === 0 && <div className={CARD}><Notice text={t('अभी कोई भुगतान नहीं हुआ है।', 'No payments yet.')} /></div>}
        {payments.length > 0 && (
          <ul className={cn(CARD, 'm-0 px-4 py-1 list-none divide-y divide-[#DCE6F4]')}>
            {payments.map((p) => {
              const child = children.find((c) => c._id === p.childId);
              return (
                <li key={p._id} className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold">{both(p.label)}</span>
                    <span className="block text-[15px] text-[#55607A]">{[child && names.first(child), `${dayMonth(p.date, lang)} ${p.date.slice(0, 4)}`].filter(Boolean).join(', ')}</span>
                    {p.receiptNumber && <span className="block text-sm text-[#55607A]">{p.receiptNumber}</span>}
                  </span>
                  <span className="text-base font-semibold tabular-nums">₹{p.amount.toLocaleString('en-IN')}</span>
                  <button type="button" disabled={savingIds.length > 0} onClick={() => saveReceipts([p._id])}
                    aria-label={t(`${both(p.label)} की रसीद सेव करें`, `Save receipt for ${both(p.label)}`)}
                    className="w-11 h-11 rounded-full bg-[#EEF1F8] text-[#1F4AA0] flex items-center justify-center shrink-0 disabled:opacity-50">
                    {savingIds.includes(p._id) ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Page>
    </>
  );
}
