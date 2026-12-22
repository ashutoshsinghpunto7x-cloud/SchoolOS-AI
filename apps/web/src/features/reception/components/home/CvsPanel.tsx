import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { useCalmDashboardUi } from '@/hooks/useCalmDashboardUi';
import { useCandidates } from '../../hooks/useCandidates';
import { HEADING_FONT } from '../../lib';
import { Note, Panel, PanelTitle, primaryButton } from './ui';

/** "Maths Teacher" and "Teacher (Maths)" both count as Maths. */
const postName = (position: string) =>
  position.replace(/\b(teacher|faculty|coach|instructor)\b/gi, '').replace(/[()–-]/g, ' ').replace(/\s+/g, ' ').trim() || position;

export function CvsPanel({ onNavigate }: { onNavigate: (path: string) => void }) {
  const calm = useCalmDashboardUi();
  const { data, isLoading, isError } = useCandidates({ status: 'new', limit: 200 });
  const posts = useMemo(() => {
    const counts = new Map<string, number>();
    (data?.data ?? []).forEach((c) => {
      const k = postName(c.positionApplied);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    });
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [data]);

  return (
    <Panel color="#FEE9A8" label="New CVs" className="pt-4 pb-[18px] px-5">
      <PanelTitle>New CVs</PanelTitle>
      {!data ? <Note className="flex-1">{isLoading ? 'Loading CVs…' : isError ? 'CVs could not be loaded.' : ''}</Note> : (
        <>
          <div className="relative mx-auto mt-5 mb-4 w-[78px] h-[102px] shrink-0">
            <span aria-hidden="true" className="absolute inset-0 rounded-[10px] bg-[#F3CF66] rotate-[7deg]" />
            <span aria-hidden="true" className="absolute inset-0 rounded-[10px] bg-[#F9DE8B] -rotate-[4deg]" />
            <span className={cn('absolute inset-0 pt-1 rounded-[10px] bg-white flex items-center justify-center text-[48px] leading-none font-bold text-[#1B2A4E] tabular-nums', HEADING_FONT)}>
              {data.meta.total}
            </span>
          </div>
          {posts.length === 0 ? <p className="m-0 flex-1 text-center text-[14px] text-[#4A3A10]">No new CVs to look at.</p> : (
            <ul className="m-0 p-0 list-none flex-1 min-h-0 overflow-y-auto">
              {posts.map(([name, count]) => (
                <li key={name} className="flex justify-between gap-3 text-[15px] leading-[23px] text-[#1B2A4E]">
                  <span className="truncate" title={name}>{name}</span><b className="tabular-nums">{count}</b>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <button type="button" onClick={() => onNavigate('/reception/candidates')} className={cn(primaryButton, 'mt-2.5 w-full shrink-0', calm && 'rounded-[12px] bg-white hover:bg-[#FFFAEB] text-[#1B2A4E]')}>See CVs</button>
    </Panel>
  );
}
