import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { TEACHER_FEEDBACK_OPTIONS } from '@schoolos/types';
import { teacherFeedbackApi } from '@/features/personality-evaluation/personality.shared';

/** Principal's view of the once-a-year parent feedback on teachers. Anonymous: class only. */
export function TeacherFeedbackSummaryPage() {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['teacher-feedback-summary'],
    queryFn: () => teacherFeedbackApi.summary(),
  });

  return (
    <div className="flex-1 w-full font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]">
      <div className="w-full max-w-[900px] mx-auto px-4 py-6 md:py-8 space-y-5">
        <div>
          <h1 className="text-2xl font-medium text-[#1B2A4E] m-0">Parent feedback on teachers</h1>
          <p className="text-sm text-[#55607A] mt-1">
            {data ? `Academic year ${data.academicYear} · ${data.responses} ${data.responses === 1 ? 'response' : 'responses'}` : 'Once a year, anonymous'}
          </p>
        </div>

        {isLoading && <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}
        {isError && <p className="text-sm text-red-600">{(error as Error).message}</p>}

        {data && data.responses === 0 && <p className="text-sm text-[#55607A] py-8 text-center">No feedback has been submitted yet this year.</p>}

        {data && data.responses > 0 && (
          <>
            <section className="bg-white border border-[#E8E2D6] rounded-[18px] p-5 space-y-4">
              {data.questions.map((q) => {
                const total = Object.values(q.counts).reduce((a, b) => a + b, 0);
                return (
                  <div key={q.questionId}>
                    <p className="text-sm font-semibold text-[#1B2A4E]">{q.en} <span className="text-xs text-gray-400 font-normal">· {q.hi}</span></p>
                    <div className="flex h-3 rounded-full overflow-hidden bg-gray-100 mt-2">
                      {TEACHER_FEEDBACK_OPTIONS.map((o, i) => {
                        const c = q.counts[o.id] ?? 0;
                        if (!c) return null;
                        const shades = ['#1B2A4E', '#3d5a99', '#8aa0cf', '#d9a45b', '#c97a5b'];
                        return <div key={o.id} title={`${o.en}: ${c}`} style={{ width: `${(c / total) * 100}%`, background: shades[i] }} />;
                      })}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-1.5 text-[11px] text-gray-500">
                      {TEACHER_FEEDBACK_OPTIONS.map((o) => <span key={o.id}>{o.en}: <b>{q.counts[o.id] ?? 0}</b></span>)}
                    </div>
                  </div>
                );
              })}
            </section>

            {data.comments.length > 0 && (
              <section className="bg-white border border-[#E8E2D6] rounded-[18px] p-5">
                <h2 className="text-base font-bold text-[#1B2A4E] mb-2">Comments</h2>
                <ul className="divide-y divide-[#E8E2D6]/70">
                  {data.comments.map((c, i) => (
                    <li key={i} className="py-3 space-y-1 text-sm">
                      <p className="text-xs text-gray-400">Class {c.className}-{c.section} · {new Date(c.submittedAt).toLocaleDateString('en-IN')}</p>
                      {c.appreciation && <p><span className="font-semibold text-emerald-700">Appreciation: </span>{c.appreciation}</p>}
                      {c.suggestion && <p><span className="font-semibold text-amber-700">Suggestion: </span>{c.suggestion}</p>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
