import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Loader2 } from 'lucide-react';
import { ASSISTANT_DEMO_EVENT, type AssistantDemoEvent } from '../lib/assistantStage';

type Phase = 'typing' | 'waiting' | 'saving' | 'done';
interface Rect { left: number; top: number; width: number; height: number }
interface Stage {
  id: number;
  phase: Phase;
  anchor: Rect | null;
  panel: { left: number; top: number } | null;
  title: string;
  rows: { label: string; value: string; typed: string }[];
  cursor: { x: number; y: number; visible: boolean };
  clicking: boolean;
  doneText?: string;
}

const PANEL_W = 270;
const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const toRect = (r: DOMRect): Rect => ({ left: r.left, top: r.top, width: r.width, height: r.height });

/** Finds the on-screen card that mentions `text` (e.g. a teacher's name): the smallest element containing it,
 *  widened up to its bordered/rounded container so the highlight wraps the whole card. */
function findCardByText(text: string): HTMLElement | null {
  const needle = text.trim().toLowerCase();
  if (needle.length < 2) return null;
  const root = document.querySelector('main') ?? document.body;
  let best: HTMLElement | null = null;
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (el.children.length > 0 && !Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.toLowerCase().includes(needle))) continue;
    if (!el.textContent?.toLowerCase().includes(needle)) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    best = el;
    break;
  }
  if (!best) return null;
  let card: HTMLElement = best;
  for (let i = 0, cur: HTMLElement | null = best.parentElement; cur && cur !== root && i < 6; i++, cur = cur.parentElement) {
    const cs = getComputedStyle(cur);
    const box = cur.getBoundingClientRect();
    if (box.height > window.innerHeight * 0.7) break;
    card = cur;
    if (parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderTopLeftRadius) >= 8) break;
  }
  return card;
}

/** Resolves one selector: a CSS selector, or "text:<words>" to find a card by its text. */
function resolveOne(sel: string): HTMLElement | null {
  if (sel.startsWith('text:')) return findCardByText(sel.slice(5));
  try { return document.querySelector<HTMLElement>(sel); } catch { return null; }
}

/** `selector` may list alternatives separated by " ||| ": the first is waited for (the screen may still be
 *  loading); after a few seconds the later ones are accepted too, so we still point somewhere sensible. */
async function waitForElement(selector: string, timeoutMs = 40000): Promise<HTMLElement | null> {
  const alts = selector.split(' ||| ').map((x) => x.trim()).filter(Boolean);
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const usable = Date.now() - start < 6000 ? alts.slice(0, 1) : alts;
    for (const alt of usable) {
      const el = resolveOne(alt);
      if (el) return el;
    }
    await sleep(150);
  }
  return null;
}

/** Puts the draft card beside the target - right, left, below, then above - in the first spot that fits the
 *  viewport and doesn't cover the assistant chat (so Confirm stays visible). */
function placePanel(r: Rect, rowCount: number): { left: number; top: number } {
  const vw = window.innerWidth, vh = window.innerHeight;
  const h = 100 + rowCount * 36;
  const chat = document.querySelector<HTMLElement>('[role="dialog"]')?.getBoundingClientRect();
  const clampX = (x: number) => Math.min(Math.max(x, 8), vw - PANEL_W - 8);
  const candidates = [
    { left: r.left + r.width + 14, top: r.top },
    { left: r.left - PANEL_W - 14, top: r.top },
    { left: clampX(r.left), top: r.top + r.height + 14 },
    { left: clampX(r.left), top: r.top - h - 14 },
  ];
  const fits = (c: { left: number; top: number }) => {
    if (c.left < 8 || c.left + PANEL_W > vw - 8 || c.top < 8 || c.top + h > vh - 8) return false;
    if (chat && c.left < chat.right && c.left + PANEL_W > chat.left && c.top < chat.bottom && c.top + h > chat.top) return false;
    return true;
  };
  const pick = candidates.find(fits) ?? candidates[3];
  return { left: clampX(pick.left), top: Math.min(Math.max(pick.top, 8), Math.max(8, vh - h - 8)) };
}

/**
 * Shows the assistant "doing" the task on the real screen: a cursor glides to the spot, a draft
 * card appears there, and the cursor walks through each field typing its value letter by letter.
 * The target stays highlighted (waiting for approval) until the person confirms or cancels.
 * Purely visual: it never changes data itself and ignores pointer events.
 */
export const AssistantCursorOverlay = () => {
  const [stage, setStage] = useState<Stage | null>(null);
  const runRef = useRef(0);
  const skipRef = useRef(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const clearTimer = useRef<number | undefined>(undefined);
  const anchorEl = useRef<HTMLElement | null>(null);
  const anchored = !!stage?.anchor;

  // Keep the highlight glued to the element if the page scrolls/resizes while we wait for approval.
  useEffect(() => {
    if (!anchored) return;
    let raf = 0;
    const tick = () => {
      const el = anchorEl.current;
      if (el && el.isConnected) {
        const r = toRect(el.getBoundingClientRect());
        setStage((s) => {
          if (!s?.anchor) return s;
          const a = s.anchor;
          if (Math.abs(a.left - r.left) < 0.5 && Math.abs(a.top - r.top) < 0.5 && Math.abs(a.width - r.width) < 0.5) return s;
          return { ...s, anchor: r, panel: placePanel(r, s.rows.length) };
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [anchored]);

  useEffect(() => {
    const finishRows = () =>
      setStage((s) => s && { ...s, rows: s.rows.map((r) => ({ ...r, typed: r.value })), cursor: { ...s.cursor, visible: false } });

    const start = async (ev: Extract<AssistantDemoEvent, { kind: 'start' }>) => {
      window.clearTimeout(clearTimer.current);
      const id = ++runRef.current;
      skipRef.current = false;
      const alive = () => runRef.current === id;
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const speed = reduced ? 0.1 : 1;

      setStage({
        id, phase: 'typing', anchor: null, panel: null, title: ev.title,
        rows: ev.fields.map((f) => ({ label: f.label, value: f.value, typed: '' })),
        cursor: { x: window.innerWidth - 70, y: window.innerHeight - 70, visible: true }, clicking: false,
      });

      const el = await waitForElement(ev.selector);
      if (!alive()) return;
      if (!el) { setStage(null); return; }

      el.scrollIntoView({ block: 'center', inline: 'center', behavior: reduced ? 'auto' : 'smooth' });
      // Wait for the (smooth) scroll to actually stop before measuring, or the highlight lands on the wrong cell.
      let lastTop = Number.NaN, still = 0;
      for (let t = 0; t < 40 && still < 3; t++) {
        await sleep(80);
        const top = el.getBoundingClientRect().top;
        still = top === lastTop ? still + 1 : 0;
        lastTop = top;
      }
      if (!alive()) return;
      anchorEl.current = el;

      const rect = toRect(el.getBoundingClientRect());
      const panel = placePanel(rect, ev.fields.length);
      setStage((s) => s && { ...s, anchor: rect, panel, cursor: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, visible: true } });
      await sleep(1000 * speed);
      if (!alive()) return;
      setStage((s) => s && { ...s, clicking: true });
      await sleep(420 * speed);
      if (!alive()) return;
      setStage((s) => s && { ...s, clicking: false });
      await sleep(250 * speed);

      // Walk through the fields one after another: move, click, type.
      for (let i = 0; i < ev.fields.length; i++) {
        if (!alive() || skipRef.current) break;
        const rowEl = panelRef.current?.querySelector<HTMLElement>(`[data-demo-row="${i}"]`);
        if (rowEl) {
          const rr = rowEl.getBoundingClientRect();
          setStage((s) => s && { ...s, cursor: { x: rr.left + 18, y: rr.top + rr.height / 2, visible: true } });
          await sleep(620 * speed);
          if (!alive() || skipRef.current) break;
          setStage((s) => s && { ...s, clicking: true });
          await sleep(300 * speed);
          setStage((s) => s && { ...s, clicking: false });
        }
        const full = ev.fields[i].value;
        for (let c = 1; c <= full.length; c++) {
          if (!alive() || skipRef.current) break;
          setStage((s) => s && { ...s, rows: s.rows.map((r, idx) => (idx === i ? { ...r, typed: full.slice(0, c) } : r)) });
          await sleep(48 * speed);
        }
        await sleep(220 * speed);
      }
      if (!alive()) return;
      finishRows();
      setStage((s) => s && { ...s, phase: s.phase === 'typing' ? 'waiting' : s.phase });
      // Safety net: don't leave a highlight on screen forever if nobody answers.
      clearTimer.current = window.setTimeout(() => { if (alive()) setStage(null); }, 180000);
    };

    const onDemo = (e: Event) => {
      const ev = (e as CustomEvent<AssistantDemoEvent>).detail;
      if (ev.kind === 'start') { void start(ev); return; }
      if (ev.kind === 'saving') {
        skipRef.current = true;
        setStage((s) => s && { ...s, phase: 'saving', rows: s.rows.map((r) => ({ ...r, typed: r.value })), cursor: { ...s.cursor, visible: false } });
        return;
      }
      if (ev.kind === 'done') {
        skipRef.current = true;
        const id = runRef.current;
        setStage((s) => s && { ...s, phase: 'done', doneText: ev.text, rows: s.rows.map((r) => ({ ...r, typed: r.value })), cursor: { ...s.cursor, visible: false } });
        window.clearTimeout(clearTimer.current);
        clearTimer.current = window.setTimeout(() => { if (runRef.current === id) setStage(null); }, 2600);
        return;
      }
      // cancel
      runRef.current++;
      window.clearTimeout(clearTimer.current);
      setStage(null);
    };

    window.addEventListener(ASSISTANT_DEMO_EVENT, onDemo);
    return () => { window.removeEventListener(ASSISTANT_DEMO_EVENT, onDemo); window.clearTimeout(clearTimer.current); };
  }, []);

  const waiting = stage?.phase === 'waiting' || stage?.phase === 'typing';

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[9999]">
      <AnimatePresence>
        {stage?.anchor && (
          <motion.div
            key={`ring-${stage.id}`}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="absolute rounded-xl"
            style={{ left: stage.anchor.left - 4, top: stage.anchor.top - 4, width: stage.anchor.width + 8, height: stage.anchor.height + 8 }}
          >
            <motion.div
              className="h-full w-full rounded-xl"
              animate={waiting ? { boxShadow: ['0 0 0 3px rgba(124,92,255,0.9), 0 0 14px 4px rgba(124,92,255,0.25)', '0 0 0 3px rgba(124,92,255,0.9), 0 0 28px 10px rgba(124,92,255,0.5)', '0 0 0 3px rgba(124,92,255,0.9), 0 0 14px 4px rgba(124,92,255,0.25)'] } : { boxShadow: stage.phase === 'done' ? '0 0 0 3px rgba(34,197,94,0.9), 0 0 22px 6px rgba(34,197,94,0.35)' : '0 0 0 3px rgba(124,92,255,0.9), 0 0 20px 6px rgba(124,92,255,0.35)' }}
              transition={waiting ? { duration: 1.6, repeat: Infinity } : { duration: 0.3 }}
            />
          </motion.div>
        )}

        {stage?.panel && (
          <motion.div
            key={`panel-${stage.id}`}
            ref={panelRef}
            initial={{ opacity: 0, y: 8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="absolute rounded-2xl border border-[#E8E2D6] bg-white shadow-2xl"
            style={{ left: stage.panel.left, top: stage.panel.top, width: PANEL_W }}
          >
            <div className="rounded-t-2xl bg-[#1B2A4E] px-3.5 py-2 text-[12px] font-semibold text-white">{stage.title}</div>
            <div className="space-y-1.5 px-3.5 py-3">
              {stage.rows.map((r, i) => (
                <div key={i} data-demo-row={i} className="grid grid-cols-[84px_1fr] items-center gap-2">
                  <span className="text-[11px] font-medium text-gray-500">{r.label}</span>
                  <span className="min-h-[26px] truncate rounded-lg border border-gray-200 bg-[#FBF8F3] px-2 py-1 text-[12px] text-[#1B2A4E]">
                    {r.typed}
                    {stage.phase === 'typing' && r.typed.length > 0 && r.typed.length < r.value.length && <span className="animate-pulse">|</span>}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-1.5 border-t border-[#EFEAE0] px-3.5 py-2 text-[11px] font-semibold">
              {stage.phase === 'typing' && <span className="text-[#55607A]">Filling this in…</span>}
              {stage.phase === 'waiting' && <span className="text-[#7C5CFF]">Waiting for your approval</span>}
              {stage.phase === 'saving' && <span className="flex items-center gap-1.5 text-[#55607A]"><Loader2 className="h-3 w-3 animate-spin" /> Saving…</span>}
              {stage.phase === 'done' && <span className="flex items-center gap-1.5 text-green-600"><Check className="h-3.5 w-3.5" /> {stage.doneText || 'Saved'}</span>}
            </div>
          </motion.div>
        )}

        {stage?.cursor.visible && (
          <motion.div
            key={`cursor-${stage.id}`}
            initial={{ opacity: 0, x: stage.cursor.x, y: stage.cursor.y }}
            animate={{ opacity: 1, x: stage.cursor.x, y: stage.cursor.y }}
            exit={{ opacity: 0 }}
            transition={{ x: { duration: 0.85, ease: [0.22, 1, 0.36, 1] }, y: { duration: 0.85, ease: [0.22, 1, 0.36, 1] }, opacity: { duration: 0.2 } }}
            className="absolute left-0 top-0"
          >
            {stage.clicking && (
              <motion.span
                initial={{ scale: 0.2, opacity: 0.7 }} animate={{ scale: 2.4, opacity: 0 }} transition={{ duration: 0.42 }}
                className="absolute -left-4 -top-4 h-8 w-8 rounded-full bg-[#7C5CFF]"
              />
            )}
            <motion.svg
              width="26" height="26" viewBox="0 0 24 24"
              animate={{ scale: stage.clicking ? 0.82 : 1 }} transition={{ duration: 0.15 }}
              style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.35))' }}
            >
              <path d="M4 2l16 9-7 2-3 7z" fill="#1B2A4E" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
            </motion.svg>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
