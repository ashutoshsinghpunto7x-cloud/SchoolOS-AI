import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import type { Visitor } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useCalmDashboardUi } from '@/hooks/useCalmDashboardUi';
import { localDateString } from '@/lib/date';
import { useCheckOutVisitor, useVisitors } from '../../hooks/useVisitors';
import { VISIT_LABEL } from '../../lib';
import { Note, Panel, PanelTitle, primaryButton } from './ui';

const time = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' }) : '');
const isInside = (v: Visitor) => !v.checkOutTime && v.status !== 'completed' && v.status !== 'cancelled';

function describe(v: Visitor): string {
  const what = v.purposeNote || VISIT_LABEL[v.purpose] || 'Visitor';
  return v.personToVisit ? `${what}, to meet ${v.personToVisit}` : what;
}

export function VisitorsPanel({ onNavigate }: { onNavigate: (path: string) => void }) {
  const calm = useCalmDashboardUi();
  const { data, isLoading, isError } = useVisitors({ date: localDateString(), limit: 200 });
  const checkOut = useCheckOutVisitor();
  const visitors = data?.data ?? [];
  const inside = visitors.filter(isInside);
  const rows = [...inside, ...visitors.filter((v) => !isInside(v))];

  const signOut = (v: Visitor) =>
    checkOut.mutate({ id: v._id }, {
      onSuccess: () => toast.success(`${v.name} signed out`),
      onError: (e) => toast.error(e instanceof Error ? e.message : `${v.name} could not be signed out`),
    });

  return (
    <Panel color="#FBCDCD" label="Visitors" className="pt-[17px] pb-2 px-[22px]">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <PanelTitle>Visitors</PanelTitle>
          {calm && <p className="m-0 min-h-[20px] text-[14px] leading-5 text-[#1B2A4E] truncate">{data && <><b>{inside.length} inside now,</b> {data.meta.total} today</>}</p>}
        </div>
        <button type="button" onClick={() => onNavigate('/reception/visitors')} className={cn(primaryButton, calm && 'rounded-[12px] px-4 whitespace-nowrap shrink-0')}>
          <Plus className="w-4 h-4" strokeWidth={2.6} /> New visitor
        </button>
      </div>
      {!calm && <p className="m-0 mt-1 mb-2 min-h-[23px] text-[15px] text-[#1B2A4E]">
        {data && <><b>{inside.length} inside now,</b> {data.meta.total} today</>}
      </p>}
      {isLoading ? <Note>Loading visitors…</Note>
        : isError && !data ? <Note>Visitors could not be loaded. Trying again shortly.</Note>
        : rows.length === 0 ? <Note>No visitors yet today.</Note>
        : (
          <ul className={cn('m-0 p-0 list-none flex-1 min-h-0 overflow-y-auto', calm && 'mt-3')}>
            {rows.map((v) => (
              <li key={v._id} className={cn('py-1 min-h-[65px] flex items-center gap-3 border-t', calm ? 'border-[#F3CBC8]' : 'border-[#E5ABAB]')}>
                {!calm && <span aria-hidden="true" className={cn('w-[11px] h-[11px] rounded-full shrink-0', !isInside(v) ? 'bg-[#C89093]' : v.status === 'waiting' ? 'bg-[#E08A00]' : 'bg-[#218755]')} />}
                <span className="flex-1 min-w-0">
                  <span className={cn('block text-[15px] leading-[19px] truncate', calm && !isInside(v) ? 'text-[#5A4048]' : 'font-semibold text-[#1B2A4E]')}>{v.name}</span>
                  <span className="block text-[14px] leading-[18px] text-[#3F3350] truncate" title={describe(v)}>{describe(v)}</span>
                  {!calm && <span className="block text-[13px] leading-[17px] text-[#3F3350]">
                    {v.status === 'cancelled' ? 'Visit cancelled'
                      : isInside(v) ? `${v.status === 'waiting' ? 'Waiting since' : 'In at'} ${time(v.checkInTime)}`
                      : `Left ${time(v.checkOutTime)}`}
                  </span>}
                </span>
                {calm && (
                  <span className={cn('shrink-0 text-[14px] tabular-nums', v.status === 'waiting' && isInside(v) ? 'font-semibold text-[#A8470B]' : 'text-[#5A4048]')}>
                    {v.status === 'cancelled' ? 'Cancelled'
                      : isInside(v) ? `${v.status === 'waiting' ? 'Waiting ' : ''}${time(v.checkInTime)}`
                      : `Left ${time(v.checkOutTime)}`}
                  </span>
                )}
                {isInside(v) && (
                  <button type="button" onClick={() => signOut(v)} disabled={checkOut.isPending && checkOut.variables?.id === v._id}
                    aria-label={`Sign out ${v.name}`}
                    className={cn('h-11 px-[15px] bg-white hover:bg-[#FFF2F2] text-[14px] font-bold text-[#1B2A4E] cursor-pointer shrink-0 disabled:opacity-60', calm ? 'rounded-[12px]' : 'rounded-full')}>
                    {checkOut.isPending && checkOut.variables?.id === v._id ? <Loader2 className="w-4 h-4 mx-5 animate-spin" /> : 'Sign out'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
    </Panel>
  );
}
