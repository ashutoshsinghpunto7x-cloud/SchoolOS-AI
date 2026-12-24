import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { CARD } from './ui';
import type { AcademicsBundle, ExamResult, ExamSubjectResult } from '../types';

/** Picks the text for the reader's language, Hindi first. */
type Say = (hi: string, en: string) => string;
interface CardChild { grade: string; rollNumber?: string }

function SubjectBar({ s, t }: { s: ExamSubjectResult; t: Say }) {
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

function ExamCard({ exam, child, showName, t }: { exam: ExamResult; child: CardChild; showName: boolean; t: Say }) {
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
      <ul className="m-0 p-0 list-none">{exam.subjects.map((s) => <SubjectBar key={s.subject} s={s} t={t} />)}</ul>
    </section>
  );
}

/** One child's results, exam by exam. Parents see it on their report card screen; the staff
 *  assistant shows the same card in the chat. */
export function ExamResults({ data, child, t, empty }: { data: AcademicsBundle; child: CardChild; t: Say; empty?: ReactNode }) {
  const [tab, setTab] = useState<string | null>(null);
  const thisYear = data.exams.filter((e) => e.year >= data.currentYear);
  const before = data.exams.filter((e) => e.year === data.currentYear - 1);
  const tabs = [
    ...thisYear.map((e) => ({ id: e.examId, label: t(e.examNameHi, e.examName) })),
    ...(before.length ? [{ id: 'last-year', label: t('पिछला साल', 'Last year') }] : []),
  ];
  const open = tabs.find((x) => x.id === tab)?.id ?? tabs[0]?.id;
  const shown = open === 'last-year' ? before : thisYear.filter((e) => e.examId === open);

  if (tabs.length === 0) return <>{empty}</>;
  return (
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
      {shown.map((e) => <ExamCard key={e.examId} exam={e} child={child} showName={open === 'last-year' || tabs.length === 1} t={t} />)}
    </>
  );
}
