import { ArrowRight } from 'lucide-react';
import type { StaffAnswer, StaffTurn } from './useStaffAssistant';

const chip =
  'inline-flex items-center gap-1 rounded-full border border-[#E8E2D6] dark:border-white/10 bg-white dark:bg-white/5 hover:bg-[#F5F1E8] dark:hover:bg-white/10 text-[#1B2A4E] dark:text-white text-[12.5px] font-semibold px-3 min-h-9 transition-colors cursor-pointer';

/** One answer: the text, the screens it points to, and the choices it offers. */
export function StaffAnswerView({ answer, onOpen, onPick }: { answer: StaffAnswer; onOpen: (path: string) => void; onPick: (text: string) => void }) {
  return (
    <div className="space-y-2">
      <p className="m-0 text-[13px] leading-relaxed whitespace-pre-line break-words text-[#1B2A4E] dark:text-white/85">{answer.text}</p>
      {(answer.screens?.length || answer.quickReplies?.length) ? (
        <div className="flex flex-wrap gap-1.5">
          {answer.screens?.map((s) => (
            <button key={s.path} type="button" onClick={() => onOpen(s.path)} className={chip}>
              Open {s.label} <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          ))}
          {answer.quickReplies?.map((q) => (
            <button key={q} type="button" onClick={() => onPick(q)} className={chip}>{q}</button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export const LookingUp = () => (
  <div role="status" className="inline-flex items-center gap-1.5 rounded-2xl bg-white dark:bg-white/5 border border-[#E8E2D6] dark:border-white/10 px-3.5 py-2 text-[12px] text-[#55607A] dark:text-white/70">
    <span className="w-1.5 h-1.5 rounded-full bg-[#1B2A4E]/60 dark:bg-white/60 animate-pulse" aria-hidden="true" />
    Looking that up…
  </div>
);

export function StaffChatLog({ turns, busy, onOpen, onPick }: { turns: StaffTurn[]; busy: boolean; onOpen: (path: string) => void; onPick: (text: string) => void }) {
  return (
    <div className="space-y-3" aria-live="polite">
      {turns.map((t) =>
        t.role === 'user' ? (
          <div key={t.id} className="flex justify-end">
            <p className="m-0 max-w-[85%] rounded-[16px] rounded-br-[4px] bg-[#1B2A4E] text-white text-[13px] leading-relaxed px-3.5 py-2 break-words">{t.text}</p>
          </div>
        ) : (
          <StaffAnswerView key={t.id} answer={t} onOpen={onOpen} onPick={onPick} />
        ),
      )}
      {busy && <LookingUp />}
    </div>
  );
}
