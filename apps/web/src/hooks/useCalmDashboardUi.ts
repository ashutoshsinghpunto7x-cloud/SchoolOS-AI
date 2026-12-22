import { useEffect } from 'react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useFeatureFlags } from '@/lib/featureFlags';
import { useNewDashboardUi } from './useNewDashboardUi';

const WINTER_FLAG = 'winter-theme-dashboards';
const REMEMBER_KEY = 'schoolos.calmDashboard';
const ROLES = new Set(['principal', 'incharge', 'reception', 'accountant']);

/**
 * The standard (non-winter) laptop look for Principal, Reception and Accountant: a grouped
 * left menu, the date in the header and calmer cards. It takes over as soon as the Ops Centre
 * flag "All Dashboards — Winter Theme" is switched off; while winter is on nothing changes.
 * Until the flags arrive it uses this laptop's last answer, so the menu does not jump about.
 */
export function useCalmDashboardUi(): boolean {
  const { user } = useAuth();
  const newUi = useNewDashboardUi();
  const { flags, isLoading } = useFeatureFlags();
  const winter = flags[WINTER_FLAG];

  useEffect(() => {
    if (winter === undefined) return;
    try { localStorage.setItem(REMEMBER_KEY, winter ? '0' : '1'); } catch { /* private mode */ }
  }, [winter]);

  if (!newUi || !user || !ROLES.has(user.role)) return false;
  if (winter !== undefined) return !winter;
  if (!isLoading) return true;
  try { return localStorage.getItem(REMEMBER_KEY) === '1'; } catch { return false; }
}
