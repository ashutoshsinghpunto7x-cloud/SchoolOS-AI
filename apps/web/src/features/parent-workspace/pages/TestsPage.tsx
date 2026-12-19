import { useNavigate } from 'react-router-dom';
import { hindiSchoolLabel, type ParentMockTestSummary } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useParentMockTests } from '@/features/mock-tests/hooks/useMockTests';
import { Button, CARD, ChildPills, LoadError, Loading, NoChildren, Notice, Page, ScreenHeader } from '../components/ui';
import { useParentWorkspace } from '../hooks/useParentWorkspace';
import { clock, todayIso, weekdayDate } from '../lib/parentDates';
import { useParentLang } from '../lib/ParentLangContext';

function canTake(test: ParentMockTestSummary): boolean {
  const lastStart = Math.min(new Date(test.scheduledStart).getTime() + test.durationMinutes * 60_000, new Date(test.scheduledEnd).getTime());
  return test.status === 'live' && !test.alreadyAttempted && Date.now() <= lastStart;
}

function TestCard({ test }: { test: ParentMockTestSummary }) {
  const navigate = useNavigate();
  const { lang, t } = useParentLang();
  const start = new Date(test.scheduledStart);
  const time = clock(start.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }), lang);
  const status = test.alreadyAttempted ? { text: t('दे दिया', 'Taken'), tone: 'bg-[#D2EFDB] text-[#14502C]' }
    : test.status === 'live' ? { text: t('चल रहा है', 'Live now'), tone: 'bg-[#FCE6B8] text-[#6B4300]' }
    : test.status === 'approved' ? { text: t('आने वाला', 'Coming up'), tone: 'bg-[#DCE6F8] text-[#1F4AA0]' }
    : { text: t('पूरा हुआ', 'Over'), tone: 'bg-[#E3E8F2] text-[#38435C]' };
  return (
    <article className={cn(CARD, 'p-4')}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg leading-snug font-semibold m-0">{test.title}</h2>
        <span className={cn('px-3 py-1 rounded-full text-sm font-semibold shrink-0', status.tone)}>{status.text}</span>
      </div>
      <p className="text-[15px] text-[#55607A] mt-1 mb-0">
        {[t(hindiSchoolLabel(test.subject) ?? test.subject, test.subject), t(`${test.questionCount} सवाल`, `${test.questionCount} questions`), t(`${test.totalMarks} नंबर`, `${test.totalMarks} marks`), t(`${test.durationMinutes} मिनट`, `${test.durationMinutes} minutes`)].join(', ')}
      </p>
      <p className="text-[15px] text-[#55607A] m-0">{weekdayDate(todayIso(start), lang)}, {time}</p>
      {canTake(test) && <Button className="mt-3" onClick={() => navigate(`/parent/tests/${test._id}/take`)}>{t('टेस्ट शुरू करें', 'Start test')}</Button>}
    </article>
  );
}

export function TestsPage() {
  const { data: workspace, activeChild, isLoading: loadingFamily } = useParentWorkspace();
  const { t } = useParentLang();
  const { data: tests, isLoading, isError, refetch } = useParentMockTests(activeChild?._id);
  return (
    <>
      <ScreenHeader title={t('अभ्यास टेस्ट', 'Practice tests')} />
      <Page>
        {workspace && !activeChild && <NoChildren />}
        <ChildPills />
        {(loadingFamily || isLoading) && <Loading />}
        {isError && <LoadError onRetry={() => void refetch()} />}
        {tests?.length === 0 && <div className={CARD}><Notice text={t('इस कक्षा का अभी कोई टेस्ट नहीं है।', 'No tests for this class yet.')} /></div>}
        {tests?.map((x) => <TestCard key={x._id} test={x} />)}
      </Page>
    </>
  );
}

export default TestsPage;
