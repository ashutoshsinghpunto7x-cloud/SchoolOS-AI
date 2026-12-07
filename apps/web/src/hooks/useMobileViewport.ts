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
