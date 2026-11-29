import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ASSISTANT_DEMO_EVENT, type AssistantDemo } from '../lib/assistantStage';

interface Stage {
  id: number;
  x: number;
  y: number;
  rect: { left: number; top: number; width: number; height: number } | null;
  caption?: string;
  typed: string;
  clicking: boolean;
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

async function waitForElement(selector: string, timeoutMs = 8000): Promise<HTMLElement | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const el = document.querySelector<HTMLElement>(selector);
    if (el) return el;
    await sleep(150);
  }
  return null;
}

/**
 * Pointer that glides across the screen to the element the assistant is working on,
 * clicks it (ripple + highlight ring) and types the value out letter by letter.
 * Purely visual: it never changes anything itself, and ignores pointer events.
 */
export const AssistantCursorOverlay = () => {
  const [stage, setStage] = useState<Stage | null>(null);
  const runRef = useRef(0);

  useEffect(() => {
    const onDemo = async (e: Event) => {
      const demo = (e as CustomEvent<AssistantDemo>).detail;
      const id = ++runRef.current;
      const alive = () => runRef.current === id;
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      // Start from the assistant corner so it looks like it "leaves" the chat.
      setStage({ id, x: window.innerWidth - 70, y: window.innerHeight - 70, rect: null, caption: demo.caption, typed: '', clicking: false });

      const el = await waitForElement(demo.selector);
      if (!alive()) return;
      if (!el) { setStage(null); return; }

      el.scrollIntoView({ block: 'center', inline: 'center', behavior: reduced ? 'auto' : 'smooth' });
      await sleep(reduced ? 50 : 600);
      if (!alive()) return;

      const r = el.getBoundingClientRect();
      setStage((s) => s && { ...s, x: r.left + r.width / 2, y: r.top + r.height / 2, rect: { left: r.left, top: r.top, width: r.width, height: r.height } });
      await sleep(reduced ? 50 : 1000);
      if (!alive()) return;

      setStage((s) => s && { ...s, clicking: true });
      if (demo.click) el.click();
      await sleep(450);
      if (!alive()) return;
      setStage((s) => s && { ...s, clicking: false });

      if (demo.typeText) {
        for (let i = 1; i <= demo.typeText.length; i++) {
          if (!alive()) return;
          setStage((s) => s && { ...s, typed: demo.typeText!.slice(0, i) });
          await sleep(reduced ? 5 : 55);
        }
        await sleep(1400);
      } else {
        await sleep(1600);
      }
      if (alive()) setStage(null);
    };

    window.addEventListener(ASSISTANT_DEMO_EVENT, onDemo);
    return () => window.removeEventListener(ASSISTANT_DEMO_EVENT, onDemo);
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[9999]">
      <AnimatePresence>
        {stage?.rect && (
          <motion.div
            key={`ring-${stage.id}`}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="absolute rounded-xl"
            style={{
              left: stage.rect.left - 4, top: stage.rect.top - 4, width: stage.rect.width + 8, height: stage.rect.height + 8,
              boxShadow: '0 0 0 3px rgba(124,92,255,0.85), 0 0 22px 6px rgba(124,92,255,0.35)',
            }}
          />
        )}
        {stage && (
          <motion.div
            key={`cursor-${stage.id}`}
            initial={{ opacity: 0, x: stage.x, y: stage.y }}
            animate={{ opacity: 1, x: stage.x, y: stage.y }}
            exit={{ opacity: 0 }}
            transition={{ x: { duration: 0.95, ease: [0.22, 1, 0.36, 1] }, y: { duration: 0.95, ease: [0.22, 1, 0.36, 1] }, opacity: { duration: 0.2 } }}
            className="absolute left-0 top-0"
          >
            {stage.clicking && (
              <motion.span
                initial={{ scale: 0.2, opacity: 0.7 }} animate={{ scale: 2.4, opacity: 0 }} transition={{ duration: 0.45 }}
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
            {(stage.caption || stage.typed) && (
              <div className="absolute left-6 top-5 whitespace-nowrap rounded-lg bg-[#1B2A4E] px-2.5 py-1 text-xs font-semibold text-white shadow-lg">
                {stage.typed ? <>{stage.typed}<span className="ml-0.5 animate-pulse">|</span></> : stage.caption}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
