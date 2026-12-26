import { useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { getHomePathForRole } from '@/features/auth/utils/roleHome';
import { useFeatureFlags } from '@/lib/featureFlags';
import { NEW_DASHBOARD_UI_FLAG } from './useNewDashboardUi';

const ROLES = new Set(['principal', 'incharge', 'accountant', 'admin']);
const query = () => window.matchMedia('(max-width: 767.98px)');

const useIsPhone = (): boolean =>
  useSyncExternalStore(
    (onChange) => {
      const mq = query();
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    () => query().matches,
  );

/**
 * The light-blue phone look for Principal, Accountant and Admin. It shares the Ops Centre
 * "new-dashboard-ui" switch with the laptop redesign, so one rollback covers both.
 * `phone`: this person gets the new bottom bar and menu. `home`: they are on their home
 * screen, which also gets the new header and background.
 */
export function usePhoneDashboardUi(): { phone: boolean; home: boolean } {
  const { user } = useAuth();
  const isPhone = useIsPhone();
  const { pathname } = useLocation();
  const { flags } = useFeatureFlags();
  const phone = isPhone && !!user && ROLES.has(user.role) && flags[NEW_DASHBOARD_UI_FLAG] !== false;
  const clean = pathname.replace(/\/+$/, '') || '/';
  return { phone, home: phone && clean === getHomePathForRole(user!.role) };
}
