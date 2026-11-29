import type { FeeCmd } from './parseFeeCommand';

// Tiny bridge between the accountant voice assistant and the real Collect Fee screen.
// The assistant only ever *fills in* the screen (search, installments, mode, amounts);
// saving / printing the receipt always stays a manual click by the accountant.

export type FeeReport =
  | { kind: 'say'; text: string }
  /** Where the Collect Fee screen is right now, so the assistant knows how to read the next sentence. */
  | { kind: 'state'; student: string | null; results: number };

const PAGE_TYPES = new Set<FeeCmd['type']>(['find', 'pick', 'back']);

const queue: FeeCmd[] = [];
const cmdListeners = new Set<() => void>();
const reportListeners = new Set<(r: FeeReport) => void>();

export const feeAssistBus = {
  dispatch(cmds: FeeCmd[]) {
    if (!cmds.length) return;
    // A new student search makes anything still waiting for the previous student stale.
    if (cmds.some((c) => c.type === 'find')) queue.length = 0;
    queue.push(...cmds);
    cmdListeners.forEach((l) => l());
  },

  /** Page-level commands (search / pick / back), removed from the queue. */
  takePage(): FeeCmd[] {
    const out = queue.filter((c) => PAGE_TYPES.has(c.type));
    if (out.length) {
      for (let i = queue.length - 1; i >= 0; i--) if (PAGE_TYPES.has(queue[i].type)) queue.splice(i, 1);
    }
    return out;
  },

  /** Form commands for the open student. Held back while a page-level command is still pending. */
  takeForm(): FeeCmd[] {
    if (queue.some((c) => PAGE_TYPES.has(c.type))) return [];
    return queue.splice(0, queue.length);
  },

  clear() {
    queue.length = 0;
  },

  onCommands(l: () => void) {
    cmdListeners.add(l);
    return () => {
      cmdListeners.delete(l);
    };
  },

  report(r: FeeReport) {
    reportListeners.forEach((l) => l(r));
  },

  onReport(l: (r: FeeReport) => void) {
    reportListeners.add(l);
    return () => {
      reportListeners.delete(l);
    };
  },
};

/** Soft pulse + scroll so the accountant sees which field the assistant just touched. */
export function flashAssistTarget(selector: string) {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.animate(
    [
      { boxShadow: '0 0 0 0 rgba(37,74,154,0.55)' },
      { boxShadow: '0 0 0 9px rgba(37,74,154,0)' },
    ],
    { duration: 1000, easing: 'ease-out' },
  );
}
