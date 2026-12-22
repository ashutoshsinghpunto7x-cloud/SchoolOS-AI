import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Menu, ArrowLeft, ChevronRight, ChevronDown, Clock, Settings, ShieldCheck, Sparkles, LogOut, Headphones, MessageSquarePlus } from 'lucide-react';
import { AvatarPickerModal, MyAvatar } from '@/components/avatars/StaffAvatarCatalog';
import { cn } from '@/lib/utils';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import { StaffChatButton } from '@/features/internal-messages/components/StaffChatButton';
import { ReminderPanel } from '@/features/reminders/components/ReminderPanel';
import { PrincipalSearchBar } from '@/features/principal/components/PrincipalSearchBar';
import { AppLauncherModal } from './AppLauncherModal';
import { ReceptionTopNav } from '@/features/reception/components/shell/ReceptionTopNav';
import { AccountantTopNav } from '@/features/accountant-workspace/components/shell/AccountantTopNav';
import { useTeacherTheme } from '@/features/teacher-workspace/context/TeacherThemeContext';
import { ACCOUNTANT_HERO_GRADIENT_STYLE } from '@/features/accountant-workspace/gradient';
import { SUPPORT_PHONE } from '@/lib/support';
import { SiriMiniOrb } from '@/features/companion/CompanionBuddy';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { getHomePathForRole } from '@/features/auth/utils/roleHome';
import { goBackOrFallback } from '@/lib/navigation';
import { useNewDashboardUi } from '@/hooks/useNewDashboardUi';
import { useCalmDashboardUi } from '@/hooks/useCalmDashboardUi';
import { DeskHeader } from '@/components/dashboard/shell/DeskHeader';
import { openFeedback } from '@/features/feedback/openFeedback';
import fnicLogo from '@/assets/illustrations/fnic-logo.jpg';

const WORKSPACE_LABELS: Record<string, string> = {
  '/reception': 'Front Desk',
  '/students': 'Students',
  '/communication': 'Communication',
  '/ai-assistant': 'AI Assistant',
  '/administration': 'Administration',
  '/settings': 'Settings',
  '/accountant': 'Accountant Workspace',
  '/principal': 'Principal Dashboard',
};

/** Shown beside the avatar in the standard (non-winter) laptop header. */
const CALM_ROLE_LABELS: Record<string, string> = {
  principal: 'Principal', incharge: 'Incharge', reception: 'Receptionist', accountant: 'Accountant',
};

const getLabel = (pathname: string, schoolName?: string): string => {
  const key = Object.keys(WORKSPACE_LABELS).find((k) => pathname.startsWith(k));
  return key ? WORKSPACE_LABELS[key] : schoolName || 'FNIC';
};

const getSubLabel = (pathname: string): string | null => {
  if (/\/students\/[^/]+\/communications/.test(pathname)) return 'Communications';
  if (/\/students\/[^/]+\/edit/.test(pathname)) return 'Edit Student';
  if (/\/students\/[^/]+$/.test(pathname)) return 'Profile';
  if (pathname === '/students/new') return 'New Admission';
  return null;
};

const formatDate = (d: Date): string =>
  d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

const formatTime = (d: Date): string =>
  d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });

// 12-hour clock + long-form date for the principal's combined topbar pill.
const formatTime12h = (d: Date): string =>
  d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });

// Mobile top bar shows the day + date (the greeting lives in the page body and
// scrolls away with it, so the bar stays a stable, useful anchor).
const formatDayDateShort = (d: Date): string =>
  d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });

const formatDateLong = (d: Date): string =>
  d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long',
    timeZone: 'Asia/Kolkata',
  }).replace(/^(\w+), (.+)$/, '$2, $1');

// ── Live IST clock ────────────────────────────────────────────────────────────

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

// ── Mini calendar popover ─────────────────────────────────────────────────────

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function MiniCalendar({ today, onClose }: { today: Date; onClose: () => void }) {
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  function goPrevMonth() {
    if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); } else { setViewMonth((m) => m - 1); }
  }
  function goNextMonth() {
    if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); } else { setViewMonth((m) => m + 1); }
  }

  return (
    <div
      ref={ref}
      className="absolute right-0 top-[calc(100%+8px)] z-50 w-72 bg-white rounded-2xl border border-[#E8E8E8] shadow-[0_16px_48px_rgba(0,0,0,0.14)] p-4"
    >
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={goPrevMonth}
          className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-500 transition-colors"
          aria-label="Previous month"
        >
          <ChevronRight className="w-4 h-4 rotate-180" strokeWidth={2} />
        </button>
        <p className="text-[13px] font-semibold text-gray-900">{monthLabel}</p>
        <button
          type="button"
          onClick={goNextMonth}
          className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-500 transition-colors"
          aria-label="Next month"
        >
          <ChevronRight className="w-4 h-4" strokeWidth={2} />
        </button>
      </div>

      <div className="grid grid-cols-7 mb-1">
        {WEEKDAY_LABELS.map((d, i) => (
          <div key={i} className="text-[10px] font-semibold text-gray-400 text-center h-7 flex items-center justify-center">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-1">
        {cells.map((d, i) => {
          const isToday =
            d !== null &&
            d === today.getDate() &&
            viewMonth === today.getMonth() &&
            viewYear === today.getFullYear();
          return (
            <div key={i} className="h-8 flex items-center justify-center">
              {d !== null && (
                <span
                  className={cn(
                    'w-7 h-7 flex items-center justify-center text-[12px] rounded-full transition-colors',
                    isToday ? 'bg-[#1B2A4E] text-white font-bold' : 'text-gray-700 hover:bg-gray-100',
                  )}
                >
                  {d}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}


// ── Profile dropdown (principal) ───────────────────────────────────────────────
// Principal's Settings link lives here instead of the sidebar — see Sidebar.tsx.

export function ProfileMenu({ displayName, roleLabel, showSettings, onPickAvatar, onClose }: { displayName: string; roleLabel: string; showSettings: boolean; onPickAvatar?: () => void; onClose: () => void }) {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The principal topbar mounts this menu in BOTH its desktop and mobile
    // headers (one is display:none) against the same open-state. Each instance
    // used to treat a click inside the other as "outside" and close the menu
    // on mousedown — before the item's click could fire, so Settings / Change
    // Password / Contact Support / Log Out all appeared dead. Only a click
    // outside every profile menu counts as outside.
    function handleClick(e: MouseEvent) {
      const target = e.target as Element | null;
      if (target?.closest?.('[data-profile-menu]')) return;
      if (ref.current && !ref.current.contains(target as Node)) onClose();
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      data-profile-menu
      className="absolute right-0 top-[calc(100%+8px)] z-50 w-60 bg-white rounded-2xl border border-[#E8E8E8] shadow-[0_16px_48px_rgba(0,0,0,0.14)] overflow-hidden py-1.5"
    >
      <div className="px-4 py-2.5 border-b border-gray-50">
        <p className="text-sm font-semibold text-gray-900 truncate">{displayName}</p>
        <p className="text-xs text-gray-400">{roleLabel}</p>
      </div>
      {showSettings && (
        <>
          <button
            type="button"
            onClick={() => { onClose(); navigate('/settings'); }}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors text-left"
          >
            <Settings className="w-4 h-4 text-gray-400" />
            Settings
          </button>
          <button
            type="button"
            onClick={() => { onClose(); navigate('/principal/change-password'); }}
            className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors text-left"
          >
            <ShieldCheck className="w-4 h-4 text-gray-400" />
            Change Password
          </button>
        </>
      )}
      {onPickAvatar && (
        <button
          type="button"
          onClick={() => { onClose(); onPickAvatar(); }}
          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors text-left"
        >
          <Sparkles className="w-4 h-4 text-gray-400" />
          Choose avatar
        </button>
      )}
      <button
        type="button"
        onClick={() => { onClose(); openFeedback(); }}
        className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors text-left"
      >
        <MessageSquarePlus className="w-4 h-4 text-gray-400" />
        Feedback
      </button>
      <button
        type="button"
        onClick={() => { onClose(); window.location.href = `tel:${SUPPORT_PHONE}`; }}
        className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors text-left"
      >
        <Headphones className="w-4 h-4 text-gray-400" />
        <span className="flex-1">Contact Support</span>
        <span className="text-xs text-gray-400">{SUPPORT_PHONE}</span>
      </button>
      <div className="border-t border-gray-50 mt-1 pt-1">
        <button
          type="button"
          onClick={() => { onClose(); void logout(); }}
          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors text-left"
        >
          <LogOut className="w-4 h-4" />
          Log Out
        </button>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

interface TopbarProps {
  onMenuToggle: () => void;
}

export const Topbar = ({ onMenuToggle }: TopbarProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAccountant = user?.role === 'accountant';
  const isTeacher = user?.role === 'teacher';
  const isReception = user?.role === 'reception';
  // Ops Centre "new-dashboard-ui" flag: off = reception/accountant laptops get the previous top bar.
  const newUi = useNewDashboardUi();
  const calm = useCalmDashboardUi();
  // 'incharge' mirrors 'principal' 1:1 today — same topbar behavior.
  const isPrincipal = user?.role === 'principal' || user?.role === 'incharge';
  // Reception, Administration, and any other role landing on this generic
  // Topbar (i.e. not teacher/parent/accountant/driver, each of which has its
  // own chrome) still needs a way to reach Contact Support + Log Out, so the
  // avatar opens the same dropdown as the principal's, minus the
  // principal-only Settings/Change Password links.
  const hasProfileMenu = isPrincipal || (!isTeacher && !isAccountant && !!user);
  const ROLE_LABELS: Record<string, string> = {
    incharge: 'Incharge',
    principal: 'Principal & Director',
    reception: 'Front Desk',
    admin: 'Administrator',
    teacher: 'Teacher',
    accountant: 'Accountant',
    academic_coordinator: 'Academic Coordinator',
  };
  // Accountant, Teacher, and Principal all share the same pill/chip topbar
  // treatment, rendered in the same purple accent.
  const usePillTopbar = isAccountant || isTeacher || isPrincipal;
  const isAccountantDashboard = isAccountant && location.pathname === '/accountant';
  // Principal dashboard folds its date/greeting into the Daily Command Centre
  // card instead — the topbar breadcrumb would just repeat it. The accountant
  // dashboard's own purple hero shows the same greeting, so its breadcrumb is
  // skipped the same way (previously it duplicated "Good morning, Name" here
  // AND in the hero below it).
  const isPrincipalDashboard = isPrincipal && location.pathname === '/principal';
  const { data: schoolSettings } = useSchoolSettings();
  const section = getLabel(location.pathname, schoolSettings?.schoolName);
  const subLabel = isAccountantDashboard ? null : getSubLabel(location.pathname);
  // The attendance-marking page has its own dense header row (date, undo,
  // edit) directly below this bar — its own back arrow was competing with
  // that row for space, so it lives here instead, next to the breadcrumb.
  const showTeacherBackButton = isTeacher && /^\/teacher\/attendance\//.test(location.pathname);

  const now = useNow();
  const date = isPrincipal ? formatDateLong(now) : formatDate(now);
  const time = isPrincipal ? formatTime12h(now) : formatTime(now);

  const [calendarOpen, setCalendarOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [appLauncherOpen, setAppLauncherOpen] = useState(false);
  const launcherBtnRef = useRef<HTMLButtonElement>(null);
  const { theme } = useTeacherTheme();

  useEffect(() => {
    const handleToggleGrid = () => setAppLauncherOpen((v) => !v);
    window.addEventListener('fnic:toggle-app-grid', handleToggleGrid);
    return () => window.removeEventListener('fnic:toggle-app-grid', handleToggleGrid);
  }, []);

  const initials = user
    ? `${user.firstName[0] ?? ''}${user.lastName[0] ?? ''}`.toUpperCase()
    : '?';
  const displayName = user ? `${user.firstName} ${user.lastName}` : '';

  const isTeacherDark = isTeacher && theme === 'dark';

  const useChromeTopbar = true;
  const homePath = user?.role ? getHomePathForRole(user.role) : '/';
  const isAtHome =
    location.pathname === homePath ||
    (user?.role === 'admin' && (location.pathname === '/administration' || location.pathname === '/reception'));

  // Chrome-like Topbar & Mobile Header (used by Principal, Admin, Reception, Coordinator, Teacher, Accountant, etc.)
  if (useChromeTopbar) {
    const desktopAccount = (
      <div className={cn('relative', calm && 'flex items-center gap-2.5')} data-profile-menu>
        <button
          type="button"
          onClick={() => setProfileMenuOpen((v) => !v)}
          aria-label="Open account menu"
          aria-expanded={profileMenuOpen}
          className={cn(
            calm || isReception || isAccountant ? 'w-11 h-11' : 'w-[42px] h-[42px]',
            'rounded-full font-bold text-[13px] flex items-center justify-center shadow-xs cursor-pointer hover:ring-2 hover:ring-[#D9822B]/40 transition-all select-none',
            user?.avatarPreset ? 'bg-transparent' : 'bg-[#1B2A4E] text-[#F5B332]',
          )}
          title={`${displayName} · ${ROLE_LABELS[user?.role ?? ''] ?? 'Staff'}`}
        >
          {user?.avatarPreset ? <MyAvatar size={calm || isReception || isAccountant ? 44 : 42} /> : initials}
        </button>
        {calm && (
          <button type="button" tabIndex={-1} onClick={() => setProfileMenuOpen((v) => !v)} className="max-w-[120px] text-left text-[14px] leading-[18px] cursor-pointer">
            <span className="block truncate font-semibold text-[#1B2A4E]">{user?.firstName}</span>
            <span className="block truncate text-[#55607A]">{CALM_ROLE_LABELS[user?.role ?? ''] ?? 'Staff'}</span>
          </button>
        )}
        {profileMenuOpen && (
          <ProfileMenu
            displayName={displayName}
            roleLabel={ROLE_LABELS[user?.role ?? ''] ?? 'Staff'}
            showSettings={isPrincipal || user?.role === 'admin'}
            onPickAvatar={() => setAvatarPickerOpen(true)}
            onClose={() => setProfileMenuOpen(false)}
          />
        )}
      </div>
    );
    return (
      <>
        {/* Reception and accounts swap this bar for a text menu on laptops; their left rail comes from AppLayout. */}
        {isReception && newUi && !calm && <ReceptionTopNav account={desktopAccount} />}
        {isAccountant && newUi && !calm && <AccountantTopNav account={desktopAccount} />}
        {calm && (
          <>
            <DeskHeader home={homePath} monthFirst={isAccountant} search={isPrincipal} account={desktopAccount} />
            {isPrincipal && <AppLauncherModal isOpen={appLauncherOpen} onClose={() => setAppLauncherOpen(false)} />}
          </>
        )}

        {/* Desktop Top App Bar (Exact 76px Spec Match) */}
        {!calm && <header className={cn("hidden md:flex h-[76px] shrink-0 bg-white border-b border-[#E8E2D6] px-7 items-center justify-between sticky top-0 z-40 shadow-[0_1px_3px_rgba(27,42,78,0.03)] font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]", (isReception || isAccountant) && newUi && 'lg:hidden')}>
          {/* Left: Back button (when on inner screen) + Logo + Title */}
          <div className="flex items-center gap-2.5 min-w-[230px] shrink-0">
            {!isAtHome && (
              <button
                type="button"
                onClick={() => goBackOrFallback(navigate, homePath)}
                aria-label="Go back to previous screen"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-[#FBF8F3] hover:bg-[#EFEAE0] border border-[#E8E2D6] text-[#1B2A4E] text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" strokeWidth={2.2} />
                <span>Back</span>
              </button>
            )}
            <div
              className="flex items-center gap-3 cursor-pointer min-w-0"
              onClick={() => navigate(homePath)}
            >
              <img
                src={schoolSettings?.logoUrl || fnicLogo}
                alt="School logo"
                className="w-[42px] h-[42px] rounded-full object-contain block shadow-xs bg-white shrink-0"
              />
              <div className="flex flex-col min-w-0">
                <b
                  className="text-[17px] font-bold text-[#1B2A4E] tracking-tight leading-tight truncate"
                  title={schoolSettings?.schoolName}
                >
                  {schoolSettings?.schoolName || 'SchoolOS'}
                </b>
                <span className="text-[10px] font-semibold text-[#55607A] tracking-wider uppercase">
                  SchoolOS
                </span>
              </div>
            </div>
          </div>

          {/* Centered Search Bar (Max Width: 640px, Height: 48px, Radius: 24px) */}
          <PrincipalSearchBar />

          {/* Right Controls: 9-Dot Launcher Button + Avatar + Sign Out */}
          <div className="min-w-[230px] flex justify-end items-center gap-2.5 shrink-0 relative">
            <StaffChatButton size="lg" />
            <NotificationBell />
            <button
              ref={launcherBtnRef}
              type="button"
              id="app-grid-btn"
              onClick={() => setAppLauncherOpen((v) => !v)}
              aria-label="All sections"
              className="w-[46px] h-[46px] rounded-full bg-[#E8EDF8] hover:bg-[#DCE4F5] active:scale-95 transition-all flex items-center justify-center cursor-pointer shadow-xs"
              title="Open Application Launcher Grid"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="#1B2A4E">
                <circle cx="5" cy="5" r="2" />
                <circle cx="12" cy="5" r="2" />
                <circle cx="19" cy="5" r="2" />
                <circle cx="5" cy="12" r="2" />
                <circle cx="12" cy="12" r="2" />
                <circle cx="19" cy="12" r="2" />
                <circle cx="5" cy="19" r="2" />
                <circle cx="12" cy="19" r="2" />
                <circle cx="19" cy="19" r="2" />
              </svg>
            </button>

            <button
              type="button"
              data-siri-orb="true"
              onClick={() => window.dispatchEvent(new CustomEvent('schoolos:toggle-assistant'))}
              aria-label="Open SchoolOS AI Assistant"
              title="SchoolOS AI Assistant"
              className="w-10 h-10 rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <SiriMiniOrb className="!w-9 !h-9" />
            </button>

            {desktopAccount}
          </div>

          <AppLauncherModal
            isOpen={appLauncherOpen}
            onClose={() => setAppLauncherOpen(false)}
            buttonRef={launcherBtnRef}
          />
        </header>}

        {/* Mobile Top Header (Compact Height: 52px) */}
        <header className="flex md:hidden h-[52px] shrink-0 bg-[#FBF8F3] px-3.5 items-center justify-between border-b border-[#E8E2D6]/60 font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            {!isAtHome && (
              <button
                type="button"
                onClick={() => goBackOrFallback(navigate, homePath)}
                aria-label="Go back to previous screen"
                className="w-8 h-8 rounded-full bg-white border border-[#E8E2D6] flex items-center justify-center text-[#1B2A4E] shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={2.2} />
              </button>
            )}
            <div
              className="flex items-center gap-2 cursor-pointer min-w-0"
              onClick={() => navigate(homePath)}
            >
              <img
                src={schoolSettings?.logoUrl || fnicLogo}
                alt="School logo"
                className="w-7 h-7 rounded-full object-contain block shadow-xs shrink-0 bg-white"
              />
              <h1 className="text-[17px] font-medium text-[#1B2A4E] tracking-tight truncate m-0">
                {formatDayDateShort(now)}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StaffChatButton size="sm" />
            <NotificationBell />
            <button
              type="button"
              data-siri-orb="true"
              onClick={() => window.dispatchEvent(new CustomEvent('schoolos:toggle-assistant'))}
              aria-label="Open SchoolOS AI Assistant"
              title="SchoolOS AI Assistant"
              className="w-8 h-8 rounded-full flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <SiriMiniOrb className="!w-8 !h-8" />
            </button>
            <div className="relative" data-profile-menu>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                aria-label="Open account menu"
                aria-expanded={profileMenuOpen}
                className={cn(
                  'w-8 h-8 rounded-full font-bold text-[11px] flex items-center justify-center shadow-xs cursor-pointer shrink-0 select-none',
                  user?.avatarPreset ? 'bg-transparent' : 'bg-[#1B2A4E] text-[#F5B332]',
                )}
              >
                {user?.avatarPreset ? <MyAvatar size={32} /> : initials}
              </button>
              {profileMenuOpen && (
                <ProfileMenu
                  displayName={displayName}
                  roleLabel={ROLE_LABELS[user?.role ?? ''] ?? 'Staff'}
                  showSettings={isPrincipal || user?.role === 'admin'}
                  onPickAvatar={() => setAvatarPickerOpen(true)}
                  onClose={() => setProfileMenuOpen(false)}
                />
              )}
            </div>
          </div>
        </header>
        <AvatarPickerModal
          open={avatarPickerOpen}
          onClose={() => setAvatarPickerOpen(false)}
        />
      </>
    );
  }

  return (
    <header
      className={cn(
        'sticky top-0 z-10 flex h-[60px] items-center',
        // On its own dashboard, the accountant's topbar merges seamlessly into
        // the purple hero card rendered right below it (same gradient, no
        // border) instead of being a separate white strip — the hero already
        // carries the greeting, so this row exists purely for the menu/
        // collapse/notification/avatar controls.
        isAccountantDashboard
          ? 'px-8'
          : usePillTopbar
          ? cn(
              'border-b px-8 font-[\'DM_Sans\',\'Plus_Jakarta_Sans\',sans-serif]',
              isTeacherDark
                ? 'teacher-glass-topbar border-white/5'
                : 'bg-white dark:bg-[#0F0821] border-[#E8E2D6] dark:border-white/5 shadow-[0_1px_3px_rgba(27,42,78,0.03)]'
            )
          : 'bg-white border-b border-[#E8E2D6] shadow-[0_1px_3px_rgba(27,42,78,0.03)] px-6 font-[\'DM_Sans\',\'Plus_Jakarta_Sans\',sans-serif]',
      )}
      style={isAccountantDashboard ? ACCOUNTANT_HERO_GRADIENT_STYLE : undefined}
    >
      <div className={cn(
        "flex items-center w-full gap-4",
        // Teacher's page content is centered in a phone-width column above
        // `sm:` (see TeacherLayout), so its topbar matches that width instead
        // of the wider accountant/principal max-w-7xl.
        isTeacher ? "sm:max-w-md sm:mx-auto" : usePillTopbar && "max-w-7xl mx-auto",
      )}>
        {/* Menu toggle — teacher portal has no sidebar; accountant's own top nav
            (AccountantTopNav) carries its own mobile menu button instead;
            principal's sidebar is an overlay at every breakpoint, so it stays
            visible past lg too */}
        {!isTeacher && !isAccountant && (
          <button
            onClick={onMenuToggle}
            className={cn(
              "p-2 -ml-1 rounded-xl transition-colors",
              !isPrincipal && "lg:hidden",
              usePillTopbar
                ? "text-[#55607A] hover:bg-[#EEF1F8] hover:text-[#1B2A4E]"
                : "text-[#55607A] hover:bg-[#FBF8F3] hover:text-[#1B2A4E]"
            )}
            aria-label="Toggle navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        {/* Breadcrumb — folded away on the principal's own dashboard (and the
            accountant's own dashboard) where the hero card already carries
            the page's identity, so this would otherwise just repeat it */}
        {!isPrincipalDashboard && !isPrincipal && !isAccountantDashboard && (
          <nav aria-label="breadcrumb" className="flex items-center gap-1.5 shrink-0">
            {showTeacherBackButton && (
              <button
                type="button"
                onClick={() => navigate(-1)}
                aria-label="Back"
                className="w-7 h-7 -ml-1.5 flex items-center justify-center rounded-lg hover:bg-[#EEF1F8] text-[#55607A] dark:text-white/40 hover:text-[#1B2A4E] dark:hover:text-violet-300 transition-colors shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            {isTeacher ? (
              <button
                type="button"
                onClick={() => navigate('/teacher')}
                className="text-sm font-semibold text-[#1B2A4E] dark:text-white hover:text-[#254A9A] dark:hover:text-violet-300 transition-colors"
                title="Go to dashboard"
              >
                {section}
              </button>
            ) : (
              <span className="text-sm font-semibold text-[#1B2A4E] dark:text-white">{section}</span>
            )}
            {subLabel && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-gray-300 dark:text-white/30 flex-shrink-0" strokeWidth={2.5} />
                <span className="text-sm font-medium text-gray-500 dark:text-white/50">{subLabel}</span>
              </>
            )}
          </nav>
        )}

        {/* Global search — principal only */}
        {isPrincipal && <PrincipalSearchBar />}

        {/* Right-side controls */}
        <div className="ml-auto flex items-center gap-2">
          {/* Principal: one combined time+date pill, doubling as the reminders trigger */}
          {isPrincipal && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setReminderOpen((v) => !v)}
                className="hidden sm:flex flex-col items-start justify-center h-11 px-4 rounded-xl bg-white border border-gray-200 hover:border-[#1B2A4E]/20 hover:bg-[#EEF1F8]/60 transition-colors select-none tabular-nums"
              >
                <span className="text-[13px] font-bold text-gray-900 leading-none">{time}</span>
                <span className="text-[10px] text-gray-400 mt-1 leading-none">{date}</span>
              </button>
              {reminderOpen && <ReminderPanel onClose={() => setReminderOpen(false)} />}
            </div>
          )}

          {/* Accountant dashboard: same idea as the principal's pill (time on
              top, date below) but sized down a notch — the accountant has a
              denser page to work with than the principal's spacious command
              centre. Two independent click targets in one pill: the time
              half opens reminders, the date half opens the mini calendar. */}
          {isAccountantDashboard && (
            <div className="hidden sm:flex items-stretch h-10 rounded-xl bg-white/10 border border-white/15 overflow-hidden select-none tabular-nums">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setReminderOpen((v) => !v)}
                  className="h-10 px-3 flex flex-col items-start justify-center hover:bg-white/10 transition-colors"
                  title="Reminders"
                >
                  <span className="text-[12px] font-bold text-white leading-none">{time}</span>
                  <span className="text-[9px] text-white/60 mt-0.5 leading-none">IST</span>
                </button>
                {reminderOpen && <ReminderPanel onClose={() => setReminderOpen(false)} />}
              </div>
              <div className="w-px bg-white/15 my-1.5" />
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setCalendarOpen((v) => !v)}
                  className="h-10 px-3 flex flex-col items-start justify-center hover:bg-white/10 transition-colors"
                  title="Open calendar"
                >
                  <span className="text-[12px] font-bold text-white leading-none">{new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</span>
                  <span className="text-[9px] text-white/60 mt-0.5 leading-none">{new Date().getFullYear()}</span>
                </button>
                {calendarOpen && <MiniCalendar today={now} onClose={() => setCalendarOpen(false)} />}
              </div>
            </div>
          )}

          {/* Live clock — tap to open reminders (teacher/accountant, non-dashboard pages) */}
          {usePillTopbar && !isPrincipal && !isAccountantDashboard && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setReminderOpen((v) => !v)}
                className="hidden lg:flex items-center gap-1.5 h-8.5 px-3.5 rounded-full bg-white dark:bg-white/5 border border-[#E8E8E8] dark:border-white/10 text-[12px] font-semibold text-gray-600 dark:text-white/70 select-none tabular-nums transition-colors hover:bg-[#EEF1F8]/60 hover:border-[#1B2A4E]/20"
              >
                <Clock className="w-3.5 h-3.5 text-gray-400 dark:text-white/40" strokeWidth={1.5} />
                {time} IST
              </button>
              {reminderOpen && <ReminderPanel onClose={() => setReminderOpen(false)} />}
            </div>
          )}

          {/* Date chip / calendar trigger — redundant with the principal dashboard's own Command Centre date, and with the accountant dashboard's combined pill above */}
          {!isPrincipalDashboard && !isPrincipal && !isAccountantDashboard && (
          <div className="relative">
            {usePillTopbar ? (
              <button
                type="button"
                onClick={() => setCalendarOpen((v) => !v)}
                className="hidden md:flex items-center gap-1.5 h-8.5 px-3.5 rounded-full bg-white dark:bg-white/5 border border-[#E8E8E8] dark:border-white/10 text-[12px] font-medium text-gray-500 dark:text-white/60 select-none transition-colors hover:bg-[#EEF1F8]/60 hover:border-[#1B2A4E]/20"
              >
                <svg className="w-3.5 h-3.5 text-gray-400 dark:text-white/40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                {date}
              </button>
            ) : (
              <span className="hidden md:flex items-center gap-1.5 h-8 px-3 rounded-lg bg-gray-50 border border-gray-100 text-xs font-medium text-gray-500 mr-1 select-none">
                <svg className="w-3.5 h-3.5 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                {date}
              </span>
            )}

            {calendarOpen && <MiniCalendar today={now} onClose={() => setCalendarOpen(false)} />}
          </div>
          )}

          {/* Notifications */}
          <NotificationBell />

          {/* 9-Dot All Sections Menu Launcher Button — Principal only */}
          {isPrincipal && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setAppLauncherOpen((v) => !v)}
                aria-label="All sections launcher"
                className="w-9 h-9 rounded-full bg-[#E8EDF8] hover:bg-[#DCE4F5] active:scale-95 transition-all flex items-center justify-center cursor-pointer shadow-xs text-[#1B2A4E]"
                title="Open Application Launcher Grid"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="#1B2A4E">
                  <circle cx="5" cy="5" r="2" />
                  <circle cx="12" cy="5" r="2" />
                  <circle cx="19" cy="5" r="2" />
                  <circle cx="5" cy="12" r="2" />
                  <circle cx="12" cy="12" r="2" />
                  <circle cx="19" cy="12" r="2" />
                  <circle cx="5" cy="19" r="2" />
                  <circle cx="12" cy="19" r="2" />
                  <circle cx="19" cy="19" r="2" />
                </svg>
              </button>
              <AppLauncherModal isOpen={appLauncherOpen} onClose={() => setAppLauncherOpen(false)} />
            </div>
          )}

          {/* Avatar — teacher taps through straight to their profile; principal opens a dropdown (Settings, Change Password, Log Out) */}
          <div className="relative">
            <button
              onClick={
                isTeacher
                  ? () => navigate('/teacher/profile')
                  : hasProfileMenu
                  ? () => setProfileMenuOpen((v) => !v)
                  : undefined
              }
              className={cn(
                "ml-0.5 flex items-center gap-1.5 p-1 rounded-full transition-all duration-200",
                isPrincipal
                  ? "hover:ring-2 hover:ring-[#D9822B]/40"
                  : usePillTopbar
                  ? "bg-white dark:bg-white/5 border border-[#E8E8E8] dark:border-white/10 hover:bg-[#EEF1F8]/60 hover:border-[#1B2A4E]/20 shadow-sm"
                  : "hover:bg-gray-100"
              )}
              aria-label="Profile"
            >
              {isPrincipal ? (
                <MyAvatar size={32} />
              ) : usePillTopbar ? (
                <MyAvatar size={28} />
              ) : (
                <MyAvatar size={32} />
              )}
              {!isTeacher && <ChevronDown className="w-3.5 h-3.5 text-gray-400 hidden md:block mr-1" />}
            </button>
            {hasProfileMenu && profileMenuOpen && (
              <ProfileMenu
                displayName={displayName}
                roleLabel={(user?.role && ROLE_LABELS[user.role]) || 'Staff'}
                showSettings={isPrincipal}
                onPickAvatar={() => setAvatarPickerOpen(true)}
                onClose={() => setProfileMenuOpen(false)}
              />
            )}
          </div>
        </div>
      </div>
      <AvatarPickerModal
        open={avatarPickerOpen}
        onClose={() => setAvatarPickerOpen(false)}
      />
    </header>
  );
};
