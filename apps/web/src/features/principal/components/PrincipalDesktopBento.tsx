import { useMemo, useState, type HTMLAttributes } from 'react';
import { Check, Clock, Loader2, MessageSquare, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import type { FeeCollectionSummary, LeaveRequest, NeedsSubstituteEntry, PrincipalAlert, StaffPresenceEntry } from '@schoolos/types';
import { PrincipalFeeStrip } from '@/features/finance-reports/components/PrincipalFeeStrip';
import { useStaffPresence } from '@/features/employees/hooks/useStaffAttendance';
import { ManualStaffMark, time12 } from './StaffPresenceCard';
import { useClassAttendanceOverviewLive, useRemindUnmarked } from '@/features/attendance/hooks/useAttendance';
import { useUpcomingEvents } from '@/features/events/hooks/useEvents';
import { localDateString } from '@/lib/date';
import { useCalmDashboardUi } from '@/hooks/useCalmDashboardUi';
import { PrincipalTodoCard } from './PrincipalTodoCard';
import { ClassAttendancePopup, type ClassTileRow } from './ClassAttendancePopup';
import {
  BentoCard,
  BentoShell,
  BentoTitle,
  DesktopCalendarCard,
  DesktopLeftIconRail,
  DesktopMessageParentsCard,
  PresenceFace,
  PresenceLegendPill,
  longDate,
  type BentoTodoItem,
  type RailItem,
} from '@/components/dashboard/DesktopBentoBlocks';
import {
  AttendanceWinterArt,
  CalendarWinterArt,
  CornerPineBranches,
  HeroWinterArt,
  WindySnow,
  useWinterScene,
} from '../winter/PrincipalWinterScene';

// Principal home on a laptop / desktop. Phones keep the existing stacked
// layout in PrincipalWorkspace. Every figure is live; nothing is sample data.

const FACES_COLLAPSED = 20;

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
const shortDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const firstName = (name: string) => name.split(' ')[0];

export interface PrincipalDesktopBentoProps {
  /** This academic year's fee position, from the principal dashboard. */
  fees?: FeeCollectionSummary;
  firstName: string;
  greetingText: string;
  railItems: RailItem[];
  dragBind?: (id: string) => HTMLAttributes<HTMLElement>;
  dragging?: string | null;
  onResetOrder?: () => void;
  uncovered: NeedsSubstituteEntry[];
  /** "No classes to cover" may only be said once the list has really been read. */
  coverState: 'ready' | 'loading' | 'failed';
  leaves?: LeaveRequest[];
  pendingTests: number;
  pendingDiscounts: number;
  pendingEdits: number;
  followUps: number;
  alerts: PrincipalAlert[];
  approvalsLoading: boolean;
  onNavigate: (path: string) => void;
}

export function PrincipalDesktopBento(props: PrincipalDesktopBentoProps) {
  const { onNavigate } = props;
  const winter = useWinterScene();
  // The standard look has its own left menu, drawn by AppLayout on every page.
  const calm = useCalmDashboardUi();
  return (
    <BentoShell
      hideBanner
      scene={winter ? 'winter' : 'calm'}
      decor={winter && <><CornerPineBranches /><WindySnow /></>}
      rail={!calm && (
        <DesktopLeftIconRail
          items={props.railItems}
          onNavigate={onNavigate}
          maxVisible={11}
          dragBind={props.dragBind}
          dragging={props.dragging}
          onResetOrder={props.onResetOrder}
        />
      )}
    >
      <div className={winter ? 'grid grid-cols-12 gap-6 items-stretch' : 'grid gap-4 xl:grid-cols-[minmax(0,1049fr)_minmax(0,350fr)] items-stretch'}>
        <StaffHero {...props} />
        <div className={winter ? 'col-span-12 xl:col-span-4' : 'min-w-0'}>
          <DesktopCalendarCard
            onOpenCalendar={() => onNavigate('/calendar')}
            onOpenEvent={(id) => onNavigate(`/calendar/${id}`)}
            decoration={winter && <CalendarWinterArt />}
          />
        </div>
      </div>
      <div className={`grid grid-cols-1 xl:grid-cols-3 items-stretch ${winter ? 'gap-6' : 'flex-1 gap-4 xl:auto-rows-[minmax(360px,1fr)]'}`}>
        <ClassAttendanceCard onNavigate={onNavigate} />
        <PrincipalTodo {...props} />
        <DesktopMessageParentsCard />
      </div>
      <PrincipalFeeStrip fees={props.fees} onOpen={() => onNavigate('/principal/financial-reports')} className="mt-4" />
    </BentoShell>
  );
}

// ── Hero: greeting + every teacher's face ────────────────────────────────────

function StaffHero({ firstName: name, greetingText, uncovered, coverState, onNavigate }: PrincipalDesktopBentoProps) {
  const { data: presence, isLoading, isError, isFetching } = useStaffPresence();
  const [group, setGroup] = useState<'teachers' | 'all'>('teachers');
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const winter = useWinterScene();

  const groupPeople = useMemo(
    () => (presence?.staff ?? []).filter((p) => group === 'all' || p.group === 'teachers'),
    [presence, group],
  );
  const q = query.trim().toLowerCase();
  const people = useMemo(
    () => (q ? groupPeople.filter((p) => `${p.fullName} ${p.designation ?? ''}`.toLowerCase().includes(q)) : groupPeople),
    [groupPeople, q],
  );
  const counts = useMemo(() => {
    const c: Record<StaffPresenceEntry['state'], number> = { arrived: 0, absent: 0, expected: 0, on_leave: 0 };
    groupPeople.forEach((p) => { c[p.state]++; });
    return c;
  }, [groupPeople]);
  const shown = expanded || q ? people : people.slice(0, FACES_COLLAPSED);
  const selectedPerson = people.find((p) => p.employeeId === selected);

  const { data: classDay } = useClassAttendanceOverviewLive();
  const allClear = coverState === 'failed' ? "Couldn't check which classes need a substitute."
    : coverState === 'loading' ? 'Checking which classes need a substitute…'
    : classDay?.nonSchoolDay ? 'No school today, so no classes to cover.'
    : 'Every class has a teacher today.';
  const uncoveredClasses = useMemo(
    () => Array.from(new Set(uncovered.map((u) => `${u.class}-${u.section}`))),
    [uncovered],
  );
  /** "Rakesh, Pooja" or "Rakesh, Pooja +3". */
  const shortNames = (state: StaffPresenceEntry['state']) => {
    const names = groupPeople.filter((p) => p.state === state).map((p) => firstName(p.fullName));
    return names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '');
  };

  const searchInput = (
    <input
      type="search"
      value={query}
      onChange={(e) => { setQuery(e.target.value); setSelected(null); }}
      placeholder="Find a teacher"
      aria-label="Find a teacher or staff member"
      className="w-full min-w-0 bg-transparent text-[14px] text-[#1B2A4E] placeholder:text-[#5F6880] outline-none focus-visible:outline-none"
    />
  );

  return (
    <BentoCard tone="lavender" className={winter ? 'col-span-12 xl:col-span-8 p-7' : 'min-w-0'}>
      {winter && <HeroWinterArt />}
      {winter ? <>
      <div className="flex items-center gap-6">
        <svg className="w-9 h-9 shrink-0 text-[#3C62A0] self-start mt-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
          <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5M3.6 10.2l3.4-.9-.9-3.4M20.4 13.8l-3.4.9.9 3.4M3.6 13.8l3.4.9-.9 3.4M20.4 10.2l-3.4-.9.9-3.4" />
        </svg>
        <div className="min-w-0 shrink-0 -ml-3 max-w-[60%]">
          <h1 className="m-0 text-[30px] min-[1400px]:text-[34px] leading-[40px] font-bold text-[#1B2A4E] truncate font-['Baloo_2','DM_Sans',sans-serif]">
            {greetingText}{name ? `, ${name}` : ''}
          </h1>
          <p className="m-0 text-[16px] leading-[22px] text-[#2F3E60]">{longDate()}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mt-5 mb-4">
        {presence && <PresenceLegendPill counts={counts} />}
        <div className="flex items-center gap-2" role="group" aria-label="Whose attendance to show">
        {(['teachers', 'all'] as const).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => { setGroup(g); setSelected(null); }}
            aria-pressed={group === g}
            className={`h-10 px-4 rounded-full text-[14px] font-semibold cursor-pointer transition-colors ${
              group === g ? 'bg-[#1B2A4E] text-white' : 'bg-white/70 text-[#1B2A4E] hover:bg-white'
            }`}
          >
            {g === 'teachers' ? 'Teachers' : 'All staff'}
          </button>
        ))}
        </div>
        {/* The painted scene fills the card's top-right, so the staff search sits in this row. */}
        <label className="w-[200px] h-10 px-4 flex items-center gap-2 rounded-full bg-white/80 border border-white focus-within:border-[#1B2A4E]/30">
          <Search className="w-4 h-4 text-[#1B2A4E] shrink-0" strokeWidth={2.4} />
          {searchInput}
        </label>
        <span className="ml-auto inline-flex items-center gap-1.5 text-[12px] text-[#55607A]" aria-live="polite">
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          {isError ? "Couldn't refresh — showing last update" : presence ? `Live · ${presence.now}` : ''}
        </span>
      </div>
      </> : (
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="shrink-0" title={presence && `Live, updated ${presence.now}`}>
            <p className="m-0 text-[15px] leading-5 text-[#3B4368]">{group === 'teachers' ? 'Teachers' : 'Staff'} here today</p>
            <p className="m-0 flex items-baseline gap-2.5">
              <span className="text-[38px] leading-[44px] font-bold text-[#1B2A4E] tabular-nums font-['Baloo_2','DM_Sans',sans-serif]">{presence ? counts.arrived : '–'}</span>
              {presence && <span className="text-[15px] text-[#3B4368]">of {groupPeople.length}</span>}
            </p>
            {isError && <p className="m-0 text-[13px] text-[#A8201A]" role="status">Couldn&apos;t refresh, showing the last update</p>}
          </div>
          <div className="flex items-center gap-2">
            <label className="w-[164px] h-10 px-3 flex items-center gap-2 rounded-[12px] bg-white/70 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#8E70D6]">
              <Search className="w-4 h-4 text-[#4B36A0] shrink-0" strokeWidth={2.4} />
              {searchInput}
            </label>
            <div className="flex p-[3px] rounded-[13px] bg-[#C9B2F2]" role="group" aria-label="Whose attendance to show">
              {(['teachers', 'all'] as const).map((g) => (
                <button key={g} type="button" aria-pressed={group === g} onClick={() => { setGroup(g); setSelected(null); }}
                  className={`h-[34px] px-3 rounded-[10px] text-[13.5px] font-semibold text-[#1B2A4E] cursor-pointer ${group === g ? 'bg-white' : 'hover:bg-white/35'}`}>
                  {g === 'teachers' ? 'Teachers' : 'All staff'}
                </button>
              ))}
            </div>
          </div>
          {presence && (
            <dl className="m-0 flex gap-7 text-[14.5px] leading-[21px] text-[#3B4368] [&_dd]:m-0 [&_dd]:font-semibold [&_dd]:text-[#1B2A4E]">
              {counts.absent > 0 && <div><dt className="font-semibold text-[#A8201A]">{counts.absent} absent</dt><dd>{shortNames('absent')}</dd></div>}
              {counts.on_leave > 0 && <div><dt>{counts.on_leave} on leave</dt><dd>{shortNames('on_leave')}</dd></div>}
              {counts.expected > 0 && <div><dt>{counts.expected} not due yet</dt><dd>{shortNames('expected')}</dd></div>}
            </dl>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#1B2A4E]" /></div>
      ) : people.length === 0 ? (
        <p className="py-10 text-center text-[15px] text-[#55607A]">
          {isError ? "Couldn't load staff attendance." : q ? `No one found for “${query.trim()}”.` : 'No staff on the roll yet. Add them under People → Employees.'}
        </p>
      ) : (
        <div className={`grid ${winter ? 'grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-x-3 gap-y-5' : 'grid-cols-[repeat(auto-fill,minmax(72px,1fr))] gap-x-1.5 gap-y-4'}`}>
          {shown.map((p) => (
            <PresenceFace key={p.employeeId} person={p} bg={winter ? '#EAF2FD' : '#E3D2FC'} onClick={() => setSelected((s) => (s === p.employeeId ? null : p.employeeId))} />
          ))}
          {!q && people.length > FACES_COLLAPSED && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="flex flex-col items-center gap-1.5 cursor-pointer group"
            >
              <span className="w-16 h-16 rounded-full bg-white/70 group-hover:bg-white flex items-center justify-center text-[15px] font-bold text-[#1B2A4E] ring-[3px] ring-white/0">
                {expanded ? '−' : `+${people.length - FACES_COLLAPSED}`}
              </span>
              <span className="text-[13px] font-semibold text-[#1B2A4E]">{expanded ? 'Show less' : 'More'}</span>
            </button>
          )}
        </div>
      )}

      {selectedPerson && (
        <div className="mt-5 bg-white/80 rounded-2xl px-4 py-3 text-[14px] text-[#1B2A4E]">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <b>{selectedPerson.fullName}</b>
            <span className="text-[#55607A]"> · {selectedPerson.designation}</span>
            <div className="text-[13px] text-[#55607A]">
              {selectedPerson.state === 'arrived'
                ? `In school since ${time12(selectedPerson.checkInTime) || '—'}${selectedPerson.status === 'late' ? ' (late)' : ''}${selectedPerson.via ? ` (${selectedPerson.via === 'manual' ? 'marked by hand' : selectedPerson.via})` : ''}`
                : selectedPerson.state === 'on_leave'
                  ? 'On approved leave today'
                  : selectedPerson.state === 'expected'
                    ? `Not due yet: ${selectedPerson.shiftName} starts ${selectedPerson.shiftStart}`
                    : `Not in: ${selectedPerson.shiftName} started ${selectedPerson.shiftStart}`}
            </div>
          </div>
          <button type="button" onClick={() => onNavigate('/principal/attendance-scanner')} className="text-[13px] font-semibold text-[#5F3DC4] hover:underline cursor-pointer shrink-0">
            Staff attendance →
          </button>
        </div>
          {/* Phone missing or location failed: mark them from here. */}
          {selectedPerson.state !== 'on_leave' && <ManualStaffMark key={selectedPerson.employeeId} p={selectedPerson} />}
        </div>
      )}

      {!winter ? (
        <div className="mt-auto pt-5">
          <div className="min-h-[52px] pl-4 pr-1 py-1 rounded-[14px] bg-white flex items-center justify-between gap-4 text-[15.5px] text-[#1B2A4E]">
            {uncoveredClasses.length > 0 ? (
              <>
                <p className="m-0 min-w-0 truncate" title={joinList(uncoveredClasses)}>
                  <b>{uncoveredClasses.length === 1 ? 'Class' : 'Classes'} {joinList(uncoveredClasses)}</b> {uncoveredClasses.length === 1 ? 'needs' : 'need'} a substitute today
                </p>
                <button type="button" onClick={() => onNavigate('/timetable/substitutes')}
                  className="h-11 px-5 shrink-0 rounded-[12px] bg-[#1B2A4E] hover:bg-[#2A3D6E] text-white text-[14.5px] font-semibold cursor-pointer">
                  {uncoveredClasses.length === 1 ? 'Find cover' : uncoveredClasses.length === 2 ? 'Find cover for both' : `Find cover for all ${uncoveredClasses.length}`}
                </button>
              </>
            ) : <p className="m-0">{allClear}</p>}
          </div>
        </div>
      ) : <p className="mt-auto pt-6 text-[16px] text-[#1B2A4E]">
        {uncoveredClasses.length > 0 ? (
          <button type="button" onClick={() => onNavigate('/timetable/substitutes')} className="text-left hover:underline cursor-pointer">
            {uncoveredClasses.length === 1 ? 'One class needs' : `${uncoveredClasses.length} classes need`} a substitute today:{' '}
            <b>{joinList(uncoveredClasses)}</b>.
          </button>
        ) : (
          <span className="text-[#3B4660]">{allClear}</span>
        )}
      </p>}
    </BentoCard>
  );
}

// ── Class attendance + "Remind all" ──────────────────────────────────────────

function ClassAttendanceCard({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { data, isLoading, isError } = useClassAttendanceOverviewLive();
  const remind = useRemindUnmarked();
  const [open, setOpen] = useState<ClassTileRow | null>(null);
  const winter = useWinterScene();

  // `marked` comes from the server; older servers don't send it, so fall back to "anyone present".
  const rows = useMemo(() => (data?.classes ?? []).map((r) => ({ ...r, marked: r.marked ?? r.present > 0 })), [data]);
  const sectionsPerClass = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => m.set(r.class, (m.get(r.class) ?? 0) + 1));
    return m;
  }, [rows]);
  const label = (r: { class: string; section: string }) => ((sectionsPerClass.get(r.class) ?? 0) > 1 ? `${r.class}${r.section}` : r.class);
  const holiday = data?.nonSchoolDay === true;
  const unmarked = holiday ? [] : rows.filter((r) => !r.marked);
  const marked = rows.length - unmarked.length;
  // Present % over the classes that have been marked (unmarked ones aren't "absent").
  const markedRows = rows.filter((r) => r.marked);
  const markedStudents = markedRows.reduce((s, r) => s + r.totalStudents, 0);
  // One number everywhere: the server's rate (same as the phone home and the assistant).
  const rate = data?.totals.attendanceRate !== undefined
    ? data.totals.attendanceRate
    : markedStudents > 0 ? Math.round((markedRows.reduce((s, r) => s + r.present, 0) / markedStudents) * 100) : null;

  const onRemind = async () => {
    try {
      const res = await remind.mutateAsync(undefined);
      const parts: string[] = [];
      if (res.reminded.length) parts.push(`Sent to ${res.reminded.length} teacher${res.reminded.length === 1 ? '' : 's'}: it pops up on their screen.`);
      if (res.recentlyReminded.length) parts.push(`${joinList(res.recentlyReminded.map(firstName))} reminded a few minutes ago.`);
      if (res.noTeacher.length) parts.push(`No class teacher to remind for ${joinList(res.noTeacher)}.`);
      if (res.unmarked.length === 0) parts.push('Every class is marked now.');
      (res.reminded.length ? toast.success : toast.info)(parts.join(' '), { duration: 7000 });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send the reminder');
    }
  };

  return (
    <BentoCard tone="mint" className={`h-full ${winter ? 'min-h-[260px]' : ''}`}>
      {winter && <AttendanceWinterArt />}
      <BentoTitle
        right={unmarked.length > 0 && (
          <button
            type="button"
            disabled={remind.isPending}
            onClick={() => void onRemind()}
            title="High-priority chat to each class teacher whose attendance isn't marked. It pops up on their screen."
            className={`text-white text-[14px] font-bold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer shrink-0 ${
              winter ? 'h-10 px-5 rounded-full bg-[#1E6B3A] hover:bg-[#185A30]' : 'h-11 px-4 rounded-[12px] bg-[#13713F] hover:bg-[#0E5C32]'
            }`}
          >
            {/* It's an in-app chat message, not WhatsApp, so no WhatsApp logo. */}
            {remind.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : !winter && <MessageSquare className="w-4 h-4" />}
            Remind all {unmarked.length}
          </button>
        )}
      >
        Class attendance
        {!winter && rows.length > 0 && (
          <span className="block font-['DM_Sans',sans-serif] text-[14px] leading-[18px] font-normal text-[#3C5547]">
            {holiday ? 'Holiday today: no attendance needed' : <>{marked} of {rows.length} marked{rate !== null && `, ${rate}% present`}</>}
          </span>
        )}
      </BentoTitle>

      {isLoading ? (
        <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#1B2A4E]" /></div>
      ) : isError && !data ? (
        <p className="py-8 text-center text-[14px] text-[#55607A]">Couldn&apos;t load class attendance.</p>
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-[14px] text-[#55607A]">No classes set up yet.</p>
      ) : (
        <>
          <div className={`grid grid-cols-4 gap-2.5 overflow-y-auto pr-0.5 -mr-0.5 ${winter ? 'max-h-[290px]' : 'flex-1 min-h-0 max-h-[420px] auto-rows-[minmax(46px,1fr)]'}`}>
            {rows.map((r) => (
              <button
                key={`${r.class}-${r.section}`}
                type="button"
                onClick={() => setOpen(r)}
                aria-haspopup="dialog"
                title={r.marked
                  ? `${r.class}-${r.section}: ${r.present}/${r.totalStudents} present${r.classTeacherName ? ` · ${r.classTeacherName}` : ''}`
                  : `${r.class}-${r.section}: not marked yet${r.classTeacherName ? ` · ${r.classTeacherName}` : ' · no class teacher'}`}
                className={`${winter ? 'h-12 rounded-2xl' : 'rounded-[13px]'} text-[16px] font-bold flex items-center justify-center gap-1.5 transition-transform hover:-translate-y-0.5 cursor-pointer ${
                  r.marked ? 'bg-white text-[#1B2A4E]' : winter ? 'bg-[#FFA94D] text-[#1B2A4E]' : 'bg-[#B4470B] text-white'
                }`}
              >
                <span className="truncate">{label(r)}</span>
                {r.marked ? <Check className={`w-4 h-4 shrink-0 ${winter ? '' : 'text-[#1F9254]'}`} strokeWidth={2.6} /> : <Clock className="w-4 h-4 shrink-0" strokeWidth={2.4} />}
              </button>
            ))}
          </div>
          {winter && <p className="mt-auto text-[13px] text-[#3B4660] self-start px-3 py-1.5 rounded-full bg-white/80 shadow-[0_1px_3px_rgba(27,42,78,0.12)]">
            {marked} of {rows.length} marked
            {rate !== null && <> · <b>{rate}%</b> present</>}
            <span className="text-[#55607A]"> · tap a class for details</span>
          </p>}
        </>
      )}
      {open && (
        <ClassAttendancePopup
          // Re-read the live row so the popup updates if the teacher marks it meanwhile.
          row={rows.find((r) => r.class === open.class && r.section === open.section) ?? open}
          label={label(open)}
          onClose={() => setOpen(null)}
          onOpenRegister={() => { setOpen(null); onNavigate(`/attendance/class/${encodeURIComponent(open.class)}/${encodeURIComponent(open.section)}`); }}
        />
      )}
    </BentoCard>
  );
}

// ── To do today ──────────────────────────────────────────────────────────────

export type PrincipalTodoProps = Pick<
  PrincipalDesktopBentoProps,
  'uncovered' | 'leaves' | 'pendingTests' | 'pendingDiscounts' | 'pendingEdits' | 'followUps' | 'alerts' | 'approvalsLoading' | 'onNavigate'
>;

export const PRINCIPAL_TODO_KEY = 'schoolos:principal:todo';

/** Today's live to-dos from the school's queues. */
export function usePrincipalTodoItems({
  uncovered, leaves, pendingTests, pendingDiscounts, pendingEdits, followUps, alerts, onNavigate,
}: PrincipalTodoProps): BentoTodoItem[] {
  const today = localDateString();
  const { data: events = [] } = useUpcomingEvents({ limit: 20 });

  return useMemo(() => {
    const list: BentoTodoItem[] = [];
    const uncoveredClasses = Array.from(new Set(uncovered.map((u) => `${u.class}-${u.section}`)));
    if (uncoveredClasses.length) {
      list.push({ id: 'cover', label: `Arrange cover for ${joinList(uncoveredClasses.slice(0, 3))}${uncoveredClasses.length > 3 ? ' and more' : ''}`, note: 'Now', onClick: () => onNavigate('/timetable/substitutes') });
    }
    (leaves ?? []).slice(0, 3).forEach((l) => {
      const range = l.dateFrom === l.dateTo ? shortDate(l.dateFrom) : `${shortDate(l.dateFrom)}–${shortDate(l.dateTo)}`;
      list.push({ id: `leave-${l._id}`, label: `Approve ${firstName(l.teacherName)}'s leave, ${range}`, onClick: () => onNavigate('/principal/leave-approvals') });
    });
    if ((leaves?.length ?? 0) > 3) list.push({ id: 'leave-more', label: `${leaves!.length - 3} more leave requests`, onClick: () => onNavigate('/principal/leave-approvals') });
    if (pendingTests) list.push({ id: 'tests', label: `Sign off ${pendingTests} test paper${pendingTests === 1 ? '' : 's'}`, onClick: () => onNavigate('/principal/test-approvals') });
    if (pendingDiscounts) list.push({ id: 'discounts', label: `Decide ${pendingDiscounts} fee discount request${pendingDiscounts === 1 ? '' : 's'}`, onClick: () => onNavigate('/principal/discount-approvals') });
    if (pendingEdits) list.push({ id: 'edits', label: `Review ${pendingEdits} student record edit${pendingEdits === 1 ? '' : 's'}`, onClick: () => onNavigate('/principal/approvals') });
    if (followUps) list.push({ id: 'followups', label: `${followUps} admission enquir${followUps === 1 ? 'y needs' : 'ies need'} a call back`, onClick: () => onNavigate('/enquiries?due=1') });
    alerts.slice(0, 3).forEach((a) => list.push({ id: `alert-${a.id}`, label: a.title, onClick: a.actionUrl ? () => onNavigate(a.actionUrl!) : undefined }));
    // Every day an event covers (an exam week, a trip), not just its first.
    events
      .filter((e) => e.startDate.slice(0, 10) <= today && (e.endDate || e.startDate).slice(0, 10) >= today)
      .forEach((e) => {
        const first = e.startDate.slice(0, 10) === today;
        const last = (e.endDate || e.startDate).slice(0, 10);
        const note = first ? e.startTime : last > today ? `till ${shortDate(last)}` : 'last day';
        list.push({ id: `event-${e._id}`, label: e.title, note, onClick: () => onNavigate(`/calendar/${e._id}`) });
      });
    return list;
  }, [uncovered, leaves, pendingTests, pendingDiscounts, pendingEdits, followUps, alerts, events, today, onNavigate]);

}

/** Live to-dos + her own tasks. Also used on the phone home. */
export function PrincipalTodo(props: PrincipalTodoProps) {
  const items = usePrincipalTodoItems(props);
  return <PrincipalTodoCard items={items} storageKey={PRINCIPAL_TODO_KEY} loading={props.approvalsLoading && items.length === 0} />;
}
