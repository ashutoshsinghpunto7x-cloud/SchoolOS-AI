import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { cn } from '@/lib/utils';
import { parentWorkspaceApi } from '../api/parent-workspace.api';
import { Button, CARD, ChildPills, LoadError, Loading, NoChildren, Notice, Page, ScreenHeader } from '../components/ui';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { useParentLang } from '../lib/ParentLangContext';
import type { ChildSummary, ExamResult, ExamSubjectResult } from '../types';

function SubjectBar({ s }: { s: ExamSubjectResult }) {
  const { t } = useParentLang();
  const scored = typeof s.percentage === 'number';
  // "85" when out of 100, "42/50" otherwise, so the number always matches the bar.
  const marks = s.total !== undefined ? (s.outOf && s.outOf !== 100 ? `${s.total}/${s.outOf}` : `${s.total}`) : s.grade ?? (scored ? `${Math.round(s.percentage!)}%` : t('नहीं दिया', 'Not given'));
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-base font-semibold">{t(s.subjectHi, s.subject)}</span>
        <span className="text-[15px] font-medium tabular-nums">{marks}</span>
      </div>
      {scored && (
        <div className="mt-1.5 h-2.5 rounded-full bg-[#E3EBF8] overflow-hidden" aria-hidden="true">
          <div className="h-full rounded-full bg-[#1F4AA0]" style={{ width: `${Math.min(100, s.percentage!)}%` }} />
        </div>
      )}
      {s.remark && <p className="text-[15px] text-[#55607A] mt-1 mb-0">{s.remark}</p>}
    </li>
  );
}

function ExamCard({ exam, child, showName }: { exam: ExamResult; child: ChildSummary; showName: boolean }) {
  const { t } = useParentLang();
  const now = exam.overallPercentage;
  const change = now !== undefined && exam.lastYearPercentage !== undefined ? now - exam.lastYearPercentage : null;
  return (
    <section className={cn(CARD, 'p-4')}>
      <p className="text-[15px] text-[#55607A] m-0">
        {showName
          ? t(exam.examNameHi, exam.examName)
          : t(`कक्षा ${child.grade}${child.rollNumber ? `, रोल नं. ${child.rollNumber}` : ''}`, `Class ${child.grade}${child.rollNumber ? `, roll no. ${child.rollNumber}` : ''}`)}
      </p>
      <div className="flex items-end justify-between gap-3 mb-2">
        <p className="text-[36px] leading-tight font-semibold m-0 tabular-nums">{now !== undefined ? `${now}%` : '-'}</p>
        {change !== null && (
          <p className={cn('text-[15px] font-semibold m-0 pb-1.5 text-right', change >= 0 ? 'text-[#16713F]' : 'text-[#B3261E]')}>
            {change === 0 ? t('पिछले साल जितना ही', 'Same as last year')
              : change > 0 ? t(`पिछले साल से ${change}% ज़्यादा`, `${change}% more than last year`)
              : t(`पिछले साल से ${-change}% कम`, `${-change}% less than last year`)}
          </p>
        )}
      </div>
      <ul className="m-0 p-0 list-none">{exam.subjects.map((s) => <SubjectBar key={s.subject} s={s} />)}</ul>
    </section>
  );
}

export function ResultsPage() {
  const navigate = useNavigate();
  const { data: workspace, activeChild, isLoading: loadingFamily } = useParentWorkspace();
  const { t } = useParentLang();
  const names = useNames();
  const [tab, setTab] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['parent-academics', activeChild?._id],
    queryFn: () => parentWorkspaceApi.getAcademics(activeChild!._id),
    enabled: !!activeChild,
  });

  const thisYear = data?.exams.filter((e) => e.year >= data.currentYear) ?? [];
  const before = data?.exams.filter((e) => e.year === data.currentYear - 1) ?? [];
  const tabs = [
    ...thisYear.map((e) => ({ id: e.examId, label: t(e.examNameHi, e.examName) })),
    ...(before.length ? [{ id: 'last-year', label: t('पिछला साल', 'Last year') }] : []),
  ];
  const open = tabs.find((x) => x.id === tab)?.id ?? tabs[0]?.id;
  const shown = open === 'last-year' ? before : thisYear.filter((e) => e.examId === open);

  return (
    <>
      <ScreenHeader title={t('रिपोर्ट कार्ड', 'Report card')} />
      <Page>
        {workspace && !activeChild && <NoChildren />}
        <ChildPills />
        {(loadingFamily || isLoading) && <Loading rows={3} />}
        {isError && <LoadError onRetry={() => void refetch()} />}
        {data && activeChild && (
          <>
            {tabs.length > 1 && (
              <div role="group" aria-label={t('परीक्षा चुनें', 'Choose exam')} className="flex gap-1 p-1 rounded-2xl bg-[#CFDFF5] overflow-x-auto [scrollbar-width:none]">
                {tabs.map((x) => (
                  <button key={x.id} type="button" aria-pressed={x.id === open} onClick={() => setTab(x.id)}
                    className={cn('flex-1 shrink-0 min-h-[44px] px-4 rounded-xl text-[15px] font-semibold whitespace-nowrap', x.id === open ? 'bg-white' : 'text-[#38435C]')}>
                    {x.label}
                  </button>
                ))}
              </div>
            )}
            {shown.map((e) => <ExamCard key={e.examId} exam={e} child={activeChild} showName={open === 'last-year' || tabs.length === 1} />)}
            {tabs.length === 0 && (
              <div className={CARD}><Notice text={t(`${names.first(activeChild)} के नंबर अभी नहीं आए हैं।`, `${names.first(activeChild)}'s marks are not out yet.`)} /></div>
            )}
            {data.hasReportCard && (
              <Button onClick={() => navigate('/parent/academics/report-card')}>
                <Download className="w-5 h-5" aria-hidden="true" />{t('रिपोर्ट कार्ड डाउनलोड करें', 'Download report card')}
              </Button>
            )}
          </>
        )}
      </Page>
    </>
  );
}
