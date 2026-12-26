import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useAmbientWinter } from '@/features/winter-ambient/useAmbientWinter';
import { usePrincipalDashboard } from '../hooks/usePrincipal';
import { useAnalytics } from '@/features/reports/hooks/useReports';
import { usePendingLeaveRequests } from '@/features/leave-requests/hooks/useLeaveRequests';
import { usePendingTestApprovals } from '@/features/mock-tests/hooks/useMockTests';
import { usePendingDiscounts } from '@/features/fees/hooks/useFeeStructure';
import { usePendingChangeRequests } from '@/features/student-change-requests/hooks/useStudentChangeRequests';
import { EmergencyHalfDayLeaveCard } from '@/features/attendance/components/EmergencyHalfDayLeaveCard';
import { StaffPresenceCard } from '../components/StaffPresenceCard';
import { useNeedsSubstitute } from '@/features/timetable/hooks/useTimetable';
import { SubstitutionPlan, localDateString } from '@/features/timetable/components/SubstitutionPlan';
import { getPrincipalPagePath } from '@/components/topbar/AppLauncherModal';
import { PrincipalDesktopBento, PrincipalTodo } from '../components/PrincipalDesktopBento';
import { MyAttendanceCard } from '@/features/teacher-workspace/components/MyAttendanceCard';
import { useDragReorder } from '@/hooks/useDragReorder';
import { useFeatureFlags } from '@/lib/featureFlags';
import { NEW_DASHBOARD_UI_FLAG } from '@/hooks/useNewDashboardUi';
import { usePhoneDashboardUi } from '@/hooks/usePhoneDashboardUi';
import { PrincipalPhoneHome } from '@/features/phone-home/PrincipalPhoneHome';
import { PHONE_CARD } from '@/features/phone-home/ui';
import { PrincipalFeeStrip } from '@/features/finance-reports/components/PrincipalFeeStrip';

// Principal home — every number on this page comes from the live API
// (/principal/dashboard, attendance analytics, and the four pending-approval
// queues) plus the live staff presence board. Nothing is hardcoded, and nothing here sends a WhatsApp message.
// All other screens are the real feature pages, opened from the launcher.

// Upper deck: the principal's daily tools first (visible), everything else
// behind "More". Half Day opens the emergency half-day tool in place.
const QUICK_LINKS: { label: string; path?: string; action?: 'half-day'; d: string }[] = [
  { label: 'Attendance', path: '/attendance', d: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
  { label: 'Leave', path: '/principal/leave-approvals', d: 'M5 6h14v13H5zM5 10h14M9 4v3M15 4v3M9 15l2 2 4-4' },
  { label: 'Half Day', action: 'half-day', d: 'M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M15 12H3' },
  { label: 'Staff QR', path: '/principal/attendance-scanner', d: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3z' },
  { label: 'Messages', path: '/messages', d: 'M3 6h18v12H3zM3 7l9 7 9-7' },
  { label: 'Calendar', path: '/calendar', d: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5' },
  { label: 'Timetable', path: '/timetable/school', d: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2' },
  { label: 'Teachers', path: '/principal/teachers', d: 'M3 4h18v11H3zM8 20l4-5 4 5M9 9h6' },
  { label: 'Enquiries', path: '/enquiries', d: 'M3 5h18v12H8l-5 4zM8 10h8M8 13h5' },
  { label: 'Exams', path: '/exams', d: 'M5 4h11v16H5zM8 9h5M8 13h5M17 20l4-9-2-1-4 9z' },
  { label: 'Marks', path: '/principal/marks', d: 'M12 3a5 5 0 100 10 5 5 0 000-10zM9 12l-2 9 5-3 5 3-2-9' },
  { label: 'News', path: '/principal/updates', d: 'M3 11v3a1 1 0 0 0 1 1h3l8 5V5L7 10H4a1 1 0 0 0-1 1zM19 9a5 5 0 0 1 0 7' },
  { label: 'Transport', path: '/principal/transport', d: 'M5 4h14v13H5zM5 11h14M8 17v3M16 17v3' },
  { label: 'Academic Plan', path: '/principal/academic-plan', d: 'M12 6c-2-2-5-2-8-1v13c3-1 6-1 8 1 2-2 5-2 8-1V5c-3-1-6-1-8 1zM12 6v13' },
  { label: 'Hiring', path: '/principal/recruitment', d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M19 8v6M22 11h-6' },
  { label: 'Insights', path: '/principal/insights', d: 'M3 3v18h18M7 15l4-4 3 3 5-6' },
  { label: 'Report Cards', path: '/term-report-cards', d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5' },
  { label: 'Finance', path: '/principal/financial-reports', d: 'M12 3v18M5 21h14M3 8l4-4 4 4M13 8l4-4 4 4M3 8a4 4 0 0 0 8 0M13 8a4 4 0 0 0 8 0' },
  { label: 'Parent Feedback', path: '/principal/teacher-feedback', d: 'M12 17.3l-5.4 3.2 1.4-6.1L3.3 10.3l6.2-.5L12 4l2.5 5.8 6.2.5-4.7 4.1 1.4 6.1z' },
  { label: 'AI Hub', path: '/communication/agent-hub', d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z' },
];


const QUICK_LINK_IDS = QUICK_LINKS.map((q) => q.label);
const QUICK_LINK_BY_ID = new Map(QUICK_LINKS.map((q) => [q.label, q]));

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export const PrincipalWorkspace = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const bannerShown = useAmbientWinter(user?.role).active;
  // Ops Centre "new-dashboard-ui" flag: off = laptops get the previous (pre-bento) dashboard.
  const { flags } = useFeatureFlags();
  const newUi = flags[NEW_DASHBOARD_UI_FLAG] !== false;
  const { phone } = usePhoneDashboardUi();
  const [showMoreLinks, setShowMoreLinks] = useState(false);
  const [halfDayOpen, setHalfDayOpen] = useState(false);
  // The left menu opens the half-day tool from any page through this address.
  const wantsHalfDay = searchParams.get('half-day') === '1';
  useEffect(() => {
    if (!wantsHalfDay) return;
    setHalfDayOpen(true);
    setSearchParams({}, { replace: true });
  }, [wantsHalfDay, setSearchParams]);
  // Upper-deck icons can be dragged into the principal's own order; the first
  // 11 are always visible, so dragging a "More" icon up promotes it.
  const quick = useDragReorder(`schoolos:principal:quicklinks:${user?.userId ?? 'anon'}`, QUICK_LINK_IDS);
  const orderedLinks = quick.order.map((id) => QUICK_LINK_BY_ID.get(id)!).filter(Boolean);

  const { data, isLoading, error, refetch } = usePrincipalDashboard();
  const today = localDateString();
  // Without a date range the report covers the last 30 days, not today.
  const { data: analytics, isError: analyticsFailed } = useAnalytics('attendance', { dateFrom: today, dateTo: today });
  const { data: leaves, isError: leavesFailed } = usePendingLeaveRequests();
  const { data: tests, isError: testsFailed } = usePendingTestApprovals();
  const { data: discounts, isError: discountsFailed } = usePendingDiscounts();
  const { data: changeRequests, isError: editsFailed } = usePendingChangeRequests();
  const { data: uncovered, isError: coverFailed } = useNeedsSubstitute(today);

  const lowest = useMemo(() => {
    const rows = analytics?.category === 'attendance' ? analytics.data.byClass : [];
    return [...rows].filter((c) => c.total > 0).sort((a, b) => a.rate - b.rate).slice(0, 3);
  }, [analytics]);

  // Old bookmarks / links of the form /principal?page=<id> go to the real page.
  const legacyPage = searchParams.get('page');
  if (legacyPage) {
    const target = getPrincipalPagePath(legacyPage);
    return <Navigate to={target ?? '/principal'} replace />;
  }

  const firstName = user?.firstName ?? '';
  const attendance = data?.attendance.today;
  const attendanceRate = attendance && attendance.total > 0 ? Math.round(attendance.attendanceRate) : null;
  const pendingLeaves = leaves?.length ?? 0;
  const pendingTests = tests?.length ?? 0;
  const pendingDiscounts = discounts?.length ?? 0;
  const pendingEdits = changeRequests?.length ?? 0;
  const newEnquiries = data?.admissions.newThisMonth ?? 0;
  const alerts = data?.alerts ?? [];

  // Until a figure arrives it is unknown, not zero: never say "nothing pending"
  // or "not marked" while a request is still running or after it failed.
  const waitingText = (failed: boolean) => (failed ? 'Could not load' : 'Loading…');
  const approvalRows = [
    { label: 'Staff leave requests', count: pendingLeaves, loaded: !!leaves, failed: leavesFailed, path: '/principal/leave-approvals' },
    { label: 'Test papers awaiting sign-off', count: pendingTests, loaded: !!tests, failed: testsFailed, path: '/principal/test-approvals' },
    { label: 'Fee discount requests', count: pendingDiscounts, loaded: !!discounts, failed: discountsFailed, path: '/principal/discount-approvals' },
    { label: 'Student record edit requests', count: pendingEdits, loaded: !!changeRequests, failed: editsFailed, path: '/principal/approvals' },
  ];

  const card = phone ? PHONE_CARD : 'bg-white border border-[#E8E2D6] rounded-[18px] shadow-xs';

  // Speech-bubble text for the assistant companion (CompanionBuddy) — "Title|Text",
  // built from the same live numbers shown on this page. Purely data attributes.
  const absentToday = attendance && attendance.total > 0 ? attendance.absent : null;
  const lowestClass = lowest[0] ? `${lowest[0].class}–${lowest[0].section}` : null;
  const followUps = data?.admissions.pendingFollowUp ?? 0;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const dashboardFailed = !!error;
  const attendanceTip = !data
    ? `Attendance|${waitingText(dashboardFailed)}`
    : attendanceRate === null
      ? "Attendance|Attendance hasn't been marked yet today."
      : `Attendance|${attendanceRate}% present today — ${plural(absentToday ?? 0, 'student', 'students')} absent.${lowestClass ? ` Lowest is ${lowestClass}.` : ''}`;
  const leaveTip = !leaves
    ? `Leave requests|${waitingText(leavesFailed)}`
    : pendingLeaves > 0
      ? `Leave requests|${plural(pendingLeaves, 'request is', 'requests are')} waiting for your decision.`
      : 'Leave requests|Nothing waiting for you right now.';
  const enquiryTip = !data
    ? `Admission enquiries|${waitingText(dashboardFailed)}`
    : `Admission enquiries|${plural(newEnquiries, 'new enquiry', 'new enquiries')} this month${followUps > 0 ? `, ${followUps} need a follow-up call` : ''}.`;
  const QUICK_TIPS: Record<string, string> = {
    Attendance: attendanceTip,
    Leave: leaveTip,
    Messages: 'Messages|Notices and messages to staff and parents.',
    Calendar: 'Calendar|School events, holidays and exam dates.',
    News: 'News & activities|Post school news and activities for parents.',
    Exams: 'Exams|Exam and unit test schedules.',
    Marks: 'Marks|Marks entry and report cards for every class.',
    Transport: 'Transport|Buses, routes and drivers.',
    Teachers: 'Teachers|Every teacher, their classes and subjects.',
    'Academic Plan': 'Academic Plan|How far each class has got through the syllabus.',
    Timetable: "Timetable|The whole school's timetable on one page.",
    Enquiries: enquiryTip,
    Hiring: 'Hiring|Candidates, interviews and hiring approvals.',
    'Half Day': 'Emergency half day|Send a student home early — unwell, family emergency or early pickup.',
    'Staff QR': 'Staff attendance|Scan staff QR codes or mark staff present / absent by hand.',
    Insights: 'Insights|Attendance trends and class-wise analysis.',
    'Parent Feedback': 'Parent feedback|Yearly, anonymous parent ratings of teachers.',
    'AI Hub': 'AI hub|AI insights plus WhatsApp and calling for parents.',
  };

  return (
    <div className={`flex-1 w-full overflow-x-hidden ${phone ? 'ph' : "font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]"}`}>
      {/* Laptop / Desktop Bento Dashboard (mobile UI stays untouched below) */}
      {newUi && !phone && <PrincipalDesktopBento
        firstName={firstName}
        greetingText={greeting()}
        railItems={orderedLinks.map((q) => ({
          label: q.label,
          path: q.path,
          d: q.d,
          badge: q.label === 'Leave' ? pendingLeaves : undefined,
          onClick: q.action === 'half-day' ? () => setHalfDayOpen(true) : undefined,
        }))}
        dragBind={quick.bind}
        dragging={quick.dragging}
        onResetOrder={quick.customised ? quick.reset : undefined}
        uncovered={uncovered ?? []}
        coverState={uncovered ? 'ready' : coverFailed ? 'failed' : 'loading'}
        leaves={leaves}
        pendingTests={pendingTests}
        pendingDiscounts={pendingDiscounts}
        pendingEdits={pendingEdits}
        followUps={followUps}
        alerts={alerts}
        fees={data?.fees}
        approvalsLoading={!leaves || !tests || !discounts || !changeRequests}
        onNavigate={navigate}
      />}

      {/* Phones open on the pictured home; everything else carries on below it. */}
      {phone && (
        <PrincipalPhoneHome
          firstName={firstName}
          uncovered={uncovered ?? []}
          coverState={uncovered ? 'ready' : coverFailed ? 'failed' : 'loading'}
          leaves={leaves}
          pendingTests={pendingTests}
          pendingDiscounts={pendingDiscounts}
          pendingEdits={pendingEdits}
          followUps={followUps}
          alerts={alerts}
          approvalsLoading={!leaves || !tests || !discounts || !changeRequests}
          onNavigate={navigate}
        />
      )}

      <div className={phone ? 'w-full px-3 pt-4 pb-3 space-y-4' : `${newUi ? 'lg:hidden ' : ''}w-full max-w-[1100px] mx-auto px-4 pt-6 pb-24 md:py-8 space-y-6`}>
        {!bannerShown && !phone && (
          <div className="text-center">
            <h1 className="text-[26px] md:text-[34px] font-medium text-[#1B2A4E] tracking-tight m-0">
              {greeting()}
              {firstName ? `, ${firstName}` : ''}
            </h1>
            <p className="text-[14px] md:text-[16px] text-[#55607A] mt-1">Pick up where you left off.</p>
          </div>
        )}

        {error && (
          <div className="px-4 py-3 bg-red-50 border border-red-100 rounded-xl flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-red-600">{error.message}</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="h-8 px-3 shrink-0 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Upper deck — drag icons (hold on a phone) to put the most-used first; the rest sit behind More */}
        <div className="space-y-1.5">
        <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2 sm:gap-3 select-none">
          {(showMoreLinks ? orderedLinks : orderedLinks.slice(0, 11)).map((q) => (
            <button
              key={q.label}
              type="button"
              {...quick.bind(q.label)}
              onClick={() => (q.action === 'half-day' ? setHalfDayOpen(true) : q.path && navigate(q.path))}
              data-buddy-tip={QUICK_TIPS[q.label]}
              data-buddy-kind="icon"
              title={`${q.label} — drag to rearrange`}
              className={`group flex flex-col items-center gap-1.5 text-[11px] sm:text-[12px] text-[#1B2A4E] font-medium cursor-pointer [-webkit-touch-callout:none] ${
                quick.dragging === q.label ? 'opacity-60 scale-110 cursor-grabbing' : quick.dragging ? 'transition-transform' : ''
              }`}
            >
              <span className={`relative w-[52px] h-[52px] sm:w-[58px] sm:h-[58px] rounded-full flex items-center justify-center transition-all group-hover:-translate-y-[2px] group-hover:bg-[#E2E8F5] ${
                quick.dragging === q.label ? 'bg-[#D9E2F5] ring-2 ring-[#254A9A]/40 shadow-lg' : 'bg-[#EEF1F8]'
              }`}>
                <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#254A9A" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d={q.d} />
                </svg>
                {q.label === 'Leave' && pendingLeaves > 0 && (
                  <span className="absolute top-0 right-0 min-w-4 h-4 px-1 rounded-full bg-[#D9822B] text-white text-[9px] font-bold flex items-center justify-center">
                    {pendingLeaves}
                  </span>
                )}
              </span>
              <span className="text-center leading-tight">{q.label}</span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => setShowMoreLinks((v) => !v)}
            aria-label={showMoreLinks ? 'Show less' : 'Show more'}
            className="group flex flex-col items-center gap-1.5 text-[11px] sm:text-[12px] text-[#1B2A4E] font-medium cursor-pointer"
          >
            <span className="relative w-[52px] h-[52px] sm:w-[58px] sm:h-[58px] rounded-full bg-[#EEF1F8] flex items-center justify-center transition-all group-hover:-translate-y-[2px] group-hover:bg-[#E2E8F5]">
              <ChevronDown className={`w-5 h-5 text-[#254A9A] transition-transform ${showMoreLinks ? 'rotate-180' : ''}`} />
            </span>
            <span className="text-center leading-tight">{showMoreLinks ? 'Less' : 'More'}</span>
          </button>
        </div>
        {showMoreLinks && (
          <p className="text-center text-[11px] text-[#55607A]">
            Drag an icon to move it — hold it first on a phone. The first 11 always show.
            {quick.customised && (
              <button type="button" onClick={quick.reset} className="ml-2 font-semibold text-[#D9822B] hover:underline cursor-pointer">
                Reset order
              </button>
            )}
          </p>
        )}
        </div>

        {/* Row 1 — attendance today + leave requests, compact */}
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => navigate('/attendance')} data-buddy-tip={attendanceTip} className={`${card} px-4 py-3 text-left cursor-pointer hover:shadow-md transition-shadow`}>
            <div className="text-[12px] text-[#55607A]">Attendance today</div>
            <div className="text-[24px] leading-tight font-medium text-[#1B2A4E]">
              {isLoading ? '…' : attendanceRate === null ? '—' : `${attendanceRate}%`}
            </div>
            <span className="block text-[11px] font-semibold text-emerald-600 truncate">
              {!data
                ? waitingText(dashboardFailed)
                : attendance && attendance.total > 0
                  ? `${attendance.present} present · ${attendance.absent} absent`
                  : 'Not marked yet today'}
            </span>
          </button>
          <button type="button" onClick={() => navigate('/principal/leave-approvals')} data-buddy-tip={leaveTip} className={`${card} px-4 py-3 text-left cursor-pointer hover:shadow-md transition-shadow`}>
            <div className="text-[12px] text-[#55607A]">Leave requests</div>
            <div className="text-[24px] leading-tight font-medium text-[#1B2A4E]">{leaves ? pendingLeaves : '…'}</div>
            <span className="block text-[11px] font-semibold text-amber-600 truncate">
              {!leaves ? waitingText(leavesFailed) : pendingLeaves > 0 ? `${pendingLeaves} awaiting your decision` : 'Nothing pending'}
            </span>
          </button>
        </div>

        {/* Row 2 — new enquiries + alerts */}
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => navigate('/enquiries')} data-buddy-tip={enquiryTip} className={`${card} px-4 py-3 text-left cursor-pointer hover:shadow-md transition-shadow`}>
            <div className="text-[12px] text-[#55607A]">New enquiries this month</div>
            <div className="text-[24px] leading-tight font-medium text-[#1B2A4E]">{isLoading ? '…' : data ? newEnquiries : '—'}</div>
            <span className="block text-[11px] font-semibold text-[#254A9A] truncate">
              {data ? `${data.admissions.pendingFollowUp} need follow-up` : ''}
            </span>
          </button>
          <div className={`${card} px-4 py-3 min-w-0`}>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-[12px] text-[#55607A]">Alerts</div>
              <div className={`text-[13px] font-bold ${alerts.length > 0 ? 'text-red-600' : 'text-[#55607A]'}`}>{data ? alerts.length : '…'}</div>
            </div>
            {!data ? (
              <p className="text-[11px] text-[#55607A] mt-1">{waitingText(dashboardFailed)}</p>
            ) : alerts.length === 0 ? (
              <p className="text-[13px] text-emerald-700 font-semibold mt-1">All clear today</p>
            ) : (
              <ul className="mt-0.5 space-y-0.5 max-h-[58px] overflow-y-auto">
                {alerts.slice(0, 5).map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => a.actionUrl && navigate(a.actionUrl)}
                      title={a.message}
                      className="w-full text-left text-[12px] font-semibold text-[#1B2A4E] truncate cursor-pointer hover:underline"
                    >
                      {a.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>


        {/* Fees at a glance (F5) */}
        <PrincipalFeeStrip fees={data?.fees} onOpen={() => navigate('/principal/financial-reports')} className={phone ? 'ph-below' : ''} />

        {/* The principal's own check-in — same card teachers use (location-checked when the campus geofence is on) */}
        <MyAttendanceCard className={`${card} p-4`} />

        {/* To do today — same list as the laptop, synced through the server */}
        {!phone && <PrincipalTodo
          uncovered={uncovered ?? []}
          leaves={leaves}
          pendingTests={pendingTests}
          pendingDiscounts={pendingDiscounts}
          pendingEdits={pendingEdits}
          followUps={followUps}
          alerts={alerts}
          approvalsLoading={!leaves || !tests || !discounts || !changeRequests}
          onNavigate={navigate}
        />}

        {/* Teachers & staff — always shown, refreshed live in the background */}
        <StaffPresenceCard className={card} />

        {!!uncovered?.length && (
          <div className={`${card} p-5`}>
            <div className="flex items-center justify-between gap-3 pb-3">
              <div className="text-[15px] sm:text-[16px] font-bold text-[#1B2A4E] whitespace-nowrap truncate min-w-0">
                Substitutes needed · {uncovered.length} {uncovered.length === 1 ? 'period' : 'periods'}
              </div>
              <button type="button" onClick={() => navigate('/timetable/substitutes')} className="text-[12px] font-semibold text-[#D9822B] hover:underline cursor-pointer shrink-0">
                Manage →
              </button>
            </div>
            {/* No inner scroll box — a scroller nested inside the page scroller trapped
                touch scrolling and made the list vanish on phones. */}
            <SubstitutionPlan date={today} />
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className={`${card} p-5`}>
            <div className="flex items-center justify-between pb-1">
              <div className="text-[16px] font-bold text-[#1B2A4E]">Lowest attendance today</div>
              <button type="button" onClick={() => navigate('/principal/insights')} className="text-[12px] font-semibold text-[#D9822B] hover:underline cursor-pointer">
                View insights →
              </button>
            </div>
            {!analytics ? (
              <p className="text-sm text-[#55607A] py-4">{waitingText(analyticsFailed)}</p>
            ) : lowest.length === 0 ? (
              <p className="text-sm text-[#55607A] py-4">No attendance has been marked yet today.</p>
            ) : (
              lowest.map((row) => (
                <button
                  key={`${row.class}-${row.section}`}
                  type="button"
                  onClick={() =>
                    navigate(`/attendance/class/${encodeURIComponent(row.class)}/${encodeURIComponent(row.section)}`)
                  }
                  className="w-full flex items-center gap-3.5 mt-3 text-left cursor-pointer"
                >
                  <span className="w-[96px] text-[14px] font-medium text-[#1B2A4E] shrink-0">
                    {row.class}–{row.section}
                  </span>
                  <div className="flex-1 h-[10px] rounded-full bg-[#F0EBDF] overflow-hidden">
                    <div className="h-full rounded-full bg-[#D9822B]" style={{ width: `${Math.min(100, Math.max(0, row.rate))}%` }} />
                  </div>
                  <b className="w-[42px] text-right text-[14px] font-bold text-[#1B2A4E] shrink-0">{row.rate}%</b>
                </button>
              ))
            )}
          </div>

          <div className={`${card} p-5`}>
            <div className="text-[16px] font-bold text-[#1B2A4E] pb-1">Waiting for you</div>
            {approvalRows.map((r) => (
              <button
                key={r.label}
                type="button"
                onClick={() => navigate(r.path)}
                data-buddy-tip={`${r.label}|${!r.loaded ? waitingText(r.failed) : r.count > 0 ? `${r.count} waiting for you — click to review.` : 'Nothing waiting here.'}`}
                data-buddy-kind="row"
                className="w-full flex items-center justify-between py-2.5 border-b last:border-b-0 border-[#E8E2D6]/60 text-left cursor-pointer hover:bg-[#FBF8F3] rounded-lg px-1"
              >
                <span className="text-[14px] text-[#1B2A4E]">{r.label}</span>
                <span className={`min-w-6 h-6 px-2 rounded-full text-[12px] font-bold flex items-center justify-center ${r.count > 0 ? 'bg-[#D9822B] text-white' : 'bg-[#F3EEE3] text-[#55607A]'}`}>
                  {r.loaded ? r.count : r.failed ? '—' : '…'}
                </span>
              </button>
            ))}
          </div>
        </div>

      </div>

      {halfDayOpen && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40 p-3" onClick={() => setHalfDayOpen(false)}>
          <div
            role="dialog"
            aria-label="Emergency half day"
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setHalfDayOpen(false)}
              aria-label="Close"
              className="absolute right-3 top-3 z-10 rounded-full p-1.5 text-gray-500 hover:bg-gray-100 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
            <EmergencyHalfDayLeaveCard />
          </div>
        </div>
      )}
    </div>
  );
};
