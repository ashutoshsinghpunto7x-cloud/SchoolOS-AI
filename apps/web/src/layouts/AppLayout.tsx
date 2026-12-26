import { Suspense, useState, useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Topbar } from '@/components/topbar/Topbar';
import { NotificationNudge } from '@/features/notifications/components/NotificationNudge';
import { ReminderWatcher } from '@/features/reminders/components/ReminderWatcher';
import { HighPriorityMessageGate } from '@/features/internal-messages/components/HighPriorityMessageGate';
import { TeacherThemeProvider, useTeacherTheme } from '@/features/teacher-workspace/context/TeacherThemeContext';
import { PrincipalAssistantWidget } from '@/features/principal-assistant/components/PrincipalAssistantWidget';
import { LanguageProvider } from '@/context/LanguageContext';
import { RoleCompanion } from '@/features/companion/RoleCompanion';
import { cn } from '@/lib/utils';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useModuleAccessStatus } from '@/features/ops-center/hooks/useModuleAccess';
import { getActiveRestriction } from '@/lib/moduleAccess';
import { ModuleRestrictedNotice } from '@/components/ModuleRestrictedNotice';
import { FeedbackWidget } from '@/features/feedback/FeedbackWidget';
import { WhatsNewPopup } from '@/features/feedback/WhatsNewPopup';
import { GeoAutoCheckIn } from '@/features/employees/components/GeoAutoCheckIn';
import { ReceptionRail } from '@/features/reception/components/shell/ReceptionRail';
import { AccountantRail } from '@/features/accountant-workspace/components/shell/AccountantRail';
import { ReceptionSidebar } from '@/features/reception/components/shell/ReceptionSidebar';
import { AccountantSidebar } from '@/features/accountant-workspace/components/shell/AccountantSidebar';
import { PrincipalSidebar } from '@/features/principal/components/PrincipalSidebar';
import { useNewDashboardUi } from '@/hooks/useNewDashboardUi';
import { useCalmDashboardUi } from '@/hooks/useCalmDashboardUi';
import { usePhoneDashboardUi } from '@/hooks/usePhoneDashboardUi';
import { PhoneHomeHeader } from '@/features/phone-home/PhoneHomeHeader';
import { PhoneMenuSheet } from '@/features/phone-home/PhoneMenuSheet';
import '@/features/phone-home/phoneHome.css';
import { MobileDock } from './MobileDock';
import { SnowCanvas } from '@/features/teacher-workspace/winter/SnowCanvas';
import { useAmbientWinter } from '@/features/winter-ambient/useAmbientWinter';
import { WinterBanner } from '@/features/winter-ambient/WinterBanner';
import '@/features/winter-ambient/winterAmbient.css';
import '@/features/accountant-workspace/winter/accountantWinter.css';
import { useWinterAccountantHome } from '@/features/accountant-workspace/winter/useWinterAccountantHome';

// Inner layout — rendered inside TeacherThemeProvider so it can read the theme
function AppLayoutInner() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const { user } = useAuth();
  const isTeacher = user?.role === 'teacher';
  // Parent Workspace ships its own full-bleed shell (ParentLayout: header +
  // bottom nav) — same treatment as the teacher portal above.
  const isParentWorkspace = user?.role === 'parent';
  // Driver Dashboard is a single full-bleed mobile page (big Start/End Route
  // button) — same "no sidebar/topbar chrome" treatment as teacher/parent/accountant.
  const isDriver = user?.role === 'driver';
  const isReception = user?.role === 'reception';
  const isAccountant = user?.role === 'accountant';
  // Ops Centre "new-dashboard-ui" flag: off = laptops get the previous UI (no rail).
  const newUi = useNewDashboardUi();
  // Winter flag off = these three roles get the standard look, with the grouped left menu.
  const calm = useCalmDashboardUi();
  // Light-blue phone look for Principal, Accountant and Admin.
  const { phone: phoneUi, home: phoneHome } = usePhoneDashboardUi();
  const mainRef = useRef<HTMLElement>(null);

  // Read the shared theme — safe because this component is always wrapped in
  // TeacherThemeProvider (see AppLayout below); it applies the `.dark` class
  // app-wide (not just to teacher pages) so Principal's own theme toggle in
  // Settings also flips it here.
  const { theme } = useTeacherTheme();
  const isDark = theme === 'dark';

  // Seasonal winter look for every non-teacher dashboard (teacher has its own).
  const ambient = useAmbientWinter(user?.role);
  // The reception and accounts laptop dashboards have their own full-colour design, so no snow there.
  const winterOn = ambient.active && !isDark && !phoneHome && !((isReception || isAccountant) && newUi);
  // The accountant's laptop home gets its own snowy skin instead (accountantWinter.css, laptops only).
  const accountantWinter = ambient.active && !isDark && isAccountant && newUi;
  // ...and its home itself is drawn as the winter picture, with its own top bar and rail.
  const winterHome = useWinterAccountantHome();

  // Ops Center > Module Access — if the current page's module is currently
  // restricted, swap only the page content for a notice; sidebar/topbar and
  // every other module stay exactly as they were.
  const { data: moduleRestrictedStatus } = useModuleAccessStatus();
  const activeRestriction = getActiveRestriction(location.pathname, moduleRestrictedStatus);

  // Close sidebar on route change (mobile)
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  // `main` (not window) is the actual scroll container here, and React Router
  // never resets its scrollTop on navigation — so leaving a page scrolled down
  // and opening a new one left that new page's header off-screen until the
  // user manually scrolled back up.
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [location.pathname]);

  // Open sidebar by default on desktop
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 1024) setSidebarOpen(false);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return (
    <div className={cn(
      "flex h-screen h-[100dvh] overflow-hidden font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]",
      winterOn && 'tw-ambient',
      accountantWinter && 'acc-winter',
      phoneHome
        ? "ph-bg"
        : isDriver
        ? "bg-white"
        : isDark
          ? (isTeacher ? "teacher-aurora-bg" : "bg-[#0B0C12]")
          : "bg-[#FBF8F3]"
    )}>
      {winterOn && <SnowCanvas />}
      {/* Parents get their own bell and sheets in their own language. */}
      {!isParentWorkspace && <NotificationNudge />}
      <ReminderWatcher />
      <HighPriorityMessageGate />
      {(user?.role === 'principal' || user?.role === 'incharge' || user?.role === 'admin') && <PrincipalAssistantWidget />}
      <RoleCompanion />
      <FeedbackWidget />
      {!isParentWorkspace && <WhatsNewPopup />}
      <GeoAutoCheckIn />
      {phoneUi && <PhoneMenuSheet />}

      {/* Backdrop — mobile-only, since the sidebar is permanently docked on desktop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/20 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left sidebar removed — all workspace roles use the Chrome-like Topbar 9-dot launcher
          on desktop and the sticky bottom capsule dock on mobile. */}
      {calm && (isReception ? <ReceptionSidebar /> : isAccountant ? <AccountantSidebar /> : <PrincipalSidebar />)}
      {isReception && newUi && !calm && <ReceptionRail />}
      {isAccountant && newUi && !calm && !winterHome && <AccountantRail />}
      <div className="flex flex-1 flex-col min-h-0 min-w-0">
        {phoneHome ? <PhoneHomeHeader /> : !isParentWorkspace && !isDriver && !winterHome && (
          <Topbar onMenuToggle={() => setSidebarOpen(prev => !prev)} />
        )}

        <main ref={mainRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col">
          {activeRestriction ? (
            <ModuleRestrictedNotice restriction={activeRestriction} />
          ) : (
            <Suspense fallback={
              <div className="flex flex-1 items-center justify-center py-24">
                <Loader2 className="w-7 h-7 text-blue-500 animate-spin" />
              </div>
            }>
              {winterOn && <WinterBanner firstName={user?.firstName ?? ''} />}
              <Outlet />
            </Suspense>
          )}
        </main>

        {/* Mobile capsule dock — role-aware (see MobileDock): each role gets shortcuts to its own screens. */}
        {!isParentWorkspace && !isDriver && <MobileDock />}
      </div>
    </div>
  );
}

// Dark mode is scoped to the teacher workspace only — the `dark` class is applied
// by TeacherThemeProvider's wrapper div, so no other role is ever affected.
// We always render TeacherThemeProvider (not just for teachers) so AppLayoutInner
// can safely call useTeacherTheme() — the hook returns light/no-op for other roles.
export const AppLayout = () => (
  <TeacherThemeProvider>
    <LanguageProvider>
      <AppLayoutInner />
    </LanguageProvider>
  </TeacherThemeProvider>
);
