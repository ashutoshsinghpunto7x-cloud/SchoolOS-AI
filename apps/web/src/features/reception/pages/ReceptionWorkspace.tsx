import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronDown, Coins, Loader2, MessageSquare, PhoneCall, Radio, X } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { communicationApi } from '@/features/communication/api/communication.api';
import { useBulkCall, useBulkWhatsApp } from '@/features/communication/hooks/useCommunication';
import { PrincipalHeaderWidget } from '@/features/principal/components/PrincipalHeaderWidget';
import { ReceptionActionCard } from '../components/ReceptionActionCard';
import { Timeline, TimelineEntry } from '../components/Timeline';
import { TaskCard, Task } from '../components/TaskCard';
import { AISidePanel } from '../components/AISidePanel';
import { SearchBar } from '@/components/ui/SearchBar';
import { SectionHeader } from '@/components/workspace/SectionHeader';
import { WorkspaceSection } from '@/components/workspace/WorkspaceSection';
import { PageContainer } from '@/components/workspace/PageContainer';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useAttendanceSummary } from '@/features/attendance/hooks/useAttendance';
import { AttendanceSummaryCard } from '@/features/attendance/components/AttendanceSummaryCard';
import { useVisitors } from '../hooks/useVisitors';
import { useReceptionTasks } from '../hooks/useReceptionTasks';
import { useFollowUps } from '@/features/enquiries/hooks/useFollowUps';
import { EmergencyHalfDayLeaveCard } from '@/features/attendance/components/EmergencyHalfDayLeaveCard';
import { UpcomingEventsWidget } from '@/features/events/components/UpcomingEventsWidget';
import { ProactiveAgentInsightsCard } from '@/features/communication/components/ProactiveAgentInsightsCard';
import { ReceptionDesktopBento } from '../components/ReceptionDesktopBento';
import { localDateString } from '@/lib/date';

// ── Static data ──────────────────────────────────────────────────────────────

const ACTION_CARDS = [
  {
    id: 'admission',
    title: 'New Admission',
    description: 'Register a new student and create their complete school profile.',
    buttonLabel: 'Start Admission',
    accent: 'purple' as const,
  },
  {
    id: 'followups',
    title: "Today's Follow-ups",
    description: 'View and act on all pending follow-up tasks assigned for today.',
    buttonLabel: 'View Follow-ups',
    accent: 'amber' as const,
    badge: '5 pending',
  },
  {
    id: 'call',
    title: 'AI Call Parent',
    description: 'Let AI make a voice call to a parent on your behalf instantly.',
    buttonLabel: 'Call Parent',
    accent: 'green' as const,
  },
  {
    id: 'whatsapp',
    title: 'Send WhatsApp',
    description: 'Send bulk or individual WhatsApp messages to parents right now.',
    buttonLabel: 'Open Messages',
    accent: 'emerald' as const,
  },
  {
    id: 'visitors',
    title: 'Visitor Log',
    description: 'Record a visitor check-in with their purpose of visit, and check them out.',
    buttonLabel: 'Open Visitor Log',
    accent: 'blue' as const,
  },
  {
    id: 'attendance',
    title: 'Attendance Records',
    description: "View any class's attendance and print or save it as a PDF for offline records.",
    buttonLabel: 'View Attendance',
    accent: 'amber' as const,
  },
] as const;

const TIMELINE_ENTRIES: TimelineEntry[] = [
  {
    id: 't1',
    type: 'admission',
    title: 'Admission Created',
    subtitle: 'Riya Sharma · Class 5',
    time: '9:15 AM',
  },
  {
    id: 't2',
    type: 'call',
    title: 'Parent Called',
    subtitle: 'Mr. Patel · Fee follow-up',
    time: '8:45 AM',
  },
  {
    id: 't3',
    type: 'whatsapp',
    title: 'WhatsApp Sent',
    subtitle: 'Holiday notice · 142 parents',
    time: '8:30 AM',
  },
  {
    id: 't4',
    type: 'update',
    title: 'Student Profile Updated',
    subtitle: 'Aryan Kumar · Contact info',
    time: '8:00 AM',
  },
];

const TASKS: Task[] = [
  { id: 'task1', time: '10:30 AM', title: 'Call Rahul Sharma', tag: 'Follow-up' },
  { id: 'task2', time: '11:15 AM', title: 'Campus Visit', tag: 'Admission' },
  { id: 'task3', time: '2:00 PM', title: 'Fee Reminder', tag: 'Finance' },
];

// ── Action handlers map ───────────────────────────────────────────────────────

const ACTION_ROUTES: Record<string, string> = {
  admission: '/students/new',
  followups: '/communication',
  call: '/communication',
  whatsapp: '/communication',
  visitors: '/reception/visitors',
  attendance: '/reception/attendance',
};

// ── Reception home (clean stat tiles + flat list) ────────────────────────────

const RECEPTION_LINKS = [
  { title: 'Visitor Log', description: 'Record a visitor check-in with their purpose of visit, and check them out.', to: '/reception/visitors' },
  { title: 'Attendance Records', description: "View any class's attendance and print or save it as a PDF for offline records.", to: '/reception/attendance' },
  { title: 'My Tasks', description: 'Everything you need to follow up on today, including tasks raised automatically.', to: '/reception/tasks' },
  { title: "Today's Follow-ups", description: 'Every pending admission lead follow-up, overdue ones first.', to: '/reception/follow-ups' },
  { title: 'CVs / Resumes', description: "Log a candidate's resume and forward it to HR or the Principal.", to: '/reception/candidates' },
  { title: 'Reports & Analytics', description: 'Admissions, recruitment, and visitor trends for the front office.', to: '/reception/reports' },
];

function todayEndISO(): string {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  return 'Good Evening';
}

const RECEPTION_QUICK_LINKS: { label: string; path: string; d: string }[] = [
  { label: 'Visitor Log', path: '/reception/visitors', d: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3' },
  { label: 'Admission', path: '/students/new', d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM22 11h-6M19 8v6' },
  { label: 'Enquiries', path: '/enquiries', d: 'M3 5h18v12H8l-5 4zM8 10h8M8 13h5' },
  { label: 'Follow-ups', path: '/reception/follow-ups', d: 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z' },
  { label: 'My Tasks', path: '/reception/tasks', d: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
  { label: 'Attendance', path: '/reception/attendance', d: 'M5 6h14v13H5zM5 10h14M9 4v3M15 4v3M9 15l2 2 4-4' },
  { label: 'Print Inbox', path: '/reception/print-inbox', d: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z' },
  { label: 'Resumes', path: '/reception/candidates', d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8' },
  { label: 'Agent Hub', path: '/communication', d: 'M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8' },
  { label: 'Staff Chat', path: '/chat', d: 'M3 6h18v12H3zM3 7l9 7 9-7' },
  { label: 'Reports', path: '/reception/reports', d: 'M18 20V10M12 20V4M6 20v-6' },
];

function QuickParentReachCard({ onOpenHub }: { onOpenHub: () => void }) {
  const bulkWhatsApp = useBulkWhatsApp();
  const bulkCall = useBulkCall();
  const [pendingConfirm, setPendingConfirm] = useState<{
    channel: 'whatsapp' | 'call';
    audience: 'absent_today' | 'fee_defaulters' | 'all_parents';
    title: string;
    subtitle: string;
  } | null>(null);
  const [draftText, setDraftText] = useState('');

  const credits = useQuery({
    queryKey: ['communications', 'credits'],
    queryFn: communicationApi.getCredits,
    refetchInterval: 60_000,
  });
  const remainingChars = credits.data?.elevenLabs.remainingCharacters;
  const estMins = credits.data?.elevenLabs.estimatedMinutesLeft;
  const busy = bulkWhatsApp.isPending || bulkCall.isPending;

  const confirmAndSend = async () => {
    if (!pendingConfirm) return;
    const text = draftText.trim();
    if (!text) {
      toast.error('Please enter a message template first');
      return;
    }
    try {
      if (pendingConfirm.channel === 'whatsapp') {
        const res = await bulkWhatsApp.mutateAsync({ audience: pendingConfirm.audience, message: text });
        toast.success(`${pendingConfirm.title}: WhatsApp queued for ${res.totalRecipients} parents`);
      } else {
        const res = await bulkCall.mutateAsync({
          audience: pendingConfirm.audience,
          script: text,
          voiceUrl: 'https://schoolos-voices.vercel.app/ward-is-absent.mp3',
        });
        toast.success(`${pendingConfirm.title}: Voice calls queued for ${res.totalRecipients} parents`);
      }
      setPendingConfirm(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const presets = [
    {
      title: 'Absent Today',
      subtitle: 'Notify parents of absent students',
      audience: 'absent_today' as const,
      text: 'Dear Parent, your ward is marked absent today. Kindly inform the school office if this is an unplanned absence.',
    },
    {
      title: 'Fee Defaulters',
      subtitle: 'Remind parents with pending fees',
      audience: 'fee_defaulters' as const,
      text: 'Gentle reminder from SchoolOS: Your child’s school fee payment is due. Kindly clear the pending dues at your earliest convenience.',
    },
    {
      title: 'All Parents Notice',
      subtitle: 'Quick school-wide update or call',
      audience: 'all_parents' as const,
      text: 'Important update from the school front office. Please check your SchoolOS portal for details.',
    },
  ];

  const openConfirm = (
    channel: 'whatsapp' | 'call',
    p: (typeof presets)[number],
  ) => {
    setDraftText(p.text);
    setPendingConfirm({
      channel,
      audience: p.audience,
      title: p.title,
      subtitle: p.subtitle,
    });
  };

  return (
    <div className="bg-white rounded-[18px] border border-[#E8E2D6] p-4 shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenHub}
          className="flex items-center gap-2.5 text-left group cursor-pointer min-w-0"
        >
          <div className="w-9 h-9 rounded-xl bg-[#EEF1F8] flex items-center justify-center shrink-0">
            <Radio className="w-4 h-4 text-[#254A9A]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-[#1B2A4E] group-hover:underline">Parent WhatsApp &amp; Calling</h3>
              {typeof remainingChars === 'number' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800">
                  <Coins className="w-3 h-3 text-amber-600" />
                  {remainingChars.toLocaleString('en-IN')} credits{estMins !== undefined ? ` (~${estMins}m)` : ''}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#55607A] truncate">1-tap reminders or tap arrow for full console &amp; credits</p>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenHub}
          aria-label="Open WhatsApp and Calling Hub"
          title="Open dedicated WhatsApp & Calling Hub"
          className="w-9 h-9 rounded-full bg-[#1B2A4E] hover:bg-[#254A9A] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {presets.map((p) => (
          <div key={p.title} className="rounded-xl border border-[#E8E2D6] bg-[#FBF8F3] p-3 flex flex-col justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[#1B2A4E]">{p.title}</div>
              <div className="text-[11px] text-[#55607A]">{p.subtitle}</div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => openConfirm('whatsapp', p)}
                className="flex-1 h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
              >
                {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <MessageSquare className="w-3 h-3" />}
                WhatsApp
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => openConfirm('call', p)}
                className="flex-1 h-8 px-2.5 rounded-lg bg-[#1B2A4E] hover:bg-[#152240] text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
              >
                {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <PhoneCall className="w-3 h-3" />}
                Call
              </button>
            </div>
          </div>
        ))}
      </div>

      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-3"
          onClick={() => !busy && setPendingConfirm(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-[#E8E2D6] p-4 shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#1B2A4E]">
                  Confirm {pendingConfirm.channel === 'whatsapp' ? 'WhatsApp Message' : 'Voice Call'} · {pendingConfirm.title}
                </h4>
                <p className="text-[11px] text-[#55607A]">{pendingConfirm.subtitle}</p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingConfirm(null)}
                aria-label="Close"
                className="w-7 h-7 rounded-full bg-[#FBF8F3] hover:bg-[#EFEAE0] text-[#1B2A4E] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#55607A]">
                {pendingConfirm.channel === 'whatsapp' ? 'Message Template' : 'Voice Call Script Template'}
              </label>
              <textarea
                rows={4}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                className="w-full rounded-xl border border-[#E8E2D6] bg-[#FBF8F3] px-3 py-2 text-xs text-[#1B2A4E] focus:outline-none focus:bg-white resize-y"
              />
              {pendingConfirm.channel === 'call' && (
                <p className="text-[11px] text-[#55607A]">
                  Est. call cost: ~{Math.max(80, draftText.trim().length)} credits / parent
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingConfirm(null)}
                className="h-9 px-3.5 rounded-xl border border-[#E8E2D6] bg-white hover:bg-[#FBF8F3] text-xs font-semibold text-[#1B2A4E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmAndSend()}
                className={`h-9 px-4 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer ${
                  pendingConfirm.channel === 'whatsapp'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-[#1B2A4E] hover:bg-[#152240]'
                }`}
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {pendingConfirm.channel === 'whatsapp' ? 'Confirm & Send WhatsApp' : 'Confirm & Start Calls'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ReceptionHome({ onNavigate }: { onNavigate: (to: string) => void }) {
  const { user } = useAuth();
  const [showMoreLinks, setShowMoreLinks] = useState(false);
  const { data: waiting } = useVisitors({ status: 'waiting', limit: 1 });
  const { data: onSite } = useVisitors({ onlyOnSite: true, limit: 1 });
  const { data: tasks } = useReceptionTasks({ status: 'open', mine: true, limit: 1 });
  const { data: followUps } = useFollowUps({ status: 'pending', dueBy: todayEndISO(), limit: 1 });
  const firstName = user?.firstName ?? '';
  const card = 'bg-white border border-[#E8E2D6] rounded-[18px] shadow-xs';

  return (
    <div className="flex-1 w-full overflow-x-hidden bg-[#FBF8F3] font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]">
      {/* Laptop / Desktop Bento Dashboard (mobile UI stays untouched below) */}
      <ReceptionDesktopBento
        firstName={firstName}
        greetingText={greeting()}
        railItems={RECEPTION_QUICK_LINKS}
        onNavigate={onNavigate}
      />

      <div className="lg:hidden w-full max-w-[1200px] mx-auto px-2 sm:px-4 pt-4 pb-24 md:py-6 space-y-4">
        <div className="text-center">
          <h1 className="text-[26px] md:text-[34px] font-medium text-[#1B2A4E] tracking-tight m-0">
            {greeting()}
            {firstName ? `, ${firstName}` : ''}
          </h1>
          <p className="text-[14px] md:text-[16px] text-[#55607A] mt-1">
            Front office, visitors &amp; daily follow-ups.
          </p>
        </div>

        {/* Quick launch — 9 icons + Expand toggle (downward arrow) in slot 10; when expanded shows Staff Chat, Reports + upward arrow */}
        <div className="grid grid-cols-5 sm:grid-cols-5 lg:grid-cols-10 gap-2 sm:gap-3">
          {(showMoreLinks ? RECEPTION_QUICK_LINKS : RECEPTION_QUICK_LINKS.slice(0, 9)).map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => onNavigate(q.path)}
              className="group flex flex-col items-center gap-1.5 text-[11px] sm:text-[12px] text-[#1B2A4E] font-medium cursor-pointer"
            >
              <span className="relative w-[50px] h-[50px] sm:w-[56px] sm:h-[56px] rounded-full bg-[#EEF1F8] flex items-center justify-center transition-all group-hover:-translate-y-[2px] group-hover:bg-[#E2E8F5]">
                <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#254A9A" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d={q.d} />
                </svg>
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
            <span className="relative w-[50px] h-[50px] sm:w-[56px] sm:h-[56px] rounded-full bg-[#EEF1F8] flex items-center justify-center transition-all group-hover:-translate-y-[2px] group-hover:bg-[#E2E8F5]">
              <ChevronDown className={`w-5 h-5 text-[#254A9A] transition-transform ${showMoreLinks ? 'rotate-180' : ''}`} />
            </span>
            <span className="text-center leading-tight">{showMoreLinks ? 'Less' : 'More'}</span>
          </button>
        </div>

        {/* 3 Thin Key Metrics */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          <button type="button" onClick={() => onNavigate('/reception/visitors')} className={`${card} p-2.5 sm:p-3.5 text-left cursor-pointer hover:shadow-md transition-shadow`}>
            <div className="text-[11px] sm:text-xs text-[#55607A] truncate">Visitors Waiting</div>
            <div className="text-lg sm:text-2xl font-bold text-[#1B2A4E] mt-0.5 leading-tight">{waiting?.meta.total ?? '—'}</div>
            <span className="block text-[10px] sm:text-[11px] font-semibold text-emerald-600 truncate">
              {onSite?.meta.total ?? 0} on site
            </span>
          </button>

          <button type="button" onClick={() => onNavigate('/reception/tasks')} className={`${card} p-2.5 sm:p-3.5 text-left cursor-pointer hover:shadow-md transition-shadow`}>
            <div className="text-[11px] sm:text-xs text-[#55607A] truncate">Open Tasks</div>
            <div className="text-lg sm:text-2xl font-bold text-[#1B2A4E] mt-0.5 leading-tight">{tasks?.meta.total ?? '—'}</div>
            <span className="block text-[10px] sm:text-[11px] font-semibold text-amber-600 truncate">
              {(tasks?.meta.total ?? 0) > 0 ? `${tasks?.meta.total} assigned` : 'All caught up'}
            </span>
          </button>

          <button type="button" onClick={() => onNavigate('/reception/follow-ups')} className={`${card} p-2.5 sm:p-3.5 text-left cursor-pointer hover:shadow-md transition-shadow`}>
            <div className="text-[11px] sm:text-xs text-[#55607A] truncate">Follow-ups Due</div>
            <div className="text-lg sm:text-2xl font-bold text-[#1B2A4E] mt-0.5 leading-tight">{followUps?.meta.total ?? '—'}</div>
            <span className="block text-[10px] sm:text-[11px] font-semibold text-[#254A9A] truncate">
              Due today
            </span>
          </button>
        </div>

        {/* AI Agent Proactive Alerts (unpaid fees, absent parents, follow-ups) */}
        <ProactiveAgentInsightsCard />

        {/* Simple Home-Screen Parent WhatsApp & Calling Card (arrow opens dedicated Hub) */}
        <QuickParentReachCard onOpenHub={() => onNavigate('/communication/agent-hub')} />

        {/* Emergency half-day student leave — same record the principal and
            class teachers see on their dashboards */}
        <EmergencyHalfDayLeaveCard />

        {/* 2-Column Action Lists */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className={`${card} p-5`}>
            <div className="text-[16px] font-bold text-[#1B2A4E] pb-1">Front Desk</div>
            {RECEPTION_LINKS.slice(0, 3).map((l) => (
              <button
                key={l.to}
                type="button"
                onClick={() => onNavigate(l.to)}
                className="w-full flex items-center justify-between py-2.5 border-b last:border-b-0 border-[#E8E2D6]/60 text-left cursor-pointer hover:bg-[#FBF8F3] rounded-lg px-1"
              >
                <span className="min-w-0 pr-3">
                  <span className="block text-[14px] text-[#1B2A4E]">{l.title}</span>
                  <span className="block text-[11px] text-[#55607A] truncate">{l.description}</span>
                </span>
                <span className="text-[12px] font-semibold text-[#254A9A] shrink-0">Open →</span>
              </button>
            ))}
          </div>

          <div className={`${card} p-5`}>
            <div className="text-[16px] font-bold text-[#1B2A4E] pb-1">Follow-ups &amp; Records</div>
            {RECEPTION_LINKS.slice(3).map((l) => (
              <button
                key={l.to}
                type="button"
                onClick={() => onNavigate(l.to)}
                className="w-full flex items-center justify-between py-2.5 border-b last:border-b-0 border-[#E8E2D6]/60 text-left cursor-pointer hover:bg-[#FBF8F3] rounded-lg px-1"
              >
                <span className="min-w-0 pr-3">
                  <span className="block text-[14px] text-[#1B2A4E]">{l.title}</span>
                  <span className="block text-[11px] text-[#55607A] truncate">{l.description}</span>
                </span>
                <span className="text-[12px] font-semibold text-[#D9822B] shrink-0">Open →</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── ReceptionWorkspace ───────────────────────────────────────────────────────

// This route is shared by two audiences: the reception role's own home page,
// and admin's broader "Reception" nav link (see NAV_ITEMS_ALL in Sidebar.tsx).
// Reception's nav was trimmed to just Visitor Log + Attendance Records
// (2026-08-17) — this page mirrors that for the reception role specifically,
// while admin still gets the fuller dashboard below unchanged.
export const ReceptionWorkspace = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isReception = user?.role === 'reception';

  // Today's attendance, as submitted by teachers across every class — admin
  // needs visibility into this without having to open the separate
  // Attendance workspace. Reception's own GET access to this endpoint isn't
  // role-restricted server-side either, but reception gets the trimmed view
  // below and never renders this, so there's no need to fetch it for them.
  const { data: attendanceSummary } = useAttendanceSummary(
    {
      dateFrom: localDateString(),
      dateTo: localDateString(),
    },
    isAdmin,
  );

  // Reception's dashboard: plain stat tiles + a flat list of destinations,
  // no icons or decoration (2026-10-03 feedback: match the clean Vought 7
  // admin dashboard style).
  if (isReception) {
    return <ReceptionHome onNavigate={navigate} />;
  }

  return (
    <PageContainer>
    <div className="flex flex-col gap-6">

      {/* Daily command-centre header — same as Principal/Teacher. Weather is
          hidden here (admin/reception has no use for it, per feedback) —
          the principal dashboard still shows it via its own default. */}
      <PrincipalHeaderWidget showWeather={false} />

      {/* 2-column layout */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">

        {/* ── Left column ── */}
        <div className="flex-1 min-w-0 flex flex-col gap-6">

          {/* Today's Work — 2×2 grid of action cards */}
          <WorkspaceSection>
            <SectionHeader
              title="Today's Work"
              subtitle="Quick actions for your reception duties"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {ACTION_CARDS.map((card) => (
                <ReceptionActionCard
                  key={card.id}
                  title={card.title}
                  description={card.description}
                  buttonLabel={card.buttonLabel}
                  accent={card.accent}
                  badge={'badge' in card ? card.badge : undefined}
                  onClick={() => navigate(ACTION_ROUTES[card.id])}
                />
              ))}
            </div>
          </WorkspaceSection>

          {/* Search */}
          <WorkspaceSection>
            <SectionHeader
              title="Quick Search"
              subtitle="Find any student, parent or record"
            />
            <SearchBar
              placeholder="Search students, parents, admissions…"
              onSearch={(q) =>
                navigate(q.trim() ? `/students?q=${encodeURIComponent(q.trim())}` : '/students')
              }
            />
          </WorkspaceSection>

          {/* Admin-only: today's attendance across every class, as submitted
              by teachers — same summary shown on the Attendance workspace,
              surfaced here too so admin doesn't have to leave the dashboard. */}
          {isAdmin && attendanceSummary && (
            <WorkspaceSection>
              <SectionHeader
                title="Today's Attendance"
                subtitle="Submitted by teachers across every class"
              />
              <AttendanceSummaryCard summary={attendanceSummary} />
            </WorkspaceSection>
          )}

          {/* Activity timeline */}
          <WorkspaceSection>
            <SectionHeader
              title="Recent Activity"
              subtitle="Everything that happened today"
            />
            <Timeline entries={TIMELINE_ENTRIES} />
          </WorkspaceSection>
        </div>

        {/* ── Right column ── */}
        <div className="w-full lg:w-80 flex-shrink-0 flex flex-col gap-4">
          <AISidePanel />
          {/* School-wide upcoming events (holidays, exams, etc.) */}
          <UpcomingEventsWidget />
          <TaskCard tasks={TASKS} />
        </div>
      </div>
    </div>
    </PageContainer>
  );
};
