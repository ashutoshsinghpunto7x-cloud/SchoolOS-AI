import { useLocation } from 'react-router-dom';
import type { UserRole } from '@schoolos/types';
import { useFeature } from '@/lib/featureFlags/FeatureFlagProvider';
import { getHomePathForRole } from '@/features/auth/utils/roleHome';

/**
 * Winter look for every dashboard except the teacher's (which has its own richer
 * version under teacher-workspace/winter). It is an "ambient" layer — snow,
 * frosted cards, icy backdrop — applied by AppLayout on each role's dashboard
 * home page only, so tables/forms elsewhere are untouched.
 *
 * Single switch: the Ops Centre flag `winter-theme-dashboards`. Users have no
 * toggle of their own.
 */

/** Roles whose dashboard does not get the ambient look. Teacher and parent have their
 *  own winter scenes; driver is a single full-bleed page. */
const EXCLUDED: UserRole[] = ['teacher', 'parent', 'driver'];

export function useAmbientWinter(role: UserRole | undefined) {
  const { pathname } = useLocation();
  const allowed = useFeature('winter-theme-dashboards');

  const home = role ? getHomePathForRole(role) : '';
  const clean = pathname.replace(/\/+$/, '') || '/';
  // Admin also lands on /reception, which is a dashboard in its own right.
  const onDashboard = !!role && !EXCLUDED.includes(role)
    && (clean === home || (role === 'admin' && clean === '/reception'));

  return {
    /** Actually render the winter look. */
    active: allowed && onDashboard,
  };
}
