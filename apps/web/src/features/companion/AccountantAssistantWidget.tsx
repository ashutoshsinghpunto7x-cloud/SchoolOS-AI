import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Check, Keyboard, Mic, Square, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SiriMiniOrb, SIRI_ORB_SIZE, useStaticOrbBottom } from './CompanionBuddy';
import { companionConfigFor, findCompanionRoute } from './companionConfigs';
import { useVoice, type VoiceLang } from '@/features/principal-assistant/hooks/useVoice';
import { useCreateExpenseRecord } from '@/features/accountant-workspace/hooks/useExpense';
import { useMobileFloatingPanelStyle } from '@/hooks/useMobileViewport';
import {
  amountInWords,
  guessCategory,
  isCancel,
  parseCardCommand,
  parseInvoiceCommand,
  toPaymentMode,
  type InvoiceDraft,
  type SimpleMode,
} from '@/features/accountant-workspace/assistant/parseInvoiceCommand';
import {
  describeFeeCmd,
  isFeeIntent,
  parseFeeCommand,
  WANTS_CLOSE,
  WANTS_SAVE,
} from '@/features/accountant-workspace/assistant/parseFeeCommand';
import { feeAssistBus } from '@/features/accountant-workspace/assistant/feeAssistBus';
import { localDateString } from '@/lib/date';
import { wantsAnAnswer } from './askIntent';
import { useStaffChat } from './useStaffAssistant';
import { StaffChatLog } from './StaffAnswerView';

const BUDDY_CONFIG = companionConfigFor('accountant')!;
const STORAGE_LANG = 'accountantAssistant.voiceLang';
const MODES: SimpleMode[] = ['Cash', 'UPI', 'Cheque', 'Online'];
const EXAMPLE = 'Rakesh ko 25000 ka invoice bana do, electricity bill ka';
const FEE_EXAMPLE = 'Priya Sharma ki April aur May ki fee collect karo, UPI se';
const ASK_EXAMPLE = 'Class 8 mein kiski fees baki hai?';
const FEE_ROUTE = '/accountant/collect-fee';

type Stage = 'listening' | 'draft' | 'saving' | 'done' | 'fee';

const fmt = (n: number) => '₹' + Number(n || 0).toLocaleString('en-IN');

function readLang(): VoiceLang {
  try {
    return localStorage.getItem(STORAGE_LANG) === 'hi-IN' ? 'hi-IN' : 'en-IN';
  } catch {
    return 'en-IN';
  }
}

/**
 * Accountant assistant on the existing orb: say "Rakesh ko 25000 ka invoice bana do,
 * electricity bill ka" and a draft voucher appears for approval. Nothing is saved until
 * the accountant approves; the fee entry on screen is never touched.
 */
export const AccountantAssistantWidget = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const orbBottom = useStaticOrbBottom(BUDDY_CONFIG);
  const createExpense = useCreateExpenseRecord();

  const [open, setOpen] = useState(false);
  const mobileStyle = useMobileFloatingPanelStyle(open, 520);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [lang, setLang] = useState<VoiceLang>(readLang);
  const [stage, setStage] = useState<Stage>('listening');
  const [draft, setDraft] = useState<InvoiceDraft | null>(null);
  const [heard, setHeard] = useState('');
  const [amountText, setAmountText] = useState('');
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState('');
  const [voucher, setVoucher] = useState('');
  // Fee-collection mode: the assistant drives the real Collect Fee screen and keeps listening for edits.
  const [feeLog, setFeeLog] = useState<string[]>([]);
  const [feeState, setFeeState] = useState<{ student: string | null; results: number }>({ student: null, results: 0 });

  const { turns, send, clear, stop, busy } = useStaffChat();
  const bodyRef = useRef<HTMLDivElement>(null);

  const handleRef = useRef<(text: string) => void>(() => {});
  const approveRef = useRef<() => void>(() => {});
  const voice = useVoice({ lang, onFinalTranscript: (t) => handleRef.current(t) });

  const currentRoute = useMemo(() => findCompanionRoute(BUDDY_CONFIG, pathname), [pathname]);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((n) => (n === msg ? '' : n)), 2200);
  };

  const reset = useCallback(() => {
    setStage('listening');
    setDraft(null);
    setHeard('');
    setAmountText('');
    setSaveError('');
    setTyping(false);
    setTyped('');
    setFeeLog([]);
  }, []);

  const close = useCallback(() => {
    voice.stopListening();
    voice.cancelSpeech();
    stop();
    setOpen(false);
    reset();
  }, [voice, reset, stop]);

  useEffect(() => {
    const onToggle = () => {
      if (open) close();
      else { reset(); setOpen(true); }
    };
    window.addEventListener('schoolos:toggle-assistant', onToggle);
    return () => window.removeEventListener('schoolos:toggle-assistant', onToggle);
  }, [open, close, reset]);

  const setAmount = (n: number) => {
    setDraft((d) => (d ? { ...d, amount: n } : d));
    setAmountText(n ? n.toLocaleString('en-IN') : '');
  };

  const logFee = (line: string) => setFeeLog((l) => [...l.slice(-5), line]);

  useEffect(
    () =>
      feeAssistBus.onReport((r) => {
        if (r.kind === 'state') setFeeState({ student: r.student, results: r.results });
        else {
          setFeeLog((l) => [...l.slice(-5), r.text]);
          setNotice(r.text);
          window.setTimeout(() => setNotice((n) => (n === r.text ? '' : n)), 3000);
        }
      }),
    [],
  );

  const handleFee = (text: string) => {
    if (WANTS_SAVE.test(text) && !isFeeIntent(text)) {
      logFee('I never print or save — tap Print yourself.');
      flash('Please tap Print / Save yourself');
      return;
    }
    const cmds = parseFeeCommand(text, { studentOpen: !!feeState.student, results: feeState.results });
    if (!cmds.length) {
      if (wantsAnAnswer(text)) {
        logFee('“' + text + '”');
        void send(text).then((a) => { if (a) logFee(a.text); });
        return;
      }
      if (WANTS_CLOSE.test(text)) { close(); return; }
      flash('Didn’t catch that. Try “also June”, “mode cheque”, “discount 200”');
      return;
    }
    logFee('“' + text + '”');
    cmds.forEach((c) => logFee('→ ' + describeFeeCmd(c)));
    if (pathname !== FEE_ROUTE) navigate(FEE_ROUTE);
    feeAssistBus.dispatch(cmds);
  };

  handleRef.current = (raw: string) => {
    const text = raw.trim();
    if (!text) return;

    if (stage === 'fee') { handleFee(text); return; }
    if (stage === 'listening' && wantsAnAnswer(text)) { void send(text); return; }
    if (stage === 'listening' && isFeeIntent(text)) {
      const cmds = parseFeeCommand(text, { studentOpen: false, results: 0 });
      if (!cmds.some((c) => c.type === 'find')) { flash('Which student’s fee? Say the name or class'); return; }
      setFeeLog(['“' + text + '”', ...cmds.map((c) => '→ ' + describeFeeCmd(c))]);
      setFeeState({ student: null, results: 0 });
      setTyping(false);
      setStage('fee');
      if (pathname !== FEE_ROUTE) navigate(FEE_ROUTE);
      feeAssistBus.dispatch(cmds);
      return;
    }

    if (stage === 'draft' && draft) {
      const cmd = parseCardCommand(text);
      switch (cmd.type) {
        case 'payee': setDraft({ ...draft, payee: cmd.value }); flash('Payee updated'); return;
        case 'purpose': setDraft({ ...draft, purpose: cmd.value }); flash('Purpose updated'); return;
        case 'amount': setAmount(cmd.value); flash('Amount updated to ' + fmt(cmd.value)); return;
        case 'mode': setDraft({ ...draft, mode: cmd.value }); flash('Payment mode: ' + cmd.value); return;
        case 'cancel': reset(); return;
        case 'approve':
          if (draft.payee.trim() && draft.amount > 0) approveRef.current();
          else flash('Fill in the missing fields first');
          return;
        default: return;
      }
    }

    if (stage !== 'listening') return;
    if (isCancel(text)) { close(); return; }
    const d = parseInvoiceCommand(text);
    // A draft voucher needs a real amount or the word itself; anything else is a question.
    if (d.amount < 50 && !/\b(?:invoice|voucher|pay)\b|वाउचर|इन्?वॉ/i.test(text)) { void send(text); return; }
    setDraft(d);
    setHeard(text);
    setAmountText(d.amount ? d.amount.toLocaleString('en-IN') : '');
    setTyping(false);
    setStage('draft');
  };

  approveRef.current = async () => {
    if (!draft || stage !== 'draft') return;
    const payee = draft.payee.trim();
    if (!payee || draft.amount <= 0) return;
    voice.stopListening();
    setStage('saving');
    setSaveError('');
    const purpose = draft.purpose.trim();
    try {
      const rec = await createExpense.mutateAsync({
        title: purpose ? `${purpose} — ${payee}` : `Payment to ${payee}`,
        category: guessCategory(purpose),
        amount: draft.amount,
        date: localDateString(),
        paymentMode: toPaymentMode(draft.mode),
        notes: `Payee: ${payee} · Created by voice assistant`,
      });
      setVoucher('EXP-' + rec._id.slice(-6).toUpperCase());
      setStage('done');
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save. Please try again.');
      setStage('draft');
    }
  };

  // Opening the panel starts listening; while listening or reviewing, keep the mic on
  // (it stops after a silence / error, then the mic button restarts it).
  useEffect(() => {
    if (!open || typing || !voice.supported) return;
    if (stage !== 'listening' && stage !== 'draft' && stage !== 'fee') return;
    // Once a chat has started the mic waits for a tap, so office talk is not taken as a question.
    if (stage === 'listening' && (busy || turns.length)) return;
    if (voice.listening || voice.voiceError) return;
    const t = window.setTimeout(() => voice.startListening(), 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, typing, stage, voice.listening, voice.voiceError, voice.supported, busy, turns.length]);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' });
  }, [turns, busy]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'Enter' && stage === 'draft' && draft && draft.payee.trim() && draft.amount > 0) {
        const el = document.activeElement as HTMLElement | null;
        if (el?.tagName === 'BUTTON') return;
        if (panelRef.current?.contains(el) && el?.tagName === 'SELECT') return;
        e.preventDefault();
        approveRef.current();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || target.closest('[data-siri-orb="true"]')) return;
      // Don't dismiss a draft by accident while the accountant works on the page behind it.
      if (stage === 'listening' || stage === 'done') close();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, stage, draft, close]);

  // Alt+V toggles the assistant.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleLang = () => {
    const next: VoiceLang = lang === 'en-IN' ? 'hi-IN' : 'en-IN';
    setLang(next);
    try { localStorage.setItem(STORAGE_LANG, next); } catch { /* preference just won't persist */ }
    voice.stopListening();
  };

  // The panel can be dragged by its header (so it never sits on top of the fee form) and folded
  // down to just the header. In fee mode it is also narrower.
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [folded, setFolded] = useState(false);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);
  const onDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button')) return;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const rect = panelRef.current?.getBoundingClientRect();
    if (!d || !rect) return;
    setPos({
      x: Math.min(Math.max(0, e.clientX - d.dx), window.innerWidth - rect.width),
      y: Math.min(Math.max(0, e.clientY - d.dy), window.innerHeight - 48),
    });
  };
  const onDragEnd = () => { dragRef.current = null; };

  const canApprove = !!draft && draft.payee.trim().length > 0 && draft.amount > 0;
  const mini = 'h-7 min-w-7 px-2 rounded-full text-[#55607A] hover:text-[#1B2A4E] hover:bg-[#F5F1E8] flex items-center justify-center cursor-pointer text-[11px] font-semibold transition-colors';
  const fieldCls = 'block w-full mt-1 h-9 bg-transparent border-0 border-b border-[#E3DCCF] text-[14.5px] font-semibold text-[#1B2A4E] outline-none focus:border-[#1B2A4E] placeholder:font-normal placeholder:text-[#9AA2B5]';
  const lblCls = 'text-[10.5px] font-bold uppercase tracking-wider text-[#7B859D]';

  return (
    <>
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-labelledby={titleId}
          style={
            mobileStyle ??
            (pos
              ? { left: pos.x, top: pos.y }
              : { bottom: `calc(${orbBottom + SIRI_ORB_SIZE + 12}px + env(safe-area-inset-bottom, 0px))` })
          }
          className={cn(
            'fixed z-50 max-w-[calc(100vw-24px)] max-h-[calc(100dvh-120px)] p-[2px] rounded-[22px] bg-gradient-to-br from-[#1B2A4E] via-[#254A9A] to-[#D9822B] shadow-[0_14px_42px_rgba(27,42,78,0.18)] flex flex-col font-[\'DM_Sans\',\'Plus_Jakarta_Sans\',sans-serif]',
            !pos && 'right-3 sm:right-6',
            stage === 'fee' ? 'w-[300px]' : 'w-[390px]',
          )}
        >
          <div className="flex-1 min-h-0 bg-white rounded-[20px] flex flex-col overflow-hidden">
            {/* Header — drag it to move the assistant */}
            <div
              onPointerDown={onDragStart}
              onPointerMove={onDragMove}
              onPointerUp={onDragEnd}
              onPointerCancel={onDragEnd}
              className="px-4 py-3 border-b border-[#EFEAE0] flex items-center justify-between gap-2 shrink-0 cursor-move touch-none select-none"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <SiriMiniOrb />
                <h2 id={titleId} className="text-[14px] font-semibold text-[#1B2A4E] tracking-tight m-0 truncate">
                  {stage === 'fee' ? 'Fee collection' : stage === 'draft' || stage === 'saving' ? 'Review invoice' : stage === 'done' ? 'Invoice saved' : 'Assistant'}
                </h2>
              </div>
              <div className="flex items-center gap-1">
                {voice.supported && (
                  <button type="button" onClick={toggleLang} className={mini} aria-label="Switch voice language">
                    {lang === 'en-IN' ? 'EN' : 'हिं'}
                  </button>
                )}
                <button type="button" onClick={() => setFolded((v) => !v)} aria-label={folded ? 'Expand assistant' : 'Minimise assistant'} className={mini}>
                  {folded ? '▢' : '—'}
                </button>
                <button type="button" onClick={close} aria-label="Close assistant" className="h-7 w-7 rounded-full text-[#55607A] hover:text-[#1B2A4E] hover:bg-[#F5F1E8] flex items-center justify-center cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div ref={bodyRef} className={cn('p-4 flex-1 overflow-y-auto min-h-0 bg-[#FBF8F3]/60 space-y-3', folded && 'hidden')}>
              {stage === 'listening' && (turns.length > 0 || busy) && (
                <>
                  <StaffChatLog turns={turns} busy={busy} onOpen={(path) => { close(); navigate(path); }} onPick={(q) => handleRef.current(q)} />
                  {!busy && (
                    <button type="button" onClick={clear} className="min-h-9 px-1 text-[12px] font-medium text-[#55607A] hover:text-[#1B2A4E] cursor-pointer bg-transparent border-0">
                      New chat
                    </button>
                  )}
                </>
              )}

              {stage === 'listening' && turns.length === 0 && !busy && (
                <div className="space-y-3">
                  <p className="m-0 text-[13px] leading-relaxed text-[#55607A]">
                    {voice.supported
                      ? 'Listening… ask me anything about fees and accounts, or tell me who to pay.'
                      : 'Voice isn’t supported in this browser — type the request below.'}
                  </p>
                  <p className="m-0 rounded-2xl bg-white border border-[#E8E2D6] px-3.5 py-2.5 text-[12.5px] text-[#1B2A4E]">
                    “{EXAMPLE}”
                  </p>
                  <p className="m-0 rounded-2xl bg-white border border-[#E8E2D6] px-3.5 py-2.5 text-[12.5px] text-[#1B2A4E]">
                    “{FEE_EXAMPLE}”
                  </p>
                  <p className="m-0 rounded-2xl bg-white border border-[#E8E2D6] px-3.5 py-2.5 text-[12.5px] text-[#1B2A4E]">
                    “{ASK_EXAMPLE}”
                  </p>
                  {currentRoute && (
                    <p className="m-0 text-[11.5px] text-[#7B859D]">
                      You’re on <b className="font-semibold text-[#55607A]">{currentRoute.label}</b>. Your entry on this screen won’t be touched.
                    </p>
                  )}
                </div>
              )}

              {stage === 'fee' && (
                <div className="space-y-2.5">
                  <p className="m-0 text-[13px] leading-relaxed text-[#55607A]">
                    {feeState.student ? (
                      <>Filling <b className="text-[#1B2A4E]">{feeState.student}</b>’s fee on your screen. Keep talking to change anything — <b>you</b> tap Print.</>
                    ) : feeState.results > 1 ? (
                      <>{feeState.results} students match — say “first”, “second” or the roll number.</>
                    ) : (
                      'Finding the student on your screen…'
                    )}
                  </p>
                  {feeLog.length > 0 && (
                    <ul className="m-0 p-0 list-none rounded-2xl bg-white border border-[#E8E2D6] px-3.5 py-2.5 space-y-1 max-h-[90px] overflow-y-auto">
                      {feeLog.map((l, i) => (
                        <li key={i} className={cn('text-[12px]', l.startsWith('→') ? 'text-[#254A9A] font-medium' : 'text-[#7B859D]')}>{l}</li>
                      ))}
                    </ul>
                  )}
                  <p className="m-0 text-[11.5px] text-[#7B859D]">Try: “also June” · “remove April” · “discount 200” · “mode cheque number 123456” · “3200 ko 2000 karo” · “another student”</p>
                  <button type="button" onClick={close} className="w-full h-10 rounded-xl border border-[#E8E2D6] bg-white text-[#55607A] text-[13px] font-semibold hover:bg-[#FBF8F3] cursor-pointer">
                    Done — close assistant
                  </button>
                </div>
              )}

              {(stage === 'draft' || stage === 'saving') && draft && (
                <>
                  <div className="rounded-2xl bg-[#FCFBF8] border border-dashed border-[#DDD5C8] px-3.5 pb-3.5 pt-1">
                    <div className="flex justify-between text-[12px] text-[#7B859D] py-2 border-b border-dashed border-[#E6DFD3]">
                      <span>Date</span>
                      <b className="text-[#55607A] font-semibold">
                        {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </b>
                    </div>
                    <div className="mt-2.5">
                      <label className={lblCls}>Payee / Party{!draft.payee.trim() && <span className="text-red-600 normal-case tracking-normal"> · missing</span>}</label>
                      <input className={fieldCls} value={draft.payee} onChange={(e) => setDraft({ ...draft, payee: e.target.value })} autoComplete="off" />
                    </div>
                    <div className="mt-2.5">
                      <label className={lblCls}>Amount{!draft.amount && <span className="text-red-600 normal-case tracking-normal"> · missing</span>}</label>
                      <div className="flex items-baseline gap-1">
                        <span className="text-[20px] font-bold text-[#1B2A4E]">₹</span>
                        <input
                          className={cn(fieldCls, 'text-[22px] h-11')}
                          inputMode="numeric"
                          value={amountText}
                          onChange={(e) => {
                            const n = parseInt(e.target.value.replace(/\D/g, ''), 10) || 0;
                            setDraft({ ...draft, amount: n });
                            setAmountText(e.target.value.replace(/[^\d,]/g, ''));
                          }}
                          onBlur={() => setAmountText(draft.amount ? draft.amount.toLocaleString('en-IN') : '')}
                          autoComplete="off"
                        />
                      </div>
                      <p className="m-0 text-[11.5px] text-[#7B859D] min-h-[16px]">{amountInWords(draft.amount)}</p>
                    </div>
                    <div className="mt-2.5">
                      <label className={lblCls}>Purpose / Particulars</label>
                      <input className={fieldCls} value={draft.purpose} onChange={(e) => setDraft({ ...draft, purpose: e.target.value })} placeholder="e.g. Lab supplies" autoComplete="off" />
                    </div>
                    <div className="mt-2.5">
                      <label className={lblCls}>Payment Mode</label>
                      <select className={fieldCls} value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as SimpleMode })}>
                        {MODES.map((m) => <option key={m}>{m}</option>)}
                      </select>
                    </div>
                  </div>
                  <p className="m-0 text-[11.5px] text-[#7B859D] flex gap-1.5"><Mic className="w-3 h-3 mt-0.5 shrink-0" /><i>“{heard}”</i></p>
                  {saveError && <p className="m-0 text-[12px] text-red-600">{saveError}</p>}
                  <div className="flex gap-2.5">
                    <button type="button" onClick={reset} disabled={stage === 'saving'} className="w-24 h-11 rounded-xl border border-[#E8E2D6] bg-white text-[#55607A] text-[13.5px] font-semibold hover:bg-[#FBF8F3] cursor-pointer disabled:opacity-40">
                      Cancel
                    </button>
                    <button type="button" onClick={() => approveRef.current()} disabled={!canApprove || stage === 'saving'} className="flex-1 h-11 rounded-xl bg-[#1B2A4E] text-white text-[13.5px] font-semibold hover:bg-[#25356a] cursor-pointer disabled:bg-[#B6BBCF] disabled:cursor-not-allowed flex items-center justify-center gap-2">
                      <Check className="w-4 h-4" /> {stage === 'saving' ? 'Saving…' : 'Approve & Generate'}
                    </button>
                  </div>
                  <p className="m-0 text-center text-[11px] text-[#7B859D]">Tap a field to fix it · or say “approve”, “cancel”, “mode UPI”, “amount 3000” · or press Enter</p>
                </>
              )}

              {stage === 'done' && draft && (
                <div className="text-center py-2">
                  <div className="mx-auto w-14 h-14 rounded-full bg-[#D9F6E4] flex items-center justify-center"><Check className="w-7 h-7 text-[#16A34A]" strokeWidth={3} /></div>
                  <h3 className="m-0 mt-3 text-[16px] font-bold text-[#1B2A4E]">Invoice generated</h3>
                  <p className="m-0 mt-1 text-[12.5px] text-[#7B859D]">Saved to Expenses. Your fee entry was not touched.</p>
                  <div className="inline-block mt-3 rounded-xl bg-[#F3F0EA] px-4 py-2 text-[13.5px] font-bold tracking-wide text-[#1B2A4E]">{voucher}</div>
                  <p className="m-0 mt-2 text-[13px] text-[#55607A]"><b>{draft.payee}</b> · {fmt(draft.amount)}<br /><span className="text-[#7B859D]">{draft.purpose || 'No particulars'} · {draft.mode}</span></p>
                  <div className="flex gap-2.5 mt-4">
                    <button type="button" onClick={() => { close(); navigate('/accountant/expenses'); }} className="flex-1 h-11 rounded-xl border border-[#E8E2D6] bg-white text-[#1B2A4E] text-[13.5px] font-semibold hover:bg-[#FBF8F3] cursor-pointer inline-flex items-center justify-center gap-1">
                      View in Expenses <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={close} className="flex-1 h-11 rounded-xl bg-[#1B2A4E] text-white text-[13.5px] font-semibold cursor-pointer">Done</button>
                  </div>
                </div>
              )}

              {voice.voiceError && stage !== 'done' && <p className="m-0 text-[12px] text-red-600">{voice.voiceError}</p>}
            </div>

            {/* Listening bar */}
            {(stage === 'listening' || stage === 'draft' || stage === 'fee') && !folded && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = typed.trim();
                  if (!v) return;
                  setTyped('');
                  handleRef.current(v);
                }}
                className="p-2.5 bg-white border-t border-[#EFEAE0] shrink-0"
              >
                <div className="flex items-center gap-2 bg-[#FBF8F3] border border-[#E8E2D6] focus-within:border-[#1B2A4E]/40 focus-within:bg-white rounded-full pl-3.5 pr-1.5 py-1 transition-colors min-h-[38px]">
                  {typing || !voice.supported ? (
                    <input
                      autoFocus
                      value={typed}
                      onChange={(e) => setTyped(e.target.value)}
                      placeholder={stage === 'fee' ? 'Say or type: also June / mode UPI…' : stage === 'draft' ? 'Say or type: approve / mode UPI…' : 'Ask a question or type a request…'}
                      aria-label="Type a request"
                      className="flex-1 min-w-0 bg-transparent text-[13px] text-[#1B2A4E] placeholder:text-[#8A93A8] outline-none"
                    />
                  ) : (
                    <>
                      <span className={cn('flex items-center gap-[3px] h-5 shrink-0', voice.listening && 'acc-wave')} aria-hidden="true">
                        {Array.from({ length: 12 }).map((_, i) => (
                          <i key={i} className="block w-[3px] rounded-full bg-gradient-to-b from-[#38BDF8] to-[#254A9A]" style={{ height: voice.listening ? undefined : 5, animation: voice.listening ? `accBar ${0.7 + (i % 5) * 0.15}s ease-in-out ${i * 0.07}s infinite` : undefined }} />
                        ))}
                      </span>
                      <span className="flex-1 min-w-0 truncate text-[13px] text-[#55607A]">
                        {voice.listening ? (voice.interim ? `“${voice.interim}”` : 'Listening…') : 'Tap the mic to speak'}
                      </span>
                    </>
                  )}
                  {voice.supported && (
                    <button type="button" onClick={() => { voice.stopListening(); setTyping((v) => !v); }} aria-label={typing ? 'Use voice' : 'Type instead'} className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-[#55607A] hover:text-[#1B2A4E] hover:bg-[#EFEAE0] cursor-pointer">
                      {typing ? <Mic className="w-3.5 h-3.5" /> : <Keyboard className="w-3.5 h-3.5" />}
                    </button>
                  )}
                  {voice.supported && !typing && (
                    <button type="button" onClick={() => (voice.listening ? voice.stopListening() : voice.startListening())} aria-label="Voice input" aria-pressed={voice.listening} className={cn('w-7 h-7 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors', voice.listening ? 'bg-red-500 text-white animate-pulse' : 'text-[#55607A] hover:bg-[#EFEAE0]')}>
                      {voice.listening ? <Square className="w-3 h-3 fill-current" /> : <Mic className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
          {notice && (
            <div role="status" className="absolute left-1/2 -translate-x-1/2 -top-11 rounded-xl bg-[#1d1b2b] text-white text-[12.5px] px-3.5 py-2 shadow-lg whitespace-nowrap max-w-[calc(100vw-32px)] truncate">
              {notice}
            </div>
          )}
        </div>
      )}
      <style>{`@keyframes accBar{0%,100%{height:5px}50%{height:18px}}`}</style>
    </>
  );
};
