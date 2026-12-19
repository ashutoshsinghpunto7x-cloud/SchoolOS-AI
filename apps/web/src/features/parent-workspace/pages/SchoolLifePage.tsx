import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Calendar } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PostPhotos } from '@/features/school-posts/components/PostPhotos';
import type { ActivityCategory } from '@/features/school-posts/types';
import { parentWorkspaceApi } from '../api/parent-workspace.api';
import { AutoTranslated, CARD, ChildPills, LoadError, Loading, NoChildren, Notice, Page, ScreenHeader } from '../components/ui';
import { useParentWorkspace } from '../hooks/useParentWorkspace';
import { clock, dayMonth, dueBy, weekdayDate } from '../lib/parentDates';
import { inLang, useParentLang } from '../lib/ParentLangContext';
import { feedKey } from '../sheets/HomeworkSheet';
import type { Both, ParentPost } from '../types';

const TABS = [
  { id: 'news', hi: 'सूचनाएँ', en: 'News' },
  { id: 'activities', hi: 'गतिविधियाँ', en: 'Activities' },
  { id: 'homework', hi: 'होमवर्क', en: 'Homework' },
] as const;

const CATEGORIES: Record<ActivityCategory, Both> = {
  academic: { hi: 'पढ़ाई', en: 'Academic' },
  sports: { hi: 'खेल', en: 'Sports' },
  arts_culture: { hi: 'कला और संस्कृति', en: 'Arts and culture' },
  competition: { hi: 'प्रतियोगिता', en: 'Competition' },
  celebration: { hi: 'उत्सव', en: 'Celebration' },
  other: { hi: 'अन्य', en: 'Other' },
};

function PostItem({ post }: { post: ParentPost }) {
  const { lang, t, both } = useParentLang();
  const text = inLang(post, lang);
  const over = [
    post.subject && t(post.subjectHi ?? post.subject, post.subject),
    post.category && both(CATEGORIES[post.category]),
    post.dueDate && dueBy(post.dueDate, lang),
    post.activityDate && dayMonth(post.activityDate, lang),
  ].filter(Boolean).join(', ');
  return (
    <article className={cn(CARD, 'p-4')}>
      {over && <p className="text-[15px] font-medium text-[#1F4AA0] m-0">{over}</p>}
      <h2 className="text-lg leading-snug font-semibold m-0">{text.title}</h2>
      {text.description && <p className="text-base text-[#38435C] whitespace-pre-line mt-1 mb-0">{text.description}</p>}
      <PostPhotos postId={post._id} photoIds={post.photoIds} title={text.title} />
      <p className="text-sm text-[#55607A] mt-2.5 mb-0">
        {t(post.createdByNameHi, post.createdByName)}, {dayMonth(post.createdAt, lang)}
      </p>
      {text.auto && <AutoTranslated />}
    </article>
  );
}

export function SchoolLifePage() {
  const { data: workspace, activeChild, isLoading: loadingFamily } = useParentWorkspace();
  const { lang, t, both } = useParentLang();
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((x) => x.id === params.get('tab'))?.id ?? 'news';
  const [category, setCategory] = useState<ActivityCategory | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: feedKey(activeChild?._id),
    queryFn: () => parentWorkspaceApi.getFeed(activeChild!._id),
    enabled: !!activeChild,
  });

  const categories = [...new Set((data?.activities ?? []).flatMap((a) => (a.category ? [a.category] : [])))];
  // A filter left from another child may not exist for this one.
  const filter = category && categories.includes(category) ? category : null;
  const posts = !data ? []
    : tab === 'news' ? data.news
    : tab === 'homework' ? data.homework
    : data.activities.filter((a) => !filter || a.category === filter);
  const events = tab === 'news' ? data?.events ?? [] : [];
  const empty = {
    news: t('अभी कोई सूचना नहीं है।', 'No news yet.'),
    activities: t('अभी कोई गतिविधि नहीं है।', 'No activities yet.'),
    homework: t('अभी कोई होमवर्क नहीं है।', 'No homework yet.'),
  }[tab];

  return (
    <>
      <ScreenHeader title={t('ख़बरें और गतिविधियाँ', 'News and activities')} />
      <Page>
        {workspace && !activeChild && <NoChildren />}
        <ChildPills />
        <div role="group" aria-label={t('क्या देखना है', 'What to show')} className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#CFDFF5]">
          {TABS.map((x) => (
            <button key={x.id} type="button" aria-pressed={tab === x.id} onClick={() => setParams({ tab: x.id }, { replace: true })}
              className={cn('min-h-[44px] rounded-xl text-[15px] font-semibold', tab === x.id ? 'bg-white' : 'text-[#38435C]')}>
              {both(x)}
            </button>
          ))}
        </div>
        {(loadingFamily || isLoading) && <Loading rows={3} />}
        {isError && <LoadError onRetry={() => void refetch()} />}

        {tab === 'activities' && categories.length > 1 && (
          <div role="group" aria-label={t('गतिविधि छाँटें', 'Filter activities')} className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
            {[null, ...categories].map((c) => (
              <button key={c ?? 'all'} type="button" aria-pressed={filter === c} onClick={() => setCategory(c)}
                className={cn('min-h-[44px] px-4 shrink-0 rounded-full border text-[15px] font-medium', filter === c ? 'bg-[#1B2A4E] border-[#1B2A4E] text-white' : 'bg-white border-[#D5E3F5]')}>
                {c ? both(CATEGORIES[c]) : t('सब', 'All')}
              </button>
            ))}
          </div>
        )}

        {events.length > 0 && (
          <section className={cn(CARD, 'px-4 pt-3 pb-1')}>
            <h2 className="text-base font-semibold m-0">{t('आने वाले कार्यक्रम', 'Coming up')}</h2>
            <ul className="m-0 p-0 list-none divide-y divide-[#DCE6F4]">
              {events.map((e) => {
                const text = inLang(e, lang);
                return (
                  <li key={e._id} className="flex items-start gap-3 py-3">
                    <Calendar className="w-6 h-6 mt-0.5 text-[#B4530A] shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-base font-semibold">{text.title}</span>
                      <span className="block text-[15px] text-[#55607A]">
                        {[
                          e.endDate !== e.startDate
                            ? t(`${dayMonth(e.startDate, lang)} से ${dayMonth(e.endDate, lang)}`, `${dayMonth(e.startDate, lang)} to ${dayMonth(e.endDate, lang)}`)
                            : weekdayDate(e.startDate, lang),
                          e.startTime && clock(e.startTime, lang),
                          text.location,
                        ].filter(Boolean).join(', ')}
                      </span>
                      {text.description && <span className="block text-[15px] text-[#38435C] whitespace-pre-line mt-1">{text.description}</span>}
                      {text.auto && <AutoTranslated />}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {posts.map((p) => <PostItem key={p._id} post={p} />)}
        {data && posts.length === 0 && events.length === 0 && <div className={CARD}><Notice text={empty} /></div>}
      </Page>
    </>
  );
}

export default SchoolLifePage;
