import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { parentWorkspaceApi } from '../api/parent-workspace.api';
import { ChildPills, LoadError, Loading, Notice } from '../components/ui';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { dayMonth, monthName, shiftMonth, todayIso } from '../lib/parentDates';
import { useParentLang } from '../lib/ParentLangContext';
import type { AttendanceStatus } from '../types';

const STATUS: Record<AttendanceStatus, { tile: string; hi: string; en: string }> = {
  present:        { tile: 'bg-[#D2EFDB] text-[#14502C]', hi: 'उपस्थित', en: 'Present' },
  late:           { tile: 'bg-[#FCE6B8] text-[#6B4300]', hi: 'देर से', en: 'Late' },
  half_day:       { tile: 'bg-[#FCE6B8] text-[#6B4300] border-2 border-dashed border-[#B77A12]', hi: 'आधा दिन', en: 'Half day' },
  leave_approved: { tile: 'bg-[#DCE6F8] text-[#1F4AA0]', hi: 'छुट्टी', en: 'Leave' },
  absent:         { tile: 'bg-[#C4302B] text-white', hi: 'अनुपस्थित', en: 'Absent' },
};
const ORDER: AttendanceStatus[] = ['present', 'absent', 'late', 'half_day', 'leave_approved'];

export function AttendanceSheet() {
  const { activeChild } = useParentWorkspace();
  const { lang, t } = useParentLang();
  const names = useNames();
  const thisMonth = todayIso().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const childId = activeChild?._id;
  useEffect(() => setMonth(thisMonth), [childId, thisMonth]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['parent-attendance', childId, month],
    queryFn: () => parentWorkspaceApi.getAttendance(childId!, month),
    enabled: !!childId,
  });
  const summary = data?.monthSummary;
  // Half days count as a day at school, the same way the percentage does.
  const attended = data?.records.filter((r) => r.status !== 'absent' && r.status !== 'leave_approved').length ?? 0;
  const name = monthName(month, lang);

  return (
    <>
      <ChildPills className="mb-3" />
      {activeChild && (
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-base font-semibold text-[#1B2A4E] m-0 truncate">{names.full(activeChild)}</p>
            <p className="text-[15px] text-[#55607A] m-0">
              {summary && summary.total > 0
                ? t(`${name} में ${summary.total} में से ${attended} दिन`, `${attended} of ${summary.total} days in ${name}`)
                : name}
            </p>
          </div>
          {!!summary?.total && (
            <p className={cn('text-[38px] leading-none font-semibold m-0 tabular-nums', summary.attendanceRate >= 75 ? 'text-[#16713F]' : 'text-[#C4302B]')}>
              {summary.attendanceRate}%
            </p>
          )}
        </div>
      )}

      <div className="mt-4 min-h-[120px]">
        {isLoading && <Loading rows={1} />}
        {isError && <LoadError onRetry={() => void refetch()} />}
        {data && data.records.length === 0 && (
          <Notice text={t(`${name} में हाज़िरी अभी नहीं लगी है।`, `No attendance marked in ${name}.`)} />
        )}
        {!!data?.records.length && (
          <>
            <ul className="grid grid-cols-6 gap-2 m-0 p-0 list-none">
              {data.records.map((r) => (
                <li
                  key={r.date}
                  aria-label={`${dayMonth(r.date, lang)}: ${STATUS[r.status][lang]}`}
                  className={cn('h-12 rounded-xl flex items-center justify-center text-[15px] font-semibold tabular-nums', STATUS[r.status].tile)}
                >
                  {Number(r.date.slice(8))}
                </li>
              ))}
            </ul>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-3 mb-0 p-0 list-none" aria-hidden="true">
              {ORDER.filter((s) => s === 'present' || s === 'absent' || data.records.some((r) => r.status === s)).map((s) => (
                <li key={s} className="flex items-center gap-1.5 text-sm text-[#55607A]">
                  <span className={cn('w-3.5 h-3.5 rounded', STATUS[s].tile)} />
                  {STATUS[s][lang]}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="flex items-center justify-between mt-4">
        <button type="button" onClick={() => setMonth((m) => shiftMonth(m, -1))} className="min-h-[44px] pr-3 flex items-center gap-1 text-[15px] font-semibold text-[#1F4AA0]">
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />{monthName(shiftMonth(month, -1), lang)}
        </button>
        {month < thisMonth && (
          <button type="button" onClick={() => setMonth((m) => shiftMonth(m, 1))} className="min-h-[44px] pl-3 flex items-center gap-1 text-[15px] font-semibold text-[#1F4AA0]">
            {monthName(shiftMonth(month, 1), lang)}<ChevronRight className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
      </div>
    </>
  );
}
