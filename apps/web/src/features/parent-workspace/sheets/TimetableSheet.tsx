import { cn } from '@/lib/utils';
import { ChildPills, Notice } from '../components/ui';
import { useParentWorkspace } from '../hooks/useParentWorkspace';
import { clock } from '../lib/parentDates';
import { useParentLang } from '../lib/ParentLangContext';

export function TimetableSheet() {
  const { data } = useParentWorkspace();
  const { lang, t } = useParentLang();
  const periods = data?.schedule ?? [];
  return (
    <>
      <ChildPills className="mb-2" />
      {periods.length === 0 && <Notice text={t('आज कोई पीरियड नहीं है।', 'No classes today.')} />}
      <ol className="m-0 p-0 list-none divide-y divide-[#DCE6F4]">
        {periods.map((p) => (
          <li key={p._id} className={cn('flex items-center gap-3 py-3', p.isDone && 'opacity-60')}>
            <span className="w-[104px] shrink-0 text-[15px] text-[#55607A] tabular-nums">{clock(p.startTime, lang)}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-[#1B2A4E]">{t(p.subjectHi, p.subject)}</span>
              {p.teacher && <span className="block text-[15px] text-[#55607A]">{t(p.teacherHi ?? p.teacher, p.teacher)}</span>}
            </span>
            {p.isCurrent && <span className="shrink-0 px-3 py-1 rounded-full bg-[#D2EFDB] text-[#14502C] text-sm font-semibold">{t('अभी', 'Now')}</span>}
          </li>
        ))}
      </ol>
    </>
  );
}
