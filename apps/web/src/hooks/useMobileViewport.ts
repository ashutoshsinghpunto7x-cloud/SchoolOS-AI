import { useEffect, useState, type CSSProperties } from 'react';

/**
 * Anchors a fixed floating panel (like AI assistant drawers) inside the
 * visible mobile `visualViewport` so opening the virtual keyboard never
 * pushes the panel off-screen or shifts the UI unpredictably.
 * Returns `undefined` on desktop (`>= 768px`) so desktop styles remain intact.
 */
export function useMobileFloatingPanelStyle(
  active: boolean,
  maxHeight = 540,
): CSSProperties | undefined {
  const [style, setStyle] = useState<CSSProperties | undefined>(undefined);

  useEffect(() => {
    if (!active) {
      setStyle(undefined);
      return;
    }

    const update = () => {
      if (window.innerWidth >= 768) {
        setStyle(undefined);
        return;
      }
      const vv = window.visualViewport;
      const topOffset = vv ? vv.offsetTop : 0;
      const vh = vv ? vv.height : window.innerHeight;
      const top = Math.round(topOffset + 10);
      const avail = Math.max(220, Math.round(vh - 20));
      setStyle({
        top: `${top}px`,
        bottom: 'auto',
        height: `${Math.min(maxHeight, avail)}px`,
        maxHeight: `${avail}px`,
      });
    };

    update();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [active, maxHeight]);

  return style;
}

/**
 * Global listener (called once in App.tsx) that exposes `--vv-top`, `--vv-height`,
 * and `html.mobile-kb-open` so every fixed modal/sheet across all dashboards stays
 * pinned inside the visible viewport above the mobile keyboard.
 */
export function useGlobalMobileKeyboardSync(): void {
  useEffect(() => {
    const isInput = (el: EventTarget | null) =>
      el instanceof HTMLElement &&
      (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

    const sync = () => {
      const root = document.documentElement;
      if (window.innerWidth >= 768) {
        root.classList.remove('mobile-kb-open');
        root.style.removeProperty('--vv-top');
        root.style.removeProperty('--vv-height');
        return;
      }
      const vv = window.visualViewport;
      const vh = vv ? vv.height : window.innerHeight;
      const top = vv ? vv.offsetTop : 0;
      const kbOpen = vh < window.innerHeight * 0.82 || isInput(document.activeElement);
      root.style.setProperty('--vv-top', `${Math.round(top)}px`);
      root.style.setProperty('--vv-height', `${Math.round(vh)}px`);
      root.classList.toggle('mobile-kb-open', kbOpen);
    };

    sync();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', sync);
    vv?.addEventListener('scroll', sync);
    document.addEventListener('focusin', sync);
    const onFocusOut = () => setTimeout(sync, 80);
    document.addEventListener('focusout', onFocusOut);
    window.addEventListener('resize', sync);
    return () => {
      vv?.removeEventListener('resize', sync);
      vv?.removeEventListener('scroll', sync);
      document.removeEventListener('focusin', sync);
      document.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('resize', sync);
    };
  }, []);
}
