import { AssistantCursorOverlay } from './AssistantCursorOverlay';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowUp, X, Mic, Square, MessageSquarePlus, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePrincipalAssistant } from '../hooks/usePrincipalAssistant';
import { useVoice, type VoiceLang } from '../hooks/useVoice';
import { spokenSummary } from '../lib/speech';
import { ChatMessage } from './ChatMessage';
import { PLAN_SUGGESTIONS } from '@/features/academic-plan/assistant/usePlanAssistant';
import { SiriMiniOrb } from '@/features/companion/CompanionBuddy';
import { useMobileFloatingPanelStyle } from '@/hooks/useMobileViewport';

const SUGGESTIONS = [
  "Today's attendance",
  'Substitutes today',
  'Open leave requests',
  'Absent students today',
  'Fee collection summary',
  'School timetable',
  'What are my tasks?',
];

const SUGGESTIONS_HI = [
  'आज की उपस्थिति',
  'आज के सब्स्टीट्यूट',
  'छुट्टी के अनुरोध खोलो',
  'आज कितने छात्र अनुपस्थित हैं?',
  'फीस का सारांश',
  'टाइमटेबल दिखाओ',
  'मेरे आज के काम',
];

const STORAGE_SPEAK = 'principalAssistant.speakReplies';
const STORAGE_LANG = 'principalAssistant.voiceLang';

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable — preference just won't persist */
  }
}

export const PrincipalAssistantWidget = () => {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const mobileStyle = useMobileFloatingPanelStyle(open, 540);

  useEffect(() => {
    const onToggle = () => setOpen((v) => !v);
    window.addEventListener('schoolos:toggle-assistant', onToggle);
    return () => window.removeEventListener('schoolos:toggle-assistant', onToggle);
  }, []);
  const [input, setInput] = useState('');
  const [speakReplies, setSpeakReplies] = useState(() => readStored(STORAGE_SPEAK) === '1');
  const [lang, setLang] = useState<VoiceLang>(() => (readStored(STORAGE_LANG) === 'hi-IN' ? 'hi-IN' : 'en-IN'));
  const scrollRef = useRef<HTMLDivElement>(null);

  const voiceSentRef = useRef(false);
  const speakRef = useRef<(text: string) => void>(() => {});
  const sendRef = useRef<(text: string) => void>(() => {});

  const onAssistantText = useCallback(
    (text: string) => {
      if (voiceSentRef.current || speakReplies) speakRef.current(spokenSummary(text));
      // The mic listens next in the language just spoken, so nobody has to press the EN / हिं button to switch.
      if (voiceSentRef.current) setLang(/[ऀ-ॿ]/.test(text) ? 'hi-IN' : 'en-IN');
      voiceSentRef.current = false;
    },
    [speakReplies],
  );

  const {
    messages, sendMessage, regenerate, onEditField, onApprove, onCancel, isLoading, stop, error, retry,
    planActive, planControls, addPlanReply, newChat, isExecuting,
  } = usePrincipalAssistant({ onAssistantText });

  const [loadingPhase, setLoadingPhase] = useState<'Thinking…' | 'Getting there…'>('Thinking…');

  useEffect(() => {
    if (!isLoading) {
      setLoadingPhase('Thinking…');
      return;
    }
    const timer = window.setTimeout(() => setLoadingPhase('Getting there…'), 1100);
    return () => window.clearTimeout(timer);
  }, [isLoading]);

  const voice = useVoice({
    lang,
    onFinalTranscript: (text) => {
      voiceSentRef.current = true;
      sendRef.current(text);
    },
  });
  speakRef.current = voice.speak;
  // Someone who asked by voice may not be looking at the screen: say when there is no answer, too.
  useEffect(() => {
    if (!error || !voiceSentRef.current) return;
    voiceSentRef.current = false;
    speakRef.current(error);
  }, [error]);
  const emptyRef = useRef(true);
  emptyRef.current = messages.length === 0;

  const send = useCallback(
    (text?: string) => {
      const value = (text ?? input).trim();
      if (!value || isLoading) return;
      if (text === undefined) voiceSentRef.current = false;
      sendMessage(value);
      setInput('');
    },
    [input, isLoading, sendMessage],
  );
  sendRef.current = send;

  useEffect(() => {
    const box = scrollRef.current;
    if (!open || !box) return;
    // A report card is taller than the chat: start at its name and percentage, not at its foot.
    const last = messages[messages.length - 1];
    const card = last?.type === 'text' && last.reportCard && !isLoading ? box.querySelector(`[data-message="${last.id}"]`) : null;
    const top = card ? box.scrollTop + card.getBoundingClientRect().top - box.getBoundingClientRect().top - 12 : box.scrollHeight;
    box.scrollTo({ top, behavior: 'smooth' });
  }, [open, messages, isLoading, voice.interim]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    // Once a conversation exists the assistant stays open until the user closes it (X, Escape,
    // or the orb) — clicking elsewhere must not dismiss it mid-task. While it is still empty
    // (e.g. opened by a stray tap) a tap outside simply dismisses it.
    const onPointerDown = (e: PointerEvent) => {
      if (!emptyRef.current) return;
      const target = e.target as Element | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || target.closest('[data-siri-orb="true"]')) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      voice.cancelListening();
      voice.cancelSpeech();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggleSpeak = () => {
    const next = !speakReplies;
    setSpeakReplies(next);
    writeStored(STORAGE_SPEAK, next ? '1' : '0');
    if (!next) voice.cancelSpeech();
  };
  const toggleLang = () => {
    const next: VoiceLang = lang === 'en-IN' ? 'hi-IN' : 'en-IN';
    setLang(next);
    writeStored(STORAGE_LANG, next);
  };
  const onMic = () => (voice.listening ? voice.stopListening() : voice.startListening());
  const onNewChat = () => {
    voice.cancelListening();
    voice.cancelSpeech();
    voiceSentRef.current = false;
    setInput('');
    newChat();
  };

  const headerBtn =
    'h-7 min-w-7 px-2 rounded-full text-[#55607A] hover:text-[#1B2A4E] hover:bg-[#F5F1E8] flex items-center justify-center cursor-pointer text-[11px] font-semibold transition-colors';

  return (
    <>
      <AssistantCursorOverlay />
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-labelledby={titleId}
          style={mobileStyle}
          className={cn(
            // Thinner, taller chatbox anchored below the topbar AI launcher.
            'fixed top-[58px] md:top-[82px] right-3 sm:right-6 z-50 w-[336px] max-w-[calc(100vw-24px)] h-[min(72dvh,540px)] sm:h-[540px] max-h-[calc(100dvh-100px)] rounded-[22px] border border-[#E8E2D6] bg-white shadow-[0_14px_42px_rgba(27,42,78,0.18)] flex flex-col font-[\'DM_Sans\',\'Plus_Jakarta_Sans\',sans-serif]',
          )}
        >
          <div className="flex-1 min-h-0 bg-white rounded-[20px] flex flex-col overflow-hidden">
          {/* Minimalist White Header */}
          <div className="px-4 py-3 bg-white border-b border-[#EFEAE0] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <SiriMiniOrb />
              <div className="min-w-0">
                <h2 id={titleId} className="text-[14px] font-semibold text-[#1B2A4E] tracking-tight m-0 leading-tight">
                  Assistant
                </h2>
                <p className="m-0 text-[11px] text-[#8A93A8] leading-tight">School Operations Assistant</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {voice.supported && (
                <button
                  type="button"
                  onClick={toggleLang}
                  className={cn(headerBtn, 'border border-[#E8E2D6] bg-[#FBF8F3]')}
                  aria-label="Switch voice language"
                >
                  {lang === 'en-IN' ? 'EN' : 'हिं'}
                </button>
              )}
              {voice.ttsSupported && (
                <button
                  type="button"
                  onClick={toggleSpeak}
                  className={headerBtn}
                  aria-pressed={speakReplies}
                  aria-label="Spoken replies"
                >
                  {speakReplies ? <Volume2 className="w-3.5 h-3.5 text-[#1B2A4E]" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
              )}
              {/* Always shown: the server can still remember a topic after the screen was reloaded. */}
              <button
                type="button"
                onClick={onNewChat}
                disabled={isLoading || isExecuting}
                className={cn(headerBtn, 'disabled:opacity-40 disabled:cursor-default')}
                aria-label="New chat"
                title="New chat"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
                className="h-7 w-7 rounded-full text-[#55607A] hover:text-[#1B2A4E] hover:bg-[#F5F1E8] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Minimalist Chat Stream */}
          <div ref={scrollRef} className="p-4 flex-1 overflow-y-auto space-y-3 min-h-0 bg-[#FBF8F3]/60">
            {messages.length === 0 && (
              <div className="space-y-3 pt-1">
                <p className="text-[13px] text-[#55607A] m-0 leading-relaxed">
                  {planActive
                    ? lang === 'hi-IN'
                      ? 'प्लान में क्या बदलना है, बोलिए या लिखिए। सेव करने से पहले मैं आपसे पूछूँगा।'
                      : "Tell me what to change in a teaching plan, by voice or text. I'll ask before saving."
                    : lang === 'hi-IN'
                      ? 'कुछ भी पूछिए, स्क्रीन खोलिए या शेड्यूल कीजिए।'
                      : 'Ask a question, jump to any screen, or schedule an update.'}
                </p>
                <div className="flex gap-1.5 overflow-x-auto sm:flex-wrap sm:overflow-visible -mx-4 px-4 sm:mx-0 sm:px-0 pb-1 [scrollbar-width:none]">
                  {(planActive ? PLAN_SUGGESTIONS : lang === 'hi-IN' ? SUGGESTIONS_HI : SUGGESTIONS).map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={isLoading}
                      onClick={() => send(s)}
                      className="shrink-0 whitespace-nowrap px-3 py-1.5 rounded-full text-[12px] font-medium bg-white border border-[#E8E2D6] text-[#1B2A4E] hover:bg-[#F5F1E8] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, idx) => (
              <ChatMessage
                key={m.id}
                message={m}
                query={(() => {
                  const prev = messages[idx - 1];
                  return prev?.type === 'text' && prev.role === 'user' ? prev.content : undefined;
                })()}
                onSpeak={voice.ttsSupported && m.type === 'text' && m.role === 'assistant' ? voice.speak : undefined}
                onRegenerate={
                  !isLoading && idx === messages.length - 1 && m.type === 'text' && m.role === 'assistant' && idx > 0
                    ? regenerate
                    : undefined
                }
                onEditField={onEditField}
                onApprove={onApprove}
                onCancel={onCancel}
                onQuickReply={send}
                planControls={planControls}
                onPlanReply={(reply) => {
                  // A tapped button reads aloud only when spoken replies are on.
                  voiceSentRef.current = false;
                  addPlanReply(reply);
                }}
              />
            ))}
            {isLoading && (
              <div
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-2 rounded-2xl rounded-bl-[5px] bg-white border border-[#E8E2D6] px-3.5 py-2.5 text-[12px] text-[#55607A] shadow-[0_1px_3px_rgba(27,42,78,0.06)] animate-fade-in"
              >
                <span className="flex items-center gap-1" aria-hidden="true">
                  {[0, 150, 300].map((d) => (
                    <span
                      key={d}
                      className="w-1.5 h-1.5 rounded-full bg-[#254A9A]/70 animate-bounce"
                      style={{ animationDelay: `${d}ms`, animationDuration: '0.9s' }}
                    />
                  ))}
                </span>
                {loadingPhase}
              </div>
            )}
            {error && (
              <div role="alert" className="flex flex-wrap items-center gap-2 text-[12px] text-red-600">
                <span>{error}</span>
                {retry && (
                  <button
                    type="button"
                    onClick={retry}
                    className="min-h-[36px] rounded-full border border-[#E8E2D6] bg-white px-3 font-semibold text-[#1B2A4E] hover:bg-[#F5F1E8] cursor-pointer"
                  >
                    {/[ऀ-ॿ]/.test(error) ? 'फिर कोशिश करें' : 'Try again'}
                  </button>
                )}
              </div>
            )}
            {voice.voiceError && <p className="text-[12px] text-red-600 m-0">{voice.voiceError}</p>}
          </div>

          {/* Minimalist Pill Input with Accessible Mic & Sound Wave */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="p-3 bg-white border-t border-[#EFEAE0] shrink-0"
          >
            <div className="flex items-center gap-2 bg-[#FBF8F3] border border-[#E8E2D6] focus-within:bg-white rounded-full p-1.5 transition-colors shadow-[inset_0_1px_2px_rgba(27,42,78,0.04)]">
              {voice.supported && (
                <button
                  type="button"
                  onClick={onMic}
                  disabled={isLoading}
                  aria-label={voice.listening ? 'Stop listening' : 'Speak a command'}
                  aria-pressed={voice.listening}
                  className={cn(
                    'h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 transition-all',
                    voice.listening
                      ? 'w-12 bg-gradient-to-r from-[#254A9A] to-[#D9822B] text-white shadow-sm'
                      : 'w-10 bg-[#EEF1F8] text-[#1B2A4E] hover:bg-[#DCE4F5] active:scale-95',
                  )}
                >
                  {voice.listening ? (
                    <span className="inline-flex items-center justify-center gap-[3px]" aria-hidden="true">
                      <span className="mic-wave-bar" />
                      <span className="mic-wave-bar" />
                      <span className="mic-wave-bar" />
                      <span className="mic-wave-bar" />
                      <span className="mic-wave-bar" />
                    </span>
                  ) : (
                    <Mic className="w-5 h-5" strokeWidth={2} />
                  )}
                </button>
              )}
              <input
                type="text"
                autoFocus
                maxLength={1000}
                value={
                  voice.listening
                    ? voice.interim || (lang === 'hi-IN' ? 'सुन रहा हूँ…' : 'Listening…')
                    : isLoading
                      ? (lang === 'hi-IN' ? 'समझ रहा हूँ…' : 'Understanding…')
                      : input
                }
                onChange={(e) => setInput(e.target.value)}
                readOnly={voice.listening || isLoading}
                placeholder={
                  voice.listening
                    ? (lang === 'hi-IN' ? 'सुन रहा हूँ…' : 'Listening…')
                    : isLoading
                      ? (lang === 'hi-IN' ? 'समझ रहा हूँ…' : 'Understanding…')
                      : 'Message or tap mic…'
                }
                aria-label="Message the assistant"
                className={cn(
                  'flex-1 min-w-0 bg-transparent py-1.5 text-[13.5px] outline-none focus:outline-none focus:ring-0',
                  !voice.supported && 'pl-2.5',
                  voice.listening && !voice.interim
                    ? 'text-[#254A9A] font-medium animate-pulse'
                    : isLoading
                      ? 'text-[#55607A] font-medium animate-pulse'
                      : 'text-[#1B2A4E] placeholder:text-[#8A93A8]',
                )}
              />
              {isLoading ? (
                <button
                  type="button"
                  onClick={() => { voiceSentRef.current = false; stop(); }}
                  aria-label="Stop"
                  title="Stop"
                  className="w-9 h-9 rounded-full bg-red-500 text-white flex items-center justify-center shrink-0 cursor-pointer hover:bg-red-600 transition-colors"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim() || voice.listening}
                  aria-label="Send"
                  className={cn(
                    'w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors',
                    input.trim() && !voice.listening
                      ? 'bg-[#1B2A4E] hover:bg-[#15223E] text-white cursor-pointer'
                      : 'bg-[#E5E7EB] text-[#9CA3AF] cursor-default',
                  )}
                >
                  <ArrowUp className="w-4 h-4" strokeWidth={2.2} />
                </button>
              )}
            </div>
          </form>
          </div>
        </div>
      )}
    </>
  );
};
