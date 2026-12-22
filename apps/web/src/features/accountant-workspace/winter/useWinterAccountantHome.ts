import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useAmbientWinter } from '@/features/winter-ambient/useAmbientWinter';
import { useTeacherTheme } from '@/features/teacher-workspace/context/TeacherThemeContext';
import { useNewDashboardUi } from '@/hooks/useNewDashboardUi';

/**
 * True when the accountant's laptop home is drawn as the winter picture (WinterAccountantHome):
 * the Ops Centre winter flag is on, the new laptop UI is on, the theme is light, and this is the
 * home itself (not its invoice / other-payment forms). That screen brings its own top bar and rail,
 * so AppLayout leaves out the usual ones.
 */
export function useWinterAccountantHome(): boolean {
  const { user } = useAuth();
  const ambient = useAmbientWinter(user?.role);
  const newUi = useNewDashboardUi();
  const { theme } = useTeacherTheme();
  const [params] = useSearchParams();
  const tab = params.get('tab');
  return user?.role === 'accountant' && newUi && ambient.active && theme !== 'dark'
    && tab !== 'invoice' && tab !== 'other-payment';
}
