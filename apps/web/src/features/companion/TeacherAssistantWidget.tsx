import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, X, ChevronDown, ArrowRight, Phone, Mic, Square, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SiriMiniOrb } from './CompanionBuddy';
import { FAQ_CATEGORIES, TEACHER_FAQ, exactFaq, searchFaq, type FaqItem } from './teacherFaq';
import { asksHow, saysOnly, wantsAnAnswer } from './askIntent';
import { useStaffAssistant, type StaffAnswer } from './useStaffAssistant';
import { LookingUp, StaffAnswerView } from './StaffAnswerView';
import { SUPPORT_PHONE } from '@/lib/support';
import { useVoice, type VoiceLang } from '@/features/principal-assistant/hooks/useVoice';
import { PlanReplyCard } from '@/features/academic-plan/assistant/PlanReplyCard';
import {
  usePlanAssistant, spokenPlanReply, PLAN_SUGGESTIONS, type PlanReply,
} from '@/features/academic-plan/assistant/usePlanAssistant';
import { useTeacherWorkspace } from '@/features/teacher-workspace/hooks/useTeacherWorkspace';
import { useMyLeaveRequests } from '@/features/leave-requests/hooks/useLeaveRequests';
import { useMobileFloatingPanelStyle } from '@/hooks/useMobileViewport';

type Turn = { id: number; role: 'user' | 'assistant'; text: string; items?: FaqItem[]; plan?: PlanReply; answer?: StaffAnswer };

const STORAGE_SPEAK = 'teacherAssistant.speakReplies';
const STORAGE_LANG = 'teacherAssistant.voiceLang';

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

const SUGGESTIONS = [
  'Mark attendance',
  'Enter exam marks',
  'Create question paper',
  'View my timetable',
];

function FaqCard({ item, onOpen }: { item: FaqItem; onOpen: (path: string) => void }) {
  return (
    <div className="rounded-2xl bg-white border border-[#E8E2D6] p-3">
      <p className="m-0 text-[13px] font-semibold text-[#1B2A4E]">{item.question}</p>
      <p className="m-0 mt-1 text-[12.5px] leading-relaxed text-[#55607A]">{item.answer}</p>
      {item.path && (
        <button
          type="button"
          onClick={() => onOpen(item.path!)}
          className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-[#FBF8F3] hover:bg-[#EFEAE0] border border-[#E8E2D6] text-[#1B2A4E] text-[12px] font-semibold px-3 py-1 transition-colors cursor-pointer"
        >
          Open {item.pathLabel ?? 'page'} <ArrowRight className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

const TEACHER_NAV_SHORTCUTS: Array<{ pattern: RegExp; path: string; label: string }> = [
  { pattern: /\b(open|go\s+to|show)\s+(?:my\s+)?attendance\b|^attendance$/i, path: '/teacher/attendance', label: 'Attendance' },
  { pattern: /\b(open|go\s+to|show)\s+(?:my\s+)?timetable\b|^timetable$/i, path: '/teacher/timetable', label: 'My Timetable' },
  { pattern: /\b(open|go\s+to|show)\s+(?:exam\s+)?marks\b|^(?:enter\s+)?(?:exam\s+)?marks$/i, path: '/teacher/marks', label: 'Marks Entry' },
  { pattern: /\b(open|go\s+to|show)\s+(?:my\s+)?classes\b/i, path: '/teacher/classes', label: 'My Classes' },
  { pattern: /\b(open|go\s+to|show)\s+(?:academic\s+plan|syllabus|planner)\b/i, path: '/teacher/academic-plan', label: 'Academic Plan' },
  { pattern: /\b(open|go\s+to|show)\s+worksheets?\b/i, path: '/teacher/worksheet-generator', label: 'Worksheet Generator' },
  { pattern: /\b(open|go\s+to|show|create)\s+(?:question\s+bank|question\s+paper)\b/i, path: '/teacher/question-bank', label: 'Question Bank' },
  { pattern: /\b(open|go\s+to|show)\s+(?:homework|updates)\b/i, path: '/teacher/updates', label: 'Homework & Updates' },
  { pattern: /\b(open|go\s+to|show)\s+messages\b/i, path: '/messages', label: 'Messages' },
  { pattern: /\b(open|go\s+to|show)\s+calendar\b/i, path: '/calendar', label: 'Calendar' },
];

const PLAN_QUERY_HINT =
  /\b(plan\w*|lesson\w*|syllabus|chapter\w*|topic\w*|this\s+week|next\s+week|tomorrow|homework|class[\s-]?work|teach\w*|mark\s+.*(?:done|complete)|postpone|move\s+.*lesson|swap)\b|पाठ|अध्याय|सिलेबस|योजना/i;

function answerTeacherWorkspaceDb(
  q: string,
  ws: ReturnType<typeof useTeacherWorkspace>['data'],
  myLeaves: ReturnType<typeof useMyLeaveRequests>['data'],
): { text: string; items?: FaqItem[] } | null {
  for (const nav of TEACHER_NAV_SHORTCUTS) {
    if (saysOnly(q, nav.pattern)) {
      return {
        text: `You can open ${nav.label} directly below:`,
        items: [{ id: `nav-${nav.path}`, category: 'Quick Action', question: nav.label, answer: `Tap below to open ${nav.label}.`, keywords: [], path: nav.path, pathLabel: nav.label }],
      };
    }
  }

  if (saysOnly(q, /\b(my\s+leaves?|leave\s+requests?|pending\s+leaves?|chh?utti)\b/i) && myLeaves) {
    if (!myLeaves.length) return { text: 'You have no leave requests on record.' };
    const pending = myLeaves.filter((l) => l.status === 'pending').length;
    const approved = myLeaves.filter((l) => l.status === 'approved').length;
    return {
      text: `You have ${myLeaves.length} leave ${myLeaves.length === 1 ? 'request' : 'requests'} (${approved} approved, ${pending} pending).`,
    };
  }

  if (!ws) return null;

  if (saysOnly(q, /\b(next\s+period|current\s+period|next\s+class|abhi\s+kaun\s+si\s+class)\b/i)) {
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return (h || 0) * 60 + (m || 0); };
    const current = ws.todayClasses.find((c) => nowMin >= toMin(c.startTime) && nowMin < toMin(c.endTime));
    if (current) {
      return {
        text: `Your current period is ${current.subjectName} with Class ${current.class}–${current.section} (${current.startTime}–${current.endTime}).`,
      };
    }
    const next = [...ws.todayClasses]
      .filter((c) => toMin(c.startTime) > nowMin)
      .sort((a, b) => toMin(a.startTime) - toMin(b.startTime))[0];
    if (next) {
      return {
        text: `Your next period is ${next.subjectName} with Class ${next.class}–${next.section} at ${next.startTime}.`,
      };
    }
    return { text: 'You have no remaining periods scheduled for today.' };
  }

  if (saysOnly(q, /\b(classes?\s+today|today'?s\s+(?:classes|schedule|timetable|periods)|my\s+timetable\s+today|aaj\s+(?:ki\s+)?(?:class|classes|timetable))\b/i)) {
    if (!ws.todayClasses.length) {
      return { text: 'You have 0 classes scheduled for today.' };
    }
    const lines = ws.todayClasses.map(
      (c) => `• ${c.startTime}–${c.endTime}: ${c.subjectName} (Class ${c.class}–${c.section})`,
    );
    return {
      text: `You have ${ws.todayClasses.length} ${ws.todayClasses.length === 1 ? 'class' : 'classes'} today:\n${lines.join('\n')}`,
      items: [{ id: 'db-tt', category: 'Timetable', question: 'Open full timetable', answer: 'View your full weekly schedule.', keywords: [], path: '/teacher/timetable', pathLabel: 'My Timetable' }],
    };
  }

  if (saysOnly(q, /\b(my\s+classes|assigned\s+classes|which\s+classes\s+do\s+i\s+teach|kitni\s+classes)\b/i)) {
    const classSet = new Set<string>();
    for (const d of ws.weekSchedule) {
      for (const e of d.entries) classSet.add(`Class ${e.class}–${e.section} (${e.subjectName})`);
    }
    const list = [...classSet];
    return {
      text: list.length
        ? `You teach ${list.length} class-subject ${list.length === 1 ? 'group' : 'groups'}:\n• ${list.join('\n• ')}`
        : 'No classes are currently assigned to your timetable.',
      items: [{ id: 'db-cls', category: 'Classes', question: 'Open My Classes', answer: 'View class rosters and details.', keywords: [], path: '/teacher/classes', pathLabel: 'My Classes' }],
    };
  }

  return null;
}

export const TeacherAssistantWidget = () => {
  const navigate = useNavigate();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const { data: workspace } = useTeacherWorkspace();
  const { data: myLeaves } = useMyLeaveRequests();

  const [open, setOpen] = useState(false);
  const mobileStyle = useMobileFloatingPanelStyle(open, 540);

  useEffect(() => {
    const onToggle = () => setOpen((v) => !v);
    window.addEventListener('schoolos:toggle-assistant', onToggle);
    return () => window.removeEventListener('schoolos:toggle-assistant', onToggle);
  }, []);
  const [view, setView] = useState<'chat' | 'faq'>('chat');
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [openFaq, setOpenFaq] = useState<string | null>(null);
  const nextId = useRef(1);
  const scrollRef = useRef<HTMLDivElement>(null);

  const [speakReplies, setSpeakReplies] = useState(() => readStored(STORAGE_SPEAK) === '1');
  const [lang, setLang] = useState<VoiceLang>(() => (readStored(STORAGE_LANG) === 'hi-IN' ? 'hi-IN' : 'en-IN'));
  const voiceSentRef = useRef(false);
  const askRef = useRef<(text: string) => void>(() => {});

  const plan = usePlanAssistant();
  const assistant = useStaffAssistant();
  const busy = plan.busy || assistant.busy;
  const planControls = { statuses: plan.statuses, apply: plan.apply, cancel: plan.cancel };

  const voice = useVoice({
    lang,
    onFinalTranscript: (text) => {
      voiceSentRef.current = true;
      askRef.current(text);
    },
  });

  useEffect(() => {
    if (open) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [open, turns, view, busy]);

  useEffect(() => {
    if (!open) {
      voice.stopListening();
      voice.cancelSpeech();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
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

  const addTurn = useCallback((turn: Omit<Turn, 'id'>) => {
    const id = nextId.current++;
    setTurns((t) => [...t, { ...turn, id }]);
  }, []);

  const addPlanReply = (reply: PlanReply, spoken: boolean) => {
    addTurn({ role: 'assistant', text: reply.text, plan: reply });
    if (spoken || speakReplies) voice.speak(spokenPlanReply(reply));
  };

  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const spoken = voiceSentRef.current;
    voiceSentRef.current = false;
    setView('chat');
    setInput('');
    addTurn({ role: 'user', text: q });

    // 1. Fast zero-LLM database & navigation answers from live TeacherWorkspace data
    const liveAnswer = answerTeacherWorkspaceDb(q, workspace, myLeaves);
    if (liveAnswer) {
      addTurn({ role: 'assistant', text: liveAnswer.text, items: liveAnswer.items });
      assistant.note(q, liveAnswer.text);
      if (spoken || speakReplies) voice.speak(liveAnswer.text);
      return;
    }

    // 2. Built-in guides, only for a request they cover completely ("Mark attendance", "How do I add homework?")
    const guide = exactFaq(q) ?? (asksHow(q) ? searchFaq(q, 1)[0] : undefined);
    if (guide) {
      addTurn({ role: 'assistant', text: guide.answer, items: [guide] });
      assistant.note(q, guide.answer);
      if (spoken || speakReplies) voice.speak(guide.answer);
      return;
    }

    // 3. Academic Plan requests. A question about something else goes straight to the assistant.
    if (PLAN_QUERY_HINT.test(q) || (plan.active && !wantsAnAnswer(q))) {
      const reply = await plan.handle(q);
      if (reply) {
        addPlanReply(reply, spoken);
        assistant.note(q, reply.text);
        return;
      }
    }

    // 4. Everything else: the assistant looks it up in the records this login may see
    const answer = await assistant.ask(q);
    if (!answer) return;
    const items = answer.failed ? searchFaq(q) : [];
    addTurn({ role: 'assistant', text: answer.text, answer, items });
    if (spoken || speakReplies) voice.speak(answer.text);
  };
  askRef.current = ask;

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

  const headerBtn =
    'h-7 min-w-7 px-2 rounded-full text-[#55607A] dark:text-white/70 hover:text-[#1B2A4E] hover:bg-[#F5F1E8] dark:hover:bg-white/10 flex items-center justify-center cursor-pointer text-[11px] font-semibold transition-colors';

  const go = (path: string) => {
    setOpen(false);
    navigate(path);
  };

  return (
    <>
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-labelledby={titleId}
          style={mobileStyle}
          className={cn(
            'fixed top-[58px] md:top-[82px] right-3 sm:right-6 z-50 w-[336px] max-w-[calc(100vw-24px)] h-[min(72dvh,540px)] sm:h-[540px] max-h-[calc(100dvh-100px)] rounded-[22px] border border-[#E8E2D6] dark:border-white/10 bg-white dark:bg-[#141722] shadow-[0_14px_42px_rgba(27,42,78,0.18)] flex flex-col font-[\'DM_Sans\',\'Plus_Jakarta_Sans\',sans-serif]',
          )}
        >
          <div className="flex-1 min-h-0 bg-white dark:bg-[#141722] rounded-[20px] flex flex-col overflow-hidden">
          {/* Minimalist Header */}
          <div className="px-4 py-3 bg-white dark:bg-[#141722] border-b border-[#EFEAE0] dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <SiriMiniOrb />
              <h2 id={titleId} className="text-[14px] font-semibold text-[#1B2A4E] dark:text-white tracking-tight m-0 truncate">
                Assistant
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="inline-flex items-center p-0.5 rounded-full bg-[#FBF8F3] dark:bg-white/10 border border-[#E8E2D6] dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setView('chat')}
                  className={cn(
                    'px-2.5 py-0.5 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer',
                    view === 'chat'
                      ? 'bg-[#1B2A4E] text-white'
                      : 'text-[#55607A] dark:text-white/70 hover:text-[#1B2A4E]',
                  )}
                >
                  Ask
                </button>
                <button
                  type="button"
                  onClick={() => setView('faq')}
                  className={cn(
                    'px-2.5 py-0.5 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer',
                    view === 'faq'
                      ? 'bg-[#1B2A4E] text-white'
                      : 'text-[#55607A] dark:text-white/70 hover:text-[#1B2A4E]',
                  )}
                >
                  FAQ
                </button>
              </div>

              {voice.supported && (
                <button type="button" onClick={toggleLang} className={headerBtn} aria-label="Switch voice language">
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
                  {speakReplies ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
                className="h-7 w-7 rounded-full text-[#55607A] dark:text-white/70 hover:text-[#1B2A4E] dark:hover:text-white hover:bg-[#F5F1E8] dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div ref={scrollRef} className="p-4 flex-1 overflow-y-auto space-y-3 min-h-0 bg-[#FBF8F3]/60 dark:bg-[#0F121B]">
            {view === 'chat' ? (
              <>
                {turns.length === 0 && (
                  <div className="space-y-3 pt-1">
                    <p className="text-[13px] text-[#55607A] dark:text-white/70 m-0 leading-relaxed">
                      {plan.active
                        ? "Tap the mic and tell me what to change in your plan or tasks. I'll read it back and save only after you say yes."
                        : 'How can I help you with your classes today?'}
                    </p>
                    <div className="flex gap-1.5 overflow-x-auto sm:flex-wrap sm:overflow-visible -mx-4 px-4 sm:mx-0 sm:px-0 pb-1 [scrollbar-width:none]">
                      {(plan.active ? PLAN_SUGGESTIONS : SUGGESTIONS).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => ask(s)}
                          className="shrink-0 whitespace-nowrap px-3 py-1.5 rounded-full text-[12px] font-medium bg-white dark:bg-white/5 border border-[#E8E2D6] dark:border-white/10 text-[#1B2A4E] dark:text-white hover:bg-[#F5F1E8] dark:hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {turns.map((t) =>
                  t.role === 'user' ? (
                    <div key={t.id} className="flex justify-end">
                      <p className="m-0 max-w-[85%] rounded-[16px] rounded-br-[4px] bg-[#1B2A4E] text-white text-[13px] leading-relaxed px-3.5 py-2">
                        {t.text}
                      </p>
                    </div>
                  ) : t.plan ? (
                    <PlanReplyCard
                      key={t.id}
                      reply={t.plan}
                      controls={planControls}
                      onFollowUp={(reply) => addPlanReply(reply, false)}
                      onOption={ask}
                    />
                  ) : (
                    <div key={t.id} className="space-y-2">
                      <StaffAnswerView answer={t.answer ?? { text: t.text }} onOpen={go} onPick={ask} />
                      {t.items?.map((item) => <FaqCard key={item.id} item={item} onOpen={go} />)}
                    </div>
                  ),
                )}
                {plan.busy && (
                  <div className="inline-flex items-center gap-1.5 rounded-2xl bg-white border border-[#E8E2D6] px-3.5 py-2 text-[12px] text-[#55607A]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#1B2A4E]/60 animate-pulse" />
                    Thinking…
                  </div>
                )}
                {assistant.busy && <LookingUp />}
                {voice.voiceError && <p className="m-0 text-[12px] text-red-600">{voice.voiceError}</p>}
              </>
            ) : (
              <div className="space-y-3">
                {FAQ_CATEGORIES.map((cat) => (
                  <div key={cat}>
                    <p className="m-0 mb-1.5 px-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#7B859D]">
                      {cat}
                    </p>
                    <div className="space-y-1.5">
                      {TEACHER_FAQ.filter((f) => f.category === cat).map((f) => {
                        const isOpen = openFaq === f.id;
                        return (
                          <div key={f.id} className="rounded-xl bg-white border border-[#E8E2D6] overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setOpenFaq(isOpen ? null : f.id)}
                              aria-expanded={isOpen}
                              className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left cursor-pointer"
                            >
                              <span className="text-[13px] font-medium text-[#1B2A4E]">{f.question}</span>
                              <ChevronDown
                                className={cn(
                                  'w-4 h-4 shrink-0 text-[#8A93A8] transition-transform',
                                  isOpen && 'rotate-180',
                                )}
                              />
                            </button>
                            {isOpen && (
                              <div className="px-3 pb-3 border-t border-[#F5F1E8] pt-2">
                                <p className="m-0 text-[12.5px] leading-relaxed text-[#55607A]">{f.answer}</p>
                                {f.path && (
                                  <button
                                    type="button"
                                    onClick={() => go(f.path!)}
                                    className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#FBF8F3] hover:bg-[#EFEAE0] border border-[#E8E2D6] text-[#1B2A4E] text-[12px] font-semibold px-3 py-1 cursor-pointer"
                                  >
                                    Open {f.pathLabel ?? 'page'} <ArrowRight className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="pt-1 flex justify-center">
                  <a
                    href={`tel:${SUPPORT_PHONE}`}
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#55607A] hover:text-[#1B2A4E] no-underline"
                  >
                    <Phone className="w-3.5 h-3.5" /> Support: {SUPPORT_PHONE}
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Minimalist Pill Input with Accessible Left Mic & Sound Wave */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            className="p-2.5 bg-white dark:bg-[#141722] border-t border-[#EFEAE0] dark:border-white/10 shrink-0"
          >
            <div className="flex items-center gap-2 bg-[#FBF8F3] dark:bg-white/5 border border-[#E8E2D6] dark:border-white/10 focus-within:bg-white dark:focus-within:bg-white/10 rounded-full p-1.5 transition-colors">
              {voice.supported && (
                <button
                  type="button"
                  onClick={() => (voice.listening ? voice.stopListening() : voice.startListening())}
                  disabled={busy}
                  aria-label={voice.listening ? 'Stop listening' : 'Speak a command'}
                  aria-pressed={voice.listening}
                  className={cn(
                    'h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 transition-all',
                    voice.listening
                      ? 'w-12 bg-gradient-to-r from-[#254A9A] to-[#D9822B] text-white shadow-sm'
                      : 'w-10 bg-[#EEF1F8] dark:bg-white/10 text-[#1B2A4E] dark:text-white hover:bg-[#DCE4F5] dark:hover:bg-white/20 active:scale-95',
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
                value={
                  voice.listening
                    ? voice.interim || (lang === 'hi-IN' ? 'सुन रहा हूँ…' : 'Listening…')
                    : busy
                      ? (lang === 'hi-IN' ? 'समझ रहा हूँ…' : 'Understanding…')
                      : input
                }
                onChange={(e) => setInput(e.target.value)}
                readOnly={voice.listening || busy}
                placeholder={
                  voice.listening
                    ? (lang === 'hi-IN' ? 'सुन रहा हूँ…' : 'Listening…')
                    : busy
                      ? (lang === 'hi-IN' ? 'समझ रहा हूँ…' : 'Understanding…')
                      : plan.active
                        ? 'Ask, or change your plan…'
                        : 'Ask a question or tap mic…'
                }
                aria-label="Ask the assistant"
                className={cn(
                  'flex-1 min-w-0 bg-transparent py-1.5 text-[13.5px] outline-none focus:outline-none focus:ring-0',
                  !voice.supported && 'pl-2.5',
                  voice.listening && !voice.interim
                    ? 'text-[#254A9A] dark:text-sky-300 font-medium animate-pulse'
                    : busy
                      ? 'text-[#55607A] dark:text-white/70 font-medium animate-pulse'
                      : 'text-[#1B2A4E] dark:text-white placeholder:text-[#8A93A8]',
                )}
              />
              {busy ? (
                <button
                  type="button"
                  onClick={() => {
                    plan.stop();
                    assistant.stop();
                    voice.cancelSpeech();
                  }}
                  aria-label="Stop"
                  title="Stop"
                  className="w-9 h-9 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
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
                      : 'bg-[#E5E7EB] dark:bg-white/10 text-[#9CA3AF] dark:text-white/30 cursor-default',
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
