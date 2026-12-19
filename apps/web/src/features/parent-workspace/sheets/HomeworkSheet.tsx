import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { PostPhotos } from '@/features/school-posts/components/PostPhotos';
import { parentWorkspaceApi } from '../api/parent-workspace.api';
import { AutoTranslated, ChildPills, LoadError, Loading, Notice } from '../components/ui';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { useSheet } from '../hooks/useSheet';
import { dueBy } from '../lib/parentDates';
import { inLang, useParentLang } from '../lib/ParentLangContext';
import type { SchoolFeedBundle } from '../types';

export const feedKey = (childId?: string) => ['parent-feed', childId] as const;

export function HomeworkSheet() {
  const qc = useQueryClient();
  const { activeChild } = useParentWorkspace();
  const { lang, t } = useParentLang();
  const names = useNames();
  const { goTo } = useSheet();
  const childId = activeChild?._id;
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: feedKey(childId),
    queryFn: () => parentWorkspaceApi.getFeed(childId!),
    enabled: !!childId,
  });

  const setDone = (postId: string, done: boolean) =>
    qc.setQueryData<SchoolFeedBundle>(feedKey(childId), (old) => old && {
      ...old, homework: old.homework.map((h) => (h._id === postId ? { ...h, done } : h)),
    });
  const tick = useMutation({
    mutationFn: ({ postId, done }: { postId: string; done: boolean }) => parentWorkspaceApi.setHomeworkDone(childId!, postId, done),
    onMutate: ({ postId, done }) => setDone(postId, done),
    onError: (_e, { postId, done }) => {
      setDone(postId, !done);
      toast.error(t('निशान सेव नहीं हुआ। फिर कोशिश करें।', 'The tick was not saved. Please try again.'));
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['parent-workspace'] }),
  });

  const homework = data?.homework.filter((h) => h.open) ?? [];
  const left = homework.filter((h) => !h.done).length;

  return (
    <>
      <ChildPills className="mb-1" />
      {isLoading && <Loading />}
      {isError && <LoadError onRetry={() => void refetch()} />}
      {data && homework.length === 0 && (
        <Notice text={activeChild ? t(`${names.first(activeChild)} का अभी कोई होमवर्क नहीं है।`, `No homework for ${names.first(activeChild)} right now.`) : ''} />
      )}
      <ul className="m-0 p-0 list-none divide-y divide-[#DCE6F4]">
        {homework.map((h) => {
          const text = inLang(h, lang);
          return (
            <li key={h._id} className="py-3">
              <label className="flex items-start gap-3 min-h-[44px] cursor-pointer">
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={h.done}
                  onChange={(e) => tick.mutate({ postId: h._id, done: e.target.checked })}
                />
                <span aria-hidden="true" className={cn(
                  'mt-0.5 w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-[#1F4AA0]',
                  h.done ? 'bg-[#1F4AA0] border-[#1F4AA0] text-white' : 'bg-white border-[#7C879E]',
                )}>
                  {h.done && <Check className="w-5 h-5" strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-base font-semibold text-[#1B2A4E]', h.done && 'line-through decoration-[#7C879E]')}>{text.title}</span>
                  <span className="block text-[15px] text-[#55607A]">
                    {[h.subject && t(h.subjectHi ?? h.subject, h.subject), h.dueDate && dueBy(h.dueDate, lang)].filter(Boolean).join(', ')}
                  </span>
                  {text.description && <span className="block text-[15px] text-[#38435C] whitespace-pre-line mt-1">{text.description}</span>}
                  {text.auto && <AutoTranslated />}
                </span>
              </label>
              <PostPhotos postId={h._id} photoIds={h.photoIds} title={text.title} />
            </li>
          );
        })}
      </ul>
      {homework.length > 0 && (
        <p className="text-[15px] text-[#55607A] mt-2 mb-0">
          {t('जो हो गया, उस पर निशान लगाएँ।', 'Tick what is done.')}{' '}
          <b className="text-[#1B2A4E]">{left > 0 ? t(`${left} बाकी`, `${left} left`) : t('सब हो गया', 'All done')}</b>
        </p>
      )}
      {data && (
        <button type="button" onClick={() => goTo('/parent/school?tab=homework')} className="mt-2 min-h-[44px] text-[15px] font-semibold text-[#1F4AA0]">
          {t('पुराना होमवर्क देखें', 'See older homework')}
        </button>
      )}
    </>
  );
}
