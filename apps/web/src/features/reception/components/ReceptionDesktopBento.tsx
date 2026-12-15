import { useMemo, useState } from 'react';
import { DoorOpen, Loader2, PhoneCall, Plus, RefreshCw, UserPlus, X } from 'lucide-react';
import type { StaffPresenceEntry } from '@schoolos/types';
import { useStaffPresence } from '@/features/employees/hooks/useStaffAttendance';
import { useUpcomingEvents } from '@/features/events/hooks/useEvents';
import { useFollowUps } from '@/features/enquiries/hooks/useFollowUps';
import { EmergencyHalfDayLeaveCard } from '@/features/attendance/components/EmergencyHalfDayLeaveCard';
import { localDateString } from '@/lib/date';
import { useVisitors } from '../hooks/useVisitors';
import { useReceptionTasks } from '../hooks/useReceptionTasks';
import {
  BentoCard,
  BentoShell,
  BentoTitle,
  DesktopCalendarCard,
  DesktopLeftIconRail,
  DesktopMessageParentsCard,
  DesktopTodoCard,
  PresenceFace,
  PresenceLegendPill,
  BentoGreeting,
  type BentoTodoItem,
  type RailItem,
} from '@/components/dashboard/DesktopBentoBlocks';

// Reception home on a laptop / desktop: who's at the desk, who's in school,
// today's call-backs and tasks, and a parent notice box. Phones keep the
// existing layout in ReceptionWorkspace.

const HALF_DAY_ICON = 'M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M15 12H3';
function todayEndISO(): string {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
}
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const PURPOSE_LABEL: Record<string, string> = {
  meet_student: 'Meet a student', meet_staff: 'Meet staff', admission_enquiry: 'Admission enquiry',
  fee_payment: 'Fee payment', delivery: 'Delivery', vendor: 'Vendor', interview: 'Interview', other: 'Other',
};

export function ReceptionDesktopBento({
  firstName,
  greetingText,
  railItems,
  onNavigate,
}: {
  firstName: string;
  greetingText: string;
  railItems: RailItem[];
  onNavigate: (path: string) => void;
}) {
  const [halfDayOpen, setHalfDayOpen] = useState(false);
  const rail: RailItem[] = useMemo(
    () => [...railItems.slice(0, 2), { label: 'Half Day', d: HALF_DAY_ICON, onClick: () => setHalfDayOpen(true) }, ...railItems.slice(2)],
    [railItems],
  );

  return (
    <BentoShell rail={<DesktopLeftIconRail items={rail} onNavigate={onNavigate} maxVisible={10} />}>
      <div className="flex-[1.15] min-h-0 grid grid-cols-12 gap-4">
        <FrontDeskHero firstName={firstName} greetingText={greetingText} onNavigate={onNavigate} />
        <div className="col-span-4 min-h-0">
          <DesktopCalendarCard onOpenCalendar={() => onNavigate('/calendar')} onOpenEvent={(id) => onNavigate(`/calendar/${id}`)} />
        </div>
      </div>
      <div className="flex-1 min-h-0 grid grid-cols-3 gap-4">
        <VisitorsCard onNavigate={onNavigate} />
        <ReceptionTodo onNavigate={onNavigate} />
        <DesktopMessageParentsCard />
      </div>

      {halfDayOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={() => setHalfDayOpen(false)}>
          <div role="dialog" aria-label="Emergency half day" onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <button type="button" onClick={() => setHalfDayOpen(false)} aria-label="Close"
              className="absolute right-3 top-3 z-10 rounded-full p-1.5 text-gray-500 hover:bg-gray-100 cursor-pointer">
              <X className="h-5 w-5" />
            </button>
            <EmergencyHalfDayLeaveCard />
          </div>
        </div>
      )}
    </BentoShell>
  );
}

// ── Hero: greeting, desk numbers, who's in school ────────────────────────────

function FrontDeskHero({ firstName, greetingText, onNavigate }: { firstName: string; greetingText: string; onNavigate: (p: string) => void }) {
  const { data: waiting } = useVisitors({ status: 'waiting', limit: 1 });
  const { data: onSite } = useVisitors({ onlyOnSite: true, limit: 1 });
  const { data: followUps } = useFollowUps({ status: 'pending', dueBy: todayEndISO(), limit: 1 });
  const { data: presence, isError, isFetching } = useStaffPresence();

  const staff = useMemo(() => presence?.staff ?? [], [presence]);
  const counts = useMemo(() => {
    const c: Record<StaffPresenceEntry['state'], number> = { arrived: 0, absent: 0, expected: 0, on_leave: 0 };
    staff.forEach((p) => { c[p.state]++; });
    return c;
  }, [staff]);

  const stat = (value: number | undefined, label: string, path: string) => (
    <button type="button" onClick={() => onNavigate(path)}
      className="bg-white/80 hover:bg-white rounded-2xl px-3.5 py-2 text-left cursor-pointer transition-colors min-w-[112px]">
      <div className="text-[22px] leading-none font-extrabold text-[#1B2A4E]">{value ?? '…'}</div>
      <div className="text-[12px] text-[#55607A] mt-0.5">{label}</div>
    </button>
  );

  return (
    <BentoCard tone="lavender" className="col-span-8">
      <div className="flex items-start justify-between gap-3 flex-wrap shrink-0">
        <BentoGreeting greetingText={greetingText} firstName={firstName} />
        <div className="flex gap-3 flex-wrap">
          {stat(waiting?.meta.total, 'visitors waiting', '/reception/visitors')}
          {stat(onSite?.meta.total, 'on site now', '/reception/visitors')}
          {stat(followUps?.meta.total, 'call-backs due', '/reception/follow-ups')}
        </div>
      </div>

      <div className="flex items-center gap-3 mt-3 mb-2.5 flex-wrap shrink-0">
        <h2 className="text-[15px] font-bold text-[#1B2A4E] m-0">Who&apos;s in school</h2>
        {presence && <PresenceLegendPill counts={counts} />}
        <span className="ml-auto inline-flex items-center gap-1.5 text-[12px] text-[#55607A]">
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          {isError && !presence ? "Couldn't load" : presence ? `Live · ${presence.now}` : ''}
        </span>
      </div>

      {!presence ? (
        <div className="flex-1 flex items-center justify-center">
          {isError ? <p className="text-[14px] text-[#55607A]">Staff attendance isn&apos;t available right now.</p> : <Loader2 className="w-6 h-6 animate-spin text-[#1B2A4E]" />}
        </div>
      ) : staff.length === 0 ? (
        <p className="flex-1 flex items-center justify-center text-[14px] text-[#55607A]">No staff on the roll yet.</p>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 pt-1 grid grid-cols-[repeat(auto-fill,minmax(70px,1fr))] content-start gap-x-2 gap-y-3">
          {staff.map((p) => <PresenceFace key={p.employeeId} person={p} />)}
        </div>
      )}

      <div className="shrink-0 pt-3 flex gap-2.5 flex-wrap">
        <button type="button" onClick={() => onNavigate('/reception/visitors')}
          className="h-9 px-4 rounded-full bg-[#1B2A4E] hover:bg-[#152240] text-white text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer">
          <DoorOpen className="w-4 h-4" /> Visitor log
        </button>
        <button type="button" onClick={() => onNavigate('/students/new')}
          className="h-9 px-4 rounded-full bg-white hover:bg-white/80 text-[#1B2A4E] text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer">
          <UserPlus className="w-4 h-4" /> New admission
        </button>
        <button type="button" onClick={() => onNavigate('/enquiries/new')}
          className="h-9 px-4 rounded-full bg-white hover:bg-white/80 text-[#1B2A4E] text-[14px] font-bold inline-flex items-center gap-2 cursor-pointer">
          <PhoneCall className="w-4 h-4" /> New enquiry
        </button>
      </div>
    </BentoCard>
  );
}

// ── Visitors at the desk ─────────────────────────────────────────────────────

function VisitorsCard({ onNavigate }: { onNavigate: (p: string) => void }) {
  const { data, isLoading, isError } = useVisitors({ onlyOnSite: true, limit: 8 });
  const visitors = data?.data ?? [];

  return (
    <BentoCard tone="mint" className="h-full">
      <BentoTitle
        right={
          <button type="button" onClick={() => onNavigate('/reception/visitors')}
            className="h-8 px-4 rounded-full bg-[#1E6B3A] hover:bg-[#185A30] text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
            <Plus className="w-4 h-4" /> Check in
          </button>
        }
      >
        Visitors on site
      </BentoTitle>
      {isLoading ? (
        <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#1B2A4E]" /></div>
      ) : isError ? (
        <p className="py-8 text-center text-[14px] text-[#55607A]">Couldn&apos;t load visitors.</p>
      ) : visitors.length === 0 ? (
        <p className="py-8 text-center text-[14px] text-[#55607A]">Nobody at the desk right now.</p>
      ) : (
        <ul className="flex-1 min-h-0 space-y-2 overflow-y-auto">
          {visitors.map((v) => (
            <li key={v._id}>
              <button type="button" onClick={() => onNavigate('/reception/visitors')}
                className="w-full bg-white rounded-2xl px-3.5 py-2 flex items-center gap-3 text-left cursor-pointer hover:shadow-sm transition-shadow">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${v.status === 'waiting' ? 'bg-[#F08C00]' : 'bg-[#2F9E44]'}`} />
                <span className="flex-1 min-w-0">
                  <span className="block text-[14px] font-semibold text-[#1B2A4E] truncate">{v.name}</span>
                  <span className="block text-[12.5px] text-[#55607A] truncate">
                    {PURPOSE_LABEL[v.purpose] ?? v.purpose} · to meet {v.personToVisit}
                  </span>
                </span>
                <span className="text-[12.5px] text-[#55607A] shrink-0 text-right">
                  {v.status === 'waiting' ? 'Waiting' : 'Inside'}<br />{timeOf(v.checkInTime)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </BentoCard>
  );
}

// ── To do today ──────────────────────────────────────────────────────────────

function ReceptionTodo({ onNavigate }: { onNavigate: (p: string) => void }) {
  const today = localDateString();
  const { data: followUps, isLoading: loadingFollowUps } = useFollowUps({ status: 'pending', dueBy: todayEndISO(), limit: 6 });
  const { data: tasks, isLoading: loadingTasks } = useReceptionTasks({ status: 'open', mine: true, limit: 6 });
  const { data: events = [] } = useUpcomingEvents({ limit: 20 });

  const items = useMemo(() => {
    const list: BentoTodoItem[] = [];
    (followUps?.data ?? []).forEach((f) => {
      const who = f.enquirySummary?.parentName || f.enquirySummary?.studentName || 'an enquiry';
      const overdue = f.dueDate.slice(0, 10) < today;
      list.push({ id: `fu-${f._id}`, label: `Call back ${who}${f.enquirySummary?.studentName && f.enquirySummary.parentName ? ` (${f.enquirySummary.studentName})` : ''}`, note: overdue ? 'Overdue' : undefined, onClick: () => onNavigate('/reception/follow-ups') });
    });
    (tasks?.data ?? []).forEach((t) => {
      list.push({ id: `task-${t._id}`, label: t.title, note: t.priority === 'high' || t.priority === 'urgent' ? 'Urgent' : undefined, onClick: () => onNavigate('/reception/tasks') });
    });
    events
      .filter((e) => e.startDate.slice(0, 10) === today)
      .forEach((e) => list.push({ id: `event-${e._id}`, label: e.title, note: e.startTime, onClick: () => onNavigate(`/calendar/${e._id}`) }));
    return list;
  }, [followUps, tasks, events, today, onNavigate]);

  return <DesktopTodoCard items={items} storageKey="schoolos:reception:todo" loading={(loadingFollowUps || loadingTasks) && items.length === 0} />;
}
