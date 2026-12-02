import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { TEACHER_FEEDBACK_OPTIONS, TEACHER_FEEDBACK_QUESTIONS } from '@schoolos/types';
import { ParentScreenHeader } from '../components/ParentScreenHeader';
import { useParentWorkspace } from '../hooks/useParentWorkspace';
import { firstName, teacherFeedbackApi, usePersonalityLang } from '@/features/personality-evaluation/personality.shared';
import { cn } from '@/lib/utils';

/** Parents give feedback about their child's teachers — once per child per academic year. */
export function TeacherFeedbackPage() {
  const qc = useQueryClient();
  const { data: workspace, activeChild, setActiveChildId } = useParentWorkspace();
  const [lang, setLang] = usePersonalityLang();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [appreciation, setAppreciation] = useState('');
  const [suggestion, setSuggestion] = useState('');

  const childId = activeChild?._id;
  const status = useQuery({
    queryKey: ['teacher-feedback-status', childId],
    queryFn: () => teacherFeedbackApi.status(childId!),
    enabled: Boolean(childId),
  });
  const submit = useMutation({
    mutationFn: () => teacherFeedbackApi.submit({
      childId: childId!,
      answers: Object.entries(answers).map(([questionId, value]) => ({ questionId, value })),
      appreciation: appreciation.trim() || undefined,
      suggestion: suggestion.trim() || undefined,
    }),
    onSuccess: () => {
      toast.success(lang === 'hi' ? 'धन्यवाद! आपकी प्रतिक्रिया मिल गई।' : 'Thank you! Your feedback is received.');
      void qc.invalidateQueries({ queryKey: ['teacher-feedback-status', childId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const complete = TEACHER_FEEDBACK_QUESTIONS.every((q) => answers[q.id]);
  const name = activeChild ? firstName(activeChild.name) : '';

  return (
    <div className="min-h-screen bg-[#FBF8F3]">
      <ParentScreenHeader
        title={lang === 'hi' ? 'शिक्षकों पर प्रतिक्रिया' : 'Feedback on teachers'}
        subtitle={lang === 'hi' ? 'साल में एक बार' : 'Once a year'}
        children={workspace?.children}
        activeChild={activeChild}
        onSelectChild={setActiveChildId}
      />
      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-6 space-y-4">
        <div className="flex justify-end">
          <div className="flex rounded-full border border-gray-200 bg-white p-0.5 text-xs font-semibold">
            {(['hi', 'en'] as const).map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)}
                className={cn('px-3 py-1 rounded-full', lang === l ? 'bg-[#1B2A4E] text-white' : 'text-gray-600')}>
                {l === 'hi' ? 'हिंदी' : 'English'}
              </button>
            ))}
          </div>
        </div>

        {status.isLoading && <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}

        {status.data?.submitted ? (
          <section className="rounded-2xl bg-white border border-emerald-100 shadow-sm p-6 text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <h2 className="text-lg font-bold text-gray-900 mt-2">{lang === 'hi' ? 'आपकी प्रतिक्रिया मिल चुकी है' : 'Feedback already given'}</h2>
            <p className="text-sm text-gray-500 mt-1">
              {lang === 'hi'
                ? `${name} के लिए शैक्षणिक वर्ष ${status.data.academicYear} की प्रतिक्रिया जमा हो चुकी है। अगला अवसर अगले वर्ष मिलेगा।`
                : `Feedback for ${name} for ${status.data.academicYear} is submitted. The next chance opens next academic year.`}
            </p>
          </section>
        ) : status.data && (
          <>
            <p className="text-sm text-gray-600 bg-white rounded-2xl border border-gray-100 p-4">
              {lang === 'hi'
                ? `${name} के शिक्षकों के बारे में अपनी राय दें। आपकी प्रतिक्रिया गोपनीय रहती है — प्रधानाचार्य को सिर्फ़ सारांश और कक्षा दिखती है, आपका नाम नहीं।`
                : `Share your view about ${name}'s teachers. It stays confidential — the principal sees only the summary and class, never your name.`}
            </p>
            {TEACHER_FEEDBACK_QUESTIONS.map((q, i) => (
              <article key={q.id} className="rounded-2xl bg-white border border-gray-100 shadow-sm p-4">
                <h3 className="text-sm font-semibold text-gray-900"><span className="text-gray-300 mr-2">{String(i + 1).padStart(2, '0')}</span>{lang === 'hi' ? q.hi : q.en}</h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  {TEACHER_FEEDBACK_OPTIONS.map((o) => (
                    <button key={o.id} type="button" aria-pressed={answers[q.id] === o.id}
                      onClick={() => setAnswers((a) => ({ ...a, [q.id]: o.id }))}
                      className={cn('px-3 py-2 rounded-xl border text-sm font-medium',
                        answers[q.id] === o.id ? 'bg-[#1B2A4E] text-white border-transparent' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50')}>
                      {o[lang]}
                    </button>
                  ))}
                </div>
              </article>
            ))}
            <label className="block rounded-2xl bg-white border border-gray-100 shadow-sm p-4">
              <span className="text-sm font-semibold text-gray-900">{lang === 'hi' ? 'किसी शिक्षक की सराहना (वैकल्पिक)' : 'Appreciation for a teacher (optional)'}</span>
              <textarea value={appreciation} onChange={(e) => setAppreciation(e.target.value)} maxLength={1000} rows={3}
                className="mt-2 w-full rounded-xl border border-gray-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B2A4E]/20" />
            </label>
            <label className="block rounded-2xl bg-white border border-gray-100 shadow-sm p-4">
              <span className="text-sm font-semibold text-gray-900">{lang === 'hi' ? 'सुझाव (वैकल्पिक)' : 'Suggestions (optional)'}</span>
              <textarea value={suggestion} onChange={(e) => setSuggestion(e.target.value)} maxLength={1000} rows={3}
                className="mt-2 w-full rounded-xl border border-gray-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B2A4E]/20" />
            </label>
            <button type="button" disabled={!complete || submit.isPending} onClick={() => submit.mutate()}
              className="w-full h-12 rounded-xl bg-[#1B2A4E] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40">
              {submit.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              {lang === 'hi' ? 'प्रतिक्रिया जमा करें' : 'Submit feedback'}
            </button>
            {!complete && <p className="text-xs text-center text-gray-400">{lang === 'hi' ? 'सभी प्रश्नों का उत्तर दें' : 'Please answer every question'}</p>}
          </>
        )}
      </main>
    </div>
  );
}
