import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from './snowBus';
import { SnowDrift } from './snowDrift';

/**
 * Interactive winter snow for the teacher dashboard (see snowDrift.ts):
 * snow piles on the cards, shake to knock it off, snowballs, and a little
 * snowplow that clears it. Render it as a direct child of the dashboard root;
 * the nearest <main> scroll container bounds where piles are shown.
 */
export function SnowDriftCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const root = canvas?.parentElement;
    if (!canvas || !root || prefersReducedMotion()) return;
    const viewport = root.closest('main') ?? document.documentElement;
    let engine: SnowDrift | null = null;
    try {
      engine = new SnowDrift({ canvas, root, viewport });
      engine.start();
    } catch {
      engine = null; // no 2D canvas — the dashboard simply shows without snow
    }
    return () => engine?.destroy();
  }, []);

  return <canvas ref={ref} className="tw-fx" aria-hidden="true" />;
}
