import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CheckCircle2, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useParentWorkspace } from '../hooks/useParentWorkspace';
import { Button, CARD, Loading, Notice, Page, ScreenHeader } from '../components/ui';
import { useParentLang } from '../lib/ParentLangContext';
import { useMockTestForTaking, useSubmitMockTest } from '@/features/mock-tests/hooks/useMockTests';
import type { SubmitMockTestResult } from '@schoolos/types';

function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function TakeTestPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { activeChild, isLoading: workspaceLoading } = useParentWorkspace();

  const { t } = useParentLang();
  const { data, isLoading, isError } = useMockTestForTaking(id, activeChild?._id);
  const submit = useSubmitMockTest();

  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [current, setCurrent] = useState(0);
  const [result, setResult] = useState<SubmitMockTestResult | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const submittedRef = useRef(false);

  useEffect(() => {
    if (data?.test) setSecondsLeft(data.test.durationMinutes * 60);
  }, [data?.test.durationMinutes]);

  const handleSubmit = useMemo(
    () => async (auto: boolean) => {
      if (!id || !activeChild || submittedRef.current) return;
      submittedRef.current = true;
      try {
        const payload = {
          childId: activeChild._id,
          answers: Object.entries(answers).map(([questionId, selectedOptionIndex]) => ({ questionId, selectedOptionIndex })),
        };
        const res = await submit.mutateAsync({ id, payload });
        setResult(res);
        if (auto) toast.info(t('समय पूरा हुआ। टेस्ट अपने आप जमा हो गया।', 'Time is up. The test was handed in by itself.'));
      } catch {
        submittedRef.current = false;
        toast.error(t('टेस्ट जमा नहीं हुआ। फिर कोशिश करें।', 'The test was not handed in. Please try again.'));
      }
    },
    [id, activeChild, answers, submit, t],
  );

  useEffect(() => {
    if (secondsLeft === null || result) return;
    if (secondsLeft <= 0) {
      void handleSubmit(true);
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((s) => (s !== null ? s - 1 : s)), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft, result, handleSubmit]);

  if (workspaceLoading || isLoading) return <Page><Loading rows={3} /></Page>;

  const back = <Button tone="light" onClick={() => navigate('/parent/tests', { replace: true })}>{t('टेस्ट की सूची', 'All tests')}</Button>;

  if (isError || !data) {
    return (
      <>
        <ScreenHeader title={t('अभ्यास टेस्ट', 'Practice test')} backTo="/parent/tests" />
        <Page>
          <div className={CARD}><Notice text={t('यह टेस्ट अभी खुला नहीं है।', 'This test is not open right now.')} /></div>
          {back}
        </Page>
      </>
    );
  }

  if (result) {
    return (
      <Page className="pt-12">
        <section className={cn(CARD, 'p-6 text-center')}>
          <CheckCircle2 className="w-14 h-14 text-[#16713F] mx-auto" aria-hidden="true" />
          <h1 className="text-lg font-semibold mt-3 mb-0">{t('टेस्ट जमा हो गया', 'Test handed in')}</h1>
          <p className="text-[36px] font-semibold m-0 tabular-nums">{result.score} / {result.totalMarks}</p>
          <p className="text-base text-[#55607A] m-0">
            {t(`${result.totalQuestions} में से ${result.correctCount} सही`, `${result.correctCount} of ${result.totalQuestions} correct`)}
          </p>
          {result.mode === 'ranked' && result.rank && <p className="text-base font-semibold mt-2 mb-0">{t(`स्थान: ${result.rank}`, `Rank: ${result.rank}`)}</p>}
        </section>
        {back}
      </Page>
    );
  }

  const { test, questions } = data;
  const question = questions[current];
  const answered = Object.keys(answers).length;
  const isLast = current === questions.length - 1;
  const hurry = secondsLeft !== null && secondsLeft <= 60;

  return (
    <>
      <header className="sticky top-0 z-20 bg-[#FDF8F0] border-b border-[#EFE7D8]">
        <div className="max-w-[520px] mx-auto min-h-16 px-4 py-2 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base font-semibold truncate m-0">{test.title}</h1>
            <p className="text-[15px] text-[#55607A] m-0">{t(`सवाल ${current + 1}, कुल ${questions.length}`, `Question ${current + 1} of ${questions.length}`)}</p>
          </div>
          <p role="timer" aria-label={t('बचा हुआ समय', 'Time left')} className={cn('flex items-center gap-1.5 text-lg font-semibold tabular-nums shrink-0 m-0', hurry && 'text-[#B3261E]')}>
            <Clock className="w-5 h-5" aria-hidden="true" /> {secondsLeft !== null ? formatClock(secondsLeft) : '--:--'}
          </p>
        </div>
      </header>
      <Page className="pb-8">
        <section className={cn(CARD, 'p-4')}>
          <p className="text-lg leading-snug font-semibold m-0">{question.questionText}</p>
          <div className="mt-4 space-y-2.5">
            {question.options.map((option, i) => {
              const on = answers[question._id] === i;
              return (
                <button key={i} type="button" aria-pressed={on} onClick={() => setAnswers((prev) => ({ ...prev, [question._id]: i }))}
                  className={cn('w-full min-h-[52px] px-4 py-3 rounded-2xl border text-left text-base', on ? 'bg-[#1B2A4E] border-[#1B2A4E] text-white font-semibold' : 'bg-white border-[#B9C8E0]')}>
                  {String.fromCharCode(65 + i)}. {option}
                </button>
              );
            })}
          </div>
        </section>
        <p className="text-[15px] text-center text-[#55607A] m-0">{t(`${questions.length} में से ${answered} के जवाब दिए`, `${answered} of ${questions.length} answered`)}</p>
        <div className="grid grid-cols-2 gap-3">
          <Button tone="light" disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}>{t('पिछला', 'Back')}</Button>
          {isLast
            ? <Button tone="orange" disabled={submit.isPending} onClick={() => void handleSubmit(false)}>{submit.isPending ? t('रुकिए…', 'Please wait…') : t('जमा करें', 'Hand in')}</Button>
            : <Button onClick={() => setCurrent((c) => c + 1)}>{t('अगला', 'Next')}</Button>}
        </div>
      </Page>
    </>
  );
}

export default TakeTestPage;
