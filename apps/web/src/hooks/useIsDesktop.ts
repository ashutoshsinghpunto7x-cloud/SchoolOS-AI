import { useSyncExternalStore } from 'react';

const query = () => window.matchMedia('(min-width: 1024px)');

/** True from Tailwind's `lg` breakpoint up, for the rare thing CSS alone cannot switch. */
export const useIsDesktop = (): boolean =>
  useSyncExternalStore(
    (onChange) => {
      const mq = query();
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    () => query().matches,
  );
