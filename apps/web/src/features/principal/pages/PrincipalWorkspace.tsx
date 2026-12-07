import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { apiClient } from '@/services/api';
import { ProactiveAgentInsightsCard } from '@/features/communication/components/ProactiveAgentInsightsCard';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useAmbientWinter } from '@/features/winter-ambient/useAmbientWinter';
import { usePrincipalDashboard } from '../hooks/usePrincipal';
import { useAnalytics } from '@/features/reports/hooks/useReports';
import { usePendingLeaveRequests } from '@/features/leave-requests/hooks/useLeaveRequests';
import { usePendingTestApprovals } from '@/features/mock-tests/hooks/useMockTests';
import { usePendingDiscounts } from '@/features/fees/hooks/useFeeStructure';
import { usePendingChangeRequests } from '@/features/student-change-requests/hooks/useStudentChangeRequests';
import { EmergencyHalfDayLeaveCard } from '@/features/attendance/components/EmergencyHalfDayLeaveCard';
import { useNeedsSubstitute } from '@/features/timetable/hooks/useTimetable';
import { SubstitutionPlan, localDateString } from '@/features/timetable/components/SubstitutionPlan';
import { getPrincipalPagePath } from '@/components/topbar/AppLauncherModal';

// Principal home — every number on this page comes from the live API
// (/principal/dashboard, attendance analytics, and the four pending-approval
// queues). Nothing is hardcoded, and nothing here sends a WhatsApp message.
// All other screens are the real feature pages, opened from the launcher.

const QUICK_LINKS: { label: string; path: string; d: string }[] = [
  { label: 'Attendance', path: '/attendance', d: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
  { label: 'Leave', path: '/principal/leave-approvals', d: 'M5 6h14v13H5zM5 10h14M9 4v3M15 4v3M9 15l2 2 4-4' },
  { label: 'Messages', path: '/messages', d: 'M3 6h18v12H3zM3 7l9 7 9-7' },
  { label: 'Calendar', path: '/calendar', d: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5' },
  { label: 'News', path: '/principal/updates', d: 'M3 11v3a1 1 0 0 0 1 1h3l8 5V5L7 10H4a1 1 0 0 0-1 1zM19 9a5 5 0 0 1 0 7' },
  { label: 'Exams', path: '/exams', d: 'M5 4h11v16H5zM8 9h5M8 13h5M17 20l4-9-2-1-4 9z' },
  { label: 'Marks', path: '/principal/marks', d: 'M12 3a5 5 0 100 10 5 5 0 000-10zM9 12l-2 9 5-3 5 3-2-9' },
  { label: 'Transport', path: '/principal/transport', d: 'M5 4h14v13H5zM5 11h14M8 17v3M16 17v3' },
  { label: 'Teachers', path: '/principal/teachers', d: 'M3 4h18v11H3zM8 20l4-5 4 5M9 9h6' },
  { label: 'Academic Plan', path: '/principal/academic-plan', d: 'M12 6c-2-2-5-2-8-1v13c3-1 6-1 8 1 2-2 5-2 8-1V5c-3-1-6-1-8 1zM12 6v13' },
  { label: 'Timetable', path: '/timetable/school', d: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2' },
  { label: 'Enquiries', path: '/enquiries', d: 'M3 5h18v12H8l-5 4zM8 10h8M8 13h5' },
  { label: 'Hiring', path: '/principal/recruitment', d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M19 8v6M22 11h-6' },
];

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export const PrincipalWorkspace = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const bannerShown = useAmbientWinter(user?.role).active;
  const [showMoreLinks, setShowMoreLinks] = useState(false);

  const { data, isLoading, error, refetch } = usePrincipalDashboard();
  const today = localDateString();
  // Without a date range the report covers the last 30 days, not today.
  const { data: analytics, isError: analyticsFailed } = useAnalytics('attendance', { dateFrom: today, dateTo: today });
  const { data: leaves, isError: leavesFailed } = usePendingLeaveRequests();
  const { data: tests, isError: testsFailed } = usePendingTestApprovals();
  const { data: discounts, isError: discountsFailed } = usePendingDiscounts();
  const { data: changeRequests, isError: editsFailed } = usePendingChangeRequests();
  const { data: uncovered } = useNeedsSubstitute(today);
  const { data: staffSummary } = useQuery({
    queryKey: ['staff-attendance', 'summary'],
    queryFn: async () => {
      const res = await apiClient.get<{
        data: {
          date: string;
          teaching: { total: number; present: number; absent: number; unmarked: number };
          nonTeaching: { total: number; present: number; absent: number; unmarked: number };
          breakdown: Array<{
            label: string;
            category: 'teaching' | 'non_teaching';
            total: number;
            present: number;
            absent: number;
            late: number;
            unmarked: number;
          }>;
        };
      }>('/staff-attendance/summary');
      return res.data.data;
    },
    refetchInterval: 60_000,
  });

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

  const card = 'bg-white border border-[#E8E2D6] rounded-[18px] shadow-xs';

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
  };

  return (
    <div className="flex-1 w-full overflow-x-hidden font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]">
      <div className="w-full max-w-[1100px] mx-auto px-4 pt-6 pb-24 md:py-8 space-y-6">
        {!bannerShown && (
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

        {/* Quick launch — 11 icons + Expand toggle (downward arrow) in slot 12; expands to show all 13 + upward arrow */}
        <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2 sm:gap-3">
          {(showMoreLinks ? QUICK_LINKS : QUICK_LINKS.slice(0, 11)).map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => navigate(q.path)}
              data-buddy-tip={QUICK_TIPS[q.label]}
              data-buddy-kind="icon"
              className="group flex flex-col items-center gap-1.5 text-[11px] sm:text-[12px] text-[#1B2A4E] font-medium cursor-pointer"
            >
              <span className="relative w-[52px] h-[52px] sm:w-[58px] sm:h-[58px] rounded-full bg-[#EEF1F8] flex items-center justify-center transition-all group-hover:-translate-y-[2px] group-hover:bg-[#E2E8F5]">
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

        {/* Key metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button type="button" onClick={() => navigate('/attendance')} data-buddy-tip={attendanceTip} className={`${card} p-5 text-left cursor-pointer hover:shadow-md transition-shadow`}>
            <div className="text-[13px] text-[#55607A]">Attendance today</div>
            <div className="text-[32px] font-medium text-[#1B2A4E] mt-1">
              {isLoading ? '…' : attendanceRate === null ? '—' : `${attendanceRate}%`}
            </div>
            <span className="text-[11px] font-semibold text-emerald-600">
              {!data
                ? waitingText(dashboardFailed)
                : attendance && attendance.total > 0
                  ? `${attendance.present} present · ${attendance.absent} absent`
                  : 'Not marked yet today'}
            </span>
          </button>
          <button type="button" onClick={() => navigate('/principal/leave-approvals')} data-buddy-tip={leaveTip} className={`${card} p-5 text-left cursor-pointer hover:shadow-md transition-shadow`}>
            <div className="text-[13px] text-[#55607A]">Leave requests</div>
            <div className="text-[32px] font-medium text-[#1B2A4E] mt-1">{leaves ? pendingLeaves : '…'}</div>
            <span className="text-[11px] font-semibold text-amber-600">
              {!leaves ? waitingText(leavesFailed) : pendingLeaves > 0 ? `${pendingLeaves} awaiting your decision` : 'Nothing pending'}
            </span>
          </button>
          <button type="button" onClick={() => navigate('/enquiries')} data-buddy-tip={enquiryTip} className={`${card} p-5 text-left cursor-pointer hover:shadow-md transition-shadow`}>
            <div className="text-[13px] text-[#55607A]">New enquiries this month</div>
            <div className="text-[32px] font-medium text-[#1B2A4E] mt-1">{isLoading ? '…' : data ? newEnquiries : '—'}</div>
            <span className="text-[11px] font-semibold text-[#254A9A]">
              {data ? `${data.admissions.pendingFollowUp} need follow-up` : ''}
            </span>
          </button>
        </div>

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

        {alerts.length > 0 && (
          <div className={`${card} p-5`}>
            <div className="text-[16px] font-bold text-[#1B2A4E] pb-1">Alerts</div>
            {alerts.slice(0, 5).map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => a.actionUrl && navigate(a.actionUrl)}
                className="w-full text-left py-2 border-b last:border-b-0 border-[#E8E2D6]/60 cursor-pointer"
              >
                <p className="text-[13px] font-semibold text-[#1B2A4E] m-0">{a.title}</p>
                <p className="text-[12px] text-[#55607A] m-0">{a.message}</p>
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => navigate('/principal/teacher-feedback')}
          className={`${card} p-5 w-full text-left flex items-center justify-between cursor-pointer hover:shadow-md transition-shadow`}
        >
          <span>
            <span className="block text-[16px] font-bold text-[#1B2A4E]">Parent feedback on teachers</span>
            <span className="block text-[12px] text-[#55607A] mt-0.5">Yearly, anonymous — see how parents rate the teachers</span>
          </span>
          <span className="text-[12px] font-semibold text-[#D9822B]">View →</span>
        </button>

        {/* AI Agent Proactive Insights & WhatsApp/Calling Hub */}
        <ProactiveAgentInsightsCard />

        {/* Teaching & Non-Teaching Staff Attendance (Cleaners, Drivers, Peons, Teachers) */}
        {staffSummary && (
          <div className={`${card} p-5 space-y-3`}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[16px] font-bold text-[#1B2A4E]">All Staff Attendance Today</div>
                <p className="text-xs text-[#55607A] m-0">
                  Teaching &amp; non-teaching staff (cleaners, peons, drivers, front desk)
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/admin/attendance-qr')}
                className="text-[12px] font-semibold text-[#D9822B] hover:underline cursor-pointer shrink-0"
              >
                Mark / QR →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#FBF8F3] border border-[#E8E2D6] p-3">
                <div className="text-xs font-semibold text-[#55607A]">Teaching Staff</div>
                <div className="text-xl font-bold text-[#1B2A4E] mt-0.5">
                  {staffSummary.teaching.present} / {staffSummary.teaching.total} present
                </div>
                <div className="text-[11px] text-[#55607A]">
                  {staffSummary.teaching.absent} absent · {staffSummary.teaching.unmarked} unmarked
                </div>
              </div>
              <div className="rounded-xl bg-[#FBF8F3] border border-[#E8E2D6] p-3">
                <div className="text-xs font-semibold text-[#55607A]">Non-Teaching (Cleaners, Drivers, Support)</div>
                <div className="text-xl font-bold text-[#1B2A4E] mt-0.5">
                  {staffSummary.nonTeaching.present} / {staffSummary.nonTeaching.total} present
                </div>
                <div className="text-[11px] text-[#55607A]">
                  {staffSummary.nonTeaching.absent} absent · {staffSummary.nonTeaching.unmarked} unmarked
                </div>
              </div>
            </div>
            {staffSummary.breakdown.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {staffSummary.breakdown.map((b) => (
                  <span
                    key={`${b.category}-${b.label}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#E8E2D6] text-[11px] text-[#1B2A4E]"
                  >
                    <span className="font-semibold capitalize">{b.label}</span>
                    <span className="text-emerald-700 font-bold">{b.present + b.late}/{b.total}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <EmergencyHalfDayLeaveCard />
      </div>

    </div>
  );
};
