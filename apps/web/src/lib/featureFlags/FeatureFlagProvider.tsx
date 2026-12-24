import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useAuthContext } from '@/features/auth/context/AuthContext';
import { featureFlagsApi } from './featureFlags.api';

const POLL_INTERVAL_MS = 60_000;
/** Longest a first visit waits for the flags before opening with the standard look. */
const FIRST_LOAD_WAIT_MS = 8_000;

const rememberKey = (userId: string) => `schoolos.featureFlags:${userId}`;

function readRemembered(userId: string | undefined): Record<string, boolean> | undefined {
  if (!userId) return undefined;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(rememberKey(userId)) ?? 'null');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, boolean>)
      : undefined;
  } catch {
    return undefined; // private mode or a damaged entry
  }
}

interface FeatureFlagContextValue {
  flags: Record<string, boolean>;
  isLoading: boolean;
}

const FeatureFlagContext = createContext<FeatureFlagContextValue>({ flags: {}, isLoading: true });

/**
 * Flags decide which look a dashboard opens in (winter / standard / previous UI), so nothing is
 * drawn until they are known; otherwise one look shows for a moment and is then swapped for another.
 * This user's last answer on this device is used at once and refreshed in the background. Only a
 * first visit waits for the server, and never longer than FIRST_LOAD_WAIT_MS.
 */
export function FeatureFlagProvider({ children }: { children: ReactNode }) {
  const userId = useAuthContext().user?.userId;
  const remembered = useMemo(() => readRemembered(userId), [userId]);
  const [gaveUp, setGaveUp] = useState(false);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['feature-flags', 'evaluate'],
    queryFn: featureFlagsApi.evaluate,
    refetchInterval: POLL_INTERVAL_MS,
    refetchOnWindowFocus: false,
    staleTime: POLL_INTERVAL_MS,
  });

  useEffect(() => {
    if (!userId || !data) return;
    try { localStorage.setItem(rememberKey(userId), JSON.stringify(data)); } catch { /* private mode */ }
  }, [userId, data]);

  useEffect(() => {
    const t = setTimeout(() => setGaveUp(true), FIRST_LOAD_WAIT_MS);
    return () => clearTimeout(t);
  }, []);

  const flags = data ?? remembered;
  if (!flags && !isError && !gaveUp) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#FBF8F3]" role="status" aria-label="Loading">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
      </div>
    );
  }

  return (
    <FeatureFlagContext.Provider value={{ flags: flags ?? {}, isLoading: !flags && isLoading }}>
      {children}
    </FeatureFlagContext.Provider>
  );
}

/** True when a flag is on (live answer, or this user's last known one until it arrives);
 *  false if it is unset, off or unknown. */
export function useFeature(key: string): boolean {
  const { flags } = useContext(FeatureFlagContext);
  return !!flags[key];
}

export function useFeatureFlags(): FeatureFlagContextValue {
  return useContext(FeatureFlagContext);
}
