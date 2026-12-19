import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, UserCheck } from 'lucide-react';
import { PERSONALITY_TRAIT_NAMES, type PersonalityProfile, type PersonalityTrait } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { personalityApi } from '@/features/personality-evaluation/personality.shared';
import { KidAvatar } from '../components/KidAvatar';
import { CARD, ChildPills, LoadError, Loading, NoChildren, Notice, Page, Row, ScreenHeader } from '../components/ui';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { monthName } from '../lib/parentDates';
import { useParentLang } from '../lib/ParentLangContext';

const MAX_TRAITS = 5;

/** Spot on the teacher's scale (0 to 1) as 1 to 5 dots. */
const dotsOf = (position: number) => Math.round(position * 4) + 1;

function Dots({ count, label }: { count: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="flex gap-1.5">
      {[1, 2, 3, 4, 5].map((n) => <span key={n} className={cn('w-3.5 h-3.5 rounded-full', n <= count ? 'bg-[#1F4AA0]' : 'bg-[#D3DFF3]')} />)}
    </span>
  );
}

function TraitRow({ name, trait }: { name: { hi: string; en: string }; trait: PersonalityTrait }) {
  const { t, both } = useParentLang();
  const position = trait.position!;
  const last = trait.earlier?.[trait.earlier.length - 1]?.position;
  const trend = last === undefined ? ''
    : position > last ? t('बढ़ रहा है', 'Growing')
    : position < last ? t('थोड़ा कम', 'A little less')
    : t('स्थिर', 'Steady');
  const count = dotsOf(position);
  return (
    <li className="py-3.5 grid grid-cols-[1fr_auto_auto] items-center gap-3">
      <span className="text-base font-semibold">{both(name)}</span>
      <Dots count={count} label={t(`5 में से ${count}`, `${count} of 5`)} />
      {trend && <span className="w-[72px] text-sm text-[#55607A] text-right">{trend}</span>}
    </li>
  );
}

function Report({ profile }: { profile: PersonalityProfile }) {
  const { children, activeChild } = useParentWorkspace();
  const { lang, t, both } = useParentLang();
  const names = useNames();
  const [showAll, setShowAll] = useState(false);
  const note = profile.parentSummary;
  const tip = note ? { hi: note.tryHi, en: note.tryEn } : profile.habits[0];
  const byId = new Map(profile.traits.map((x) => [x.questionId, x]));
  const rows = PERSONALITY_TRAIT_NAMES
    .flatMap((name) => {
      const trait = byId.get(name.id);
      return trait?.position !== undefined ? [{ name, trait }] : [];
    })
    .slice(0, MAX_TRAITS);
  const month = profile.submittedAt ? monthName(profile.submittedAt.slice(0, 7), lang) : '';
  const index = children.findIndex((c) => c._id === profile.childId);
  const child = children[index] ?? activeChild!;

  return (
    <>
      <section className={cn(CARD, 'p-4')}>
        <div className="flex items-center gap-3">
          <KidAvatar child={child} index={Math.max(0, index)} size={64} />
          <h2 className="text-xl font-semibold m-0">{names.full(child)}</h2>
        </div>
        <p className="text-base leading-relaxed mt-3 mb-0">
          {note ? both(note) : t('टीचर ने सर्वे भर दिया है। टीचर का लिखा सारांश जल्द यहाँ आएगा।', 'The teacher has filled in the survey. Their summary will be here soon.')}
        </p>
      </section>

      {rows.length > 0 && (
        <ul className={cn(CARD, 'm-0 px-4 py-1 list-none divide-y divide-[#DCE6F4]')}>
          {rows.map((r) => <TraitRow key={r.name.id} {...r} />)}
        </ul>
      )}

      {tip && (
        <section className="rounded-[20px] bg-[#1B2A4E] text-white p-4">
          <h2 className="text-base font-semibold text-[#F5A83B] m-0">{t('घर पर करके देखें', 'Try this at home')}</h2>
          <p className="text-base leading-relaxed mt-0.5 mb-0">{both(tip)}</p>
        </section>
      )}

      <p className="text-[15px] text-[#55607A] m-0">
        {note
          ? t(
              `${month} के सर्वे का ${note.fromAi ? 'AI ' : ''}सारांश, ${note.checkedByNameHi ?? note.checkedByName} द्वारा जाँचा हुआ।`,
              `${note.fromAi ? 'AI summary' : 'Summary'} of the ${month} survey, checked by ${note.checkedByName}.`,
            )
          : t(`${month} का सर्वे, ${profile.evaluatedByNameHi ?? profile.evaluatedByName} ने भरा।`, `${month} survey, filled in by ${profile.evaluatedByName}.`)}
      </p>

      <section className={CARD}>
        <button type="button" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)} className="w-full min-h-[56px] px-4 flex items-center justify-between gap-3 text-left text-base font-semibold">
          {t('टीचर के सारे जवाब', "All of the teacher's answers")}
          <ChevronDown className={cn('w-5 h-5 shrink-0 transition-transform', showAll && 'rotate-180')} aria-hidden="true" />
        </button>
        {showAll && (
          <dl className="m-0 px-4 pb-2 divide-y divide-[#DCE6F4]">
            {profile.traits.map((x) => (
              <div key={x.questionId} className="py-3">
                <dt className="text-[15px] text-[#55607A]">{(lang === 'hi' ? x.hi : x.en).replace(/\{n\}/g, names.first(child))}</dt>
                <dd className="text-base font-medium m-0">{x.selected.map((s) => s[lang]).join(', ')}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </>
  );
}

export function PersonalityPage() {
  const navigate = useNavigate();
  const { data: workspace, activeChild, isLoading: loadingFamily } = useParentWorkspace();
  const { t } = useParentLang();
  const names = useNames();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['parent-personality', activeChild?._id],
    queryFn: () => personalityApi.getForParent(activeChild!._id),
    enabled: !!activeChild,
  });

  return (
    <>
      <ScreenHeader title={t('स्वभाव', 'Personality')} />
      <Page>
        {workspace && !activeChild && <NoChildren />}
        <ChildPills />
        {(loadingFamily || isLoading) && <Loading rows={3} />}
        {isError && <LoadError onRetry={() => void refetch()} />}
        {data && (data.profile
          ? <Report key={data.childId} profile={data.profile} />
          : activeChild && (
            <div className={CARD}>
              <Notice text={t(`${names.first(activeChild)} के बारे में टीचर ने अभी सर्वे नहीं भरा है।`, `The teacher has not filled in the survey about ${names.first(activeChild)} yet.`)} />
            </div>
          ))}
        {activeChild && (
          <div className={cn(CARD, 'px-4')}>
            <Row icon={UserCheck} label={t('टीचर के बारे में राय दें', 'Give feedback on teachers')} onClick={() => navigate('/parent/teacher-feedback')} />
          </div>
        )}
      </Page>
    </>
  );
}
