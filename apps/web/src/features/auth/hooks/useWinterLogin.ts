import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { featureFlagsApi } from '@/lib/featureFlags/featureFlags.api';
import { useIsDesktop } from '@/hooks/useIsDesktop';

const KEY = 'schoolos.winterLogin';
const WAIT_MS = 1500;

/**
 * Whether the sign-in page shows its winter look (Ops Centre flag `winter-login-page`).
 * Laptops and desktops only. The last answer is remembered so the page opens in the right
 * look at once; on a first visit we wait briefly, then fall back to the standard page if the
 * server is slow to wake.
 */
export function useWinterLogin(): 'on' | 'off' | 'pending' {
  const desktop = useIsDesktop();
  const [remembered] = useState(() => localStorage.getItem(KEY));
  const [gaveUp, setGaveUp] = useState(false);
  const { data, isError } = useQuery({
    queryKey: ['feature-flags', 'public'],
    queryFn: featureFlagsApi.evaluatePublic,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const live = data ? !!data['winter-login-page'] : undefined;

  useEffect(() => {
    if (live !== undefined) localStorage.setItem(KEY, live ? '1' : '0');
  }, [live]);
  useEffect(() => {
    const t = setTimeout(() => setGaveUp(true), WAIT_MS);
    return () => clearTimeout(t);
  }, []);

  if (!desktop) return 'off';
  const on = live ?? (remembered === null ? undefined : remembered === '1');
  if (on === undefined) return isError || gaveUp ? 'off' : 'pending';
  return on ? 'on' : 'off';
}
