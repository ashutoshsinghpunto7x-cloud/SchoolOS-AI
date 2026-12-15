import { useCallback, useEffect, useRef, useState } from 'react';

const HOLD_MS = 350;      // touch: press-and-hold before dragging starts
const MOUSE_SLOP_PX = 6;  // mouse: movement before a press becomes a drag
const TOUCH_SLOP_PX = 10; // touch: movement during the hold = the user is scrolling

function readOrder(key: string): string[] | null {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) && parsed.every((x) => typeof x === 'string') ? parsed : null;
  } catch {
    return null;
  }
}

/** Saved order first, then any ids that are new since it was saved. */
function merge(saved: string[] | null, ids: string[]): string[] {
  if (!saved) return ids;
  const known = saved.filter((id) => ids.includes(id));
  return [...known, ...ids.filter((id) => !known.includes(id))];
}

/**
 * Drag-to-rearrange for a grid of tiles, with mouse and touch. Each tile
 * spreads `bind(id)` and carries `data-drag-id={id}`. Mouse: press and move.
 * Touch: press and hold, then drag (a quick swipe still scrolls the page).
 * The order is saved in localStorage under `storageKey`.
 */
export function useDragReorder(storageKey: string, ids: string[]) {
  const idsKey = ids.join('|');
  const [order, setOrder] = useState<string[]>(() => merge(readOrder(storageKey), ids));
  const [dragging, setDragging] = useState<string | null>(null);

  useEffect(() => {
    setOrder(merge(readOrder(storageKey), ids));
  }, [storageKey, idsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const press = useRef<{ id: string; x: number; y: number; type: string; timer?: number; active: boolean } | null>(null);
  const justDragged = useRef(false);
  const orderRef = useRef(order);
  orderRef.current = order;

  const persist = useCallback((next: string[]) => {
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* private mode */ }
  }, [storageKey]);

  const end = useCallback(() => {
    const p = press.current;
    if (p?.timer) window.clearTimeout(p.timer);
    if (p?.active) {
      persist(orderRef.current);
      justDragged.current = true;
      window.setTimeout(() => { justDragged.current = false; }, 0);
    }
    press.current = null;
    setDragging(null);
  }, [persist]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const p = press.current;
      if (!p) return;
      const dist = Math.hypot(e.clientX - p.x, e.clientY - p.y);
      if (!p.active) {
        if (p.type === 'mouse' && dist > MOUSE_SLOP_PX) {
          p.active = true;
          setDragging(p.id);
        } else if (p.type !== 'mouse' && dist > TOUCH_SLOP_PX) {
          end(); // moved before the hold finished — that's a scroll
          return;
        } else {
          return;
        }
      }
      const over = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-drag-id]');
      const target = over?.dataset.dragId;
      if (!target || target === p.id) return;
      setOrder((cur) => {
        const from = cur.indexOf(p.id);
        const to = cur.indexOf(target);
        if (from < 0 || to < 0) return cur;
        const next = [...cur];
        next.splice(from, 1);
        next.splice(to, 0, p.id);
        return next;
      });
    };
    // While a touch drag is active, stop the page from scrolling under the finger.
    const onTouchMove = (e: TouchEvent) => { if (press.current?.active) e.preventDefault(); };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, [end]);

  const bind = (id: string) => ({
    'data-drag-id': id,
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      const p = { id, x: e.clientX, y: e.clientY, type: e.pointerType, active: false } as NonNullable<typeof press.current>;
      if (e.pointerType !== 'mouse') {
        p.timer = window.setTimeout(() => {
          if (press.current !== p) return;
          p.active = true;
          setDragging(id);
          navigator.vibrate?.(15);
        }, HOLD_MS);
      }
      press.current = p;
    },
    // Swallow the click that ends a drag so the tile doesn't also open.
    onClickCapture: (e: React.MouseEvent) => {
      if (justDragged.current) { e.preventDefault(); e.stopPropagation(); }
    },
    onContextMenu: (e: React.MouseEvent) => { if (e.nativeEvent instanceof PointerEvent && e.nativeEvent.pointerType !== 'mouse') e.preventDefault(); },
  });

  const reset = useCallback(() => {
    try { localStorage.removeItem(storageKey); } catch { /* ignore */ }
    setOrder(ids);
  }, [storageKey, idsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const customised = order.join('|') !== idsKey;

  return { order, dragging, bind, reset, customised };
}
