import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { useParentLang } from '../lib/ParentLangContext';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled])';

/** Panel that slides up over the dimmed screen. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useParentLang();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => before?.focus?.();
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab' || !panel.current) return;
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center print:hidden" onKeyDown={onKeyDown}>
      <motion.div
        className="absolute inset-0 bg-[#0E1830]/60"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        onClick={onClose}
        aria-hidden="true"
      />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        initial={still ? false : { y: '100%' }} animate={{ y: 0 }}
        transition={{ type: 'tween', ease: [0.2, 0.8, 0.2, 1], duration: 0.28 }}
        className="relative w-full max-w-[520px] max-h-[88dvh] flex flex-col bg-white rounded-t-[28px] outline-none"
      >
        <span className="mx-auto mt-2.5 w-10 h-1 rounded-full bg-[#C9D4E8] shrink-0" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3 px-5 pt-2 pb-3 shrink-0">
          <h2 id={titleId} className="text-xl font-semibold text-[#1B2A4E] m-0">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('बंद करें', 'Close')} className="w-11 h-11 rounded-full bg-[#EEF1F8] text-[#1B2A4E] flex items-center justify-center shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-5 pb-[calc(24px+env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain">{children}</div>
      </motion.div>
    </div>
  );
}
