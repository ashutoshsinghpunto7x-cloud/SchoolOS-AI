import { useFeatureFlags } from '@/lib/featureFlags';
import { useIsDesktop } from './useIsDesktop';

/** Ops Centre switch for the redesigned laptop dashboards (Principal, Reception, Accountant). */
export const NEW_DASHBOARD_UI_FLAG = 'new-dashboard-ui';

/**
 * True when the new laptop dashboard should show: on a laptop, and the Ops Centre
 * flag not switched off. Unlike useFeature() this counts "still loading" and
 * "flag missing" as ON, so everyone keeps the new UI without a flash of the old
 * one; Emergency Rollback (flag off) sends every laptop back to the previous UI.
 */
export function useNewDashboardUi(): boolean {
  const isDesktop = useIsDesktop();
  const { flags } = useFeatureFlags();
  return isDesktop && flags[NEW_DASHBOARD_UI_FLAG] !== false;
}
