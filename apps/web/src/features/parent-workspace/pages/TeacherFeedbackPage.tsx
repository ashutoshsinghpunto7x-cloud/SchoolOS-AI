import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { TEACHER_FEEDBACK_OPTIONS, TEACHER_FEEDBACK_QUESTIONS } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { teacherFeedbackApi } from '@/features/personality-evaluation/personality.shared';
import { Button, CARD, ChildPills, LoadError, Loading, NoChildren, Page, ScreenHeader } from '../components/ui';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { useParentLang } from '../lib/ParentLangContext';
import type { ChildSummary } from '../types';

const TEXTAREA = 'mt-2 w-full rounded-xl border border-[#B9C8E0] p-3 text-base';

function FeedbackForm({ child }: { child: ChildSummary }) {
  const qc = useQueryClient();
  const { lang, t } = useParentLang();
  const names = useNames();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [appreciation, setAppreciation] = useState('');
  const [suggestion, setSuggestion] = useState('');
  const submit = useMutation({
    mutationFn: () => teacherFeedbackApi.submit({
      childId: child._id,
      answers: Object.entries(answers).map(([questionId, value]) => ({ questionId, value })),
      appreciation: appreciation.trim() || undefined,
      suggestion: suggestion.trim() || undefined,
    }),
    onSuccess: () => {
      toast.success(t('धन्यवाद! आपकी राय मिल गई।', 'Thank you! We have your feedback.'));
      void qc.invalidateQueries({ queryKey: ['teacher-feedback-status', child._id] });
    },
    onError: () => toast.error(t('राय नहीं भेजी जा सकी। फिर कोशिश करें।', 'Could not send your feedback. Please try again.')),
  });
  const left = TEACHER_FEEDBACK_QUESTIONS.filter((q) => !answers[q.id]).length;

  return (
    <>
      <p className={cn(CARD, 'p-4 m-0 text-base')}>
        {t(
          `${names.first(child)} के टीचर के बारे में अपनी राय दें। प्रिंसिपल को सिर्फ़ सारांश और कक्षा दिखती है, आपका नाम नहीं।`,
          `Share what you think of ${names.first(child)}'s teachers. The principal sees only a summary and the class, never your name.`,
        )}
      </p>
      {TEACHER_FEEDBACK_QUESTIONS.map((q) => (
        <fieldset key={q.id} className={cn(CARD, 'm-0 p-4 min-w-0')}>
          <legend className="sr-only">{q[lang]}</legend>
          <p aria-hidden="true" className="text-base font-semibold m-0">{q[lang]}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {TEACHER_FEEDBACK_OPTIONS.map((o) => (
              <button key={o.id} type="button" aria-pressed={answers[q.id] === o.id} onClick={() => setAnswers((a) => ({ ...a, [q.id]: o.id }))}
                className={cn('min-h-[44px] px-4 rounded-full border text-[15px] font-medium', answers[q.id] === o.id ? 'bg-[#1B2A4E] border-[#1B2A4E] text-white' : 'bg-white border-[#B9C8E0]')}>
                {o[lang]}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      <label className={cn(CARD, 'block p-4 text-base font-semibold')}>
        {t('किसी टीचर की तारीफ़ (न लिखें तो भी चलेगा)', 'Praise for a teacher (optional)')}
        <textarea value={appreciation} onChange={(e) => setAppreciation(e.target.value)} maxLength={1000} rows={3} className={TEXTAREA} />
      </label>
      <label className={cn(CARD, 'block p-4 text-base font-semibold')}>
        {t('सुझाव (न लिखें तो भी चलेगा)', 'Suggestions (optional)')}
        <textarea value={suggestion} onChange={(e) => setSuggestion(e.target.value)} maxLength={1000} rows={3} className={TEXTAREA} />
      </label>
      <Button disabled={left > 0 || submit.isPending} onClick={() => submit.mutate()}>
        {submit.isPending && <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />}
        {t('राय भेजें', 'Send feedback')}
      </Button>
      {left > 0 && <p className="text-[15px] text-center text-[#55607A] m-0">{t(`${left} सवाल बाकी हैं`, left === 1 ? '1 question left' : `${left} questions left`)}</p>}
    </>
  );
}

/** Once per child per academic year. */
export function TeacherFeedbackPage() {
  const { data: workspace, activeChild, isLoading: loadingFamily } = useParentWorkspace();
  const { t } = useParentLang();
  const names = useNames();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['teacher-feedback-status', activeChild?._id],
    queryFn: () => teacherFeedbackApi.status(activeChild!._id),
    enabled: !!activeChild,
  });

  return (
    <>
      <ScreenHeader title={t('टीचर के बारे में राय', 'Feedback on teachers')} />
      <Page>
        {workspace && !activeChild && <NoChildren />}
        <ChildPills />
        {(loadingFamily || isLoading) && <Loading />}
        {isError && <LoadError onRetry={() => void refetch()} />}
        {data && activeChild && (data.submitted ? (
          <section className={cn(CARD, 'p-6 text-center')}>
            <CheckCircle2 className="w-12 h-12 text-[#16713F] mx-auto" aria-hidden="true" />
            <h2 className="text-lg font-semibold mt-2 mb-0">{t('आपकी राय मिल चुकी है', 'We have your feedback')}</h2>
            <p className="text-base text-[#55607A] mt-1 mb-0">
              {t(
                `${names.first(activeChild)} के लिए ${data.academicYear} की राय जमा है। अगली बार नए साल में दे सकेंगे।`,
                `Feedback for ${names.first(activeChild)} for ${data.academicYear} is in. You can give it again next school year.`,
              )}
            </p>
          </section>
        ) : <FeedbackForm key={activeChild._id} child={activeChild} />)}
      </Page>
    </>
  );
}
