import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, MapPin } from 'lucide-react';
import type { StaffAttendanceStatus, StaffPresenceEntry, StaffPresenceGroup, StaffPresenceState } from '@schoolos/types';
import { toast } from 'sonner';
import { useAssignShift, useMarkAttendanceManual, useStaffPresence } from '@/features/employees/hooks/useStaffAttendance';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { cn } from '@/lib/utils';

const DOT: Record<StaffPresenceState, string> = {
  arrived: 'bg-emerald-500',
  expected: 'bg-amber-400',
  absent: 'bg-red-500',
  on_leave: 'bg-gray-400',
};

const STATE_LABEL: Record<StaffPresenceState, string> = {
  arrived: 'Arrived',
  expected: 'Can still arrive',
  absent: 'Absent / not arrived',
  on_leave: 'On leave',
};

const GROUPS: Array<{ key: StaffPresenceGroup; label: string }> = [
  { key: 'teachers', label: 'Teachers' },
  { key: 'staff', label: 'Staff' },
  { key: 'helpers', label: 'Helper staff' },
];

const VIA_LABEL: Record<string, string> = {
  geofence: 'auto (location)',
  self: 'self check-in',
  manual: 'marked manually',
  web: 'QR scan',
};

export function time12(iso?: string): string {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
}

function detail(p: StaffPresenceEntry): string {
  if (p.state === 'arrived') {
    const via = p.via ? VIA_LABEL[p.via] ?? p.via : '';
    return `Arrived ${time12(p.checkInTime)}${p.status === 'late' ? ' (late)' : ''}${via ? ` · ${via}` : ''}`;
  }
  if (p.state === 'on_leave') return 'On approved leave';
  if (p.status === 'absent') return 'Marked absent';
  return p.state === 'expected' ? `Due by ${p.shiftStart}` : `Not arrived (due ${p.shiftStart})`;
}

const MARKS: Array<{ status: StaffAttendanceStatus; label: string; cls: string }> = [
  { status: 'present', label: 'Present', cls: 'bg-emerald-600 text-white' },
  { status: 'late', label: 'Late', cls: 'bg-amber-500 text-white' },
  { status: 'half_day', label: 'Half day', cls: 'bg-sky-600 text-white' },
  { status: 'absent', label: 'Absent', cls: 'bg-red-600 text-white' },
];

function istNow(): string {
  return new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
}
function istClock(iso?: string): string {
  return iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) : '';
}

/**
 * The fallback when a phone is missing, GPS fails or a teacher is out of
 * range: the principal marks them from this card (phone or PC), with the
 * real arrival / leaving time and why it was done by hand.
 */
export function ManualStaffMark({ p }: { p: StaffPresenceEntry }) {
  const mark = useMarkAttendanceManual();
  const existingIn = istClock(p.checkInTime);
  const [inTime, setInTime] = useState(existingIn || istNow());
  const [outTime, setOutTime] = useState('');
  const [reason, setReason] = useState('');

  const send = (status: StaffAttendanceStatus) => {
    mark.mutate(
      {
        employeeId: p.employeeId,
        status,
        // Keep a real (location / QR) check-in unless the principal changed the time.
        ...(status !== 'absent' && inTime && inTime !== existingIn ? { checkInTime: inTime } : {}),
        ...(status !== 'absent' && outTime ? { checkOutTime: outTime } : {}),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      },
      {
        onSuccess: () => toast.success(`${p.fullName}: ${MARKS.find((m) => m.status === status)?.label}${status !== 'absent' && inTime ? ` from ${inTime}` : ''}`),
        onError: (err) => toast.error((err as Error).message),
      },
    );
  };

  return (
    <div className="w-full mt-1 rounded-lg border border-[#E8E2D6] bg-white p-2.5 space-y-2">
      <div className="text-[12px] font-semibold text-[#1B2A4E]">Mark attendance by hand</div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1">
          Arrived
          <input type="time" value={inTime} onChange={(e) => setInTime(e.target.value)} aria-label={`Arrival time for ${p.fullName}`}
            className="h-8 rounded-lg border border-[#E8E2D6] px-2 text-[12px] text-[#1B2A4E]" />
        </label>
        <label className="flex items-center gap-1">
          Left
          <input type="time" value={outTime} onChange={(e) => setOutTime(e.target.value)} aria-label={`Leaving time for ${p.fullName}`}
            className="h-8 rounded-lg border border-[#E8E2D6] px-2 text-[12px] text-[#1B2A4E]" />
        </label>
        <input type="text" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Reason (e.g. phone not working)"
          aria-label={`Reason for marking ${p.fullName} by hand`}
          className="h-8 flex-1 min-w-[160px] rounded-lg border border-[#E8E2D6] px-2 text-[12px] text-[#1B2A4E]" />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {MARKS.map((m) => (
          <button key={m.status} type="button" disabled={mark.isPending} onClick={() => send(m.status)}
            className={cn('h-8 px-3 rounded-lg text-[12px] font-semibold disabled:opacity-50', m.cls, p.status === m.status && 'ring-2 ring-offset-1 ring-[#1B2A4E]')}>
            {mark.isPending && mark.variables?.status === m.status ? 'Saving…' : m.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Principal dashboard: every active employee as a dot —
 * green = arrived, yellow = can still arrive (before school start),
 * red = absent or not arrived after school start. Refreshes every 30 s.
 */
function useNowTick(ms: number) {
  const [, setT] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setT((t) => t + 1), ms);
    return () => window.clearInterval(id);
  }, [ms]);
}

/** "Live · updated 10:42:07" with a pulsing dot while a refresh is in flight. */
function LiveStamp({ updatedAt, fetching, failed }: { updatedAt: number; fetching: boolean; failed: boolean }) {
  useNowTick(15_000);
  const t = updatedAt ? new Date(updatedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '—';
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-[#55607A]">
      <span className="relative flex w-2 h-2">
        {fetching && <span className="absolute inline-flex w-full h-full rounded-full bg-emerald-400 opacity-75 animate-ping" />}
        <span className={cn('relative inline-flex w-2 h-2 rounded-full', failed ? 'bg-red-500' : 'bg-emerald-500')} />
      </span>
      {failed ? `Couldn't refresh — retrying · last ${t}` : `Live · updated ${t}`}
    </span>
  );
}

export function StaffPresenceCard({ className = '', listMaxHeight = 'max-h-[320px]' }: { className?: string; listMaxHeight?: string }) {
  const { data, isLoading, isError, isFetching, dataUpdatedAt } = useStaffPresence();
  const { user } = useAuth();
  const assign = useAssignShift();
  const canAssign = user?.role === 'principal' || user?.role === 'incharge' || user?.role === 'admin';
  const canMark = canAssign || user?.role === 'operations_manager';
  const [selected, setSelected] = useState<string | null>(null);
  // Dropdown sections — Teachers open by default, the rest collapsed.
  // All groups open — the board is meant to be read at a glance; collapse one if it's long.
  const [open, setOpen] = useState<Record<StaffPresenceGroup, boolean>>({ teachers: true, staff: true, helpers: true });
  const [stateFilter, setStateFilter] = useState<StaffPresenceState | 'all'>('all');

  if (isError && !data) {
    return (
      <div className={cn('p-5', className)}>
        <div className="text-[16px] font-bold text-[#1B2A4E]">Teachers &amp; staff — who's in school</div>
        <p className="text-sm text-red-600 mt-1">Couldn't load staff presence. Retrying in the background…</p>
      </div>
    );
  }

  const STATE_ORDER: Record<StaffPresenceState, number> = { absent: 0, expected: 1, on_leave: 2, arrived: 3 };

  return (
    <div className={cn('p-5 space-y-4', className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[16px] font-bold text-[#1B2A4E]">Teachers &amp; staff — who's in school</div>
          <LiveStamp updatedAt={dataUpdatedAt} fetching={isFetching} failed={isError} />
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <Link to={user?.role === 'admin' ? '/admin/staff-register' : '/principal/staff-register'} className="text-[11px] font-semibold text-[#254A9A] hover:underline">
            Monthly register →
          </Link>
          {data && !data.geofenceEnabled && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D9822B]" title="Set the school location in Settings to turn on automatic check-in">
              <MapPin className="w-3.5 h-3.5" /> Auto check-in off
            </span>
          )}
        </div>
      </div>

      {/* Legend + counts — tap one to show only those people */}
      <div className="flex flex-wrap gap-2">
        {(['all', 'arrived', 'expected', 'absent', ...(data?.counts.on_leave ? ['on_leave' as const] : [])] as const).map((s) => {
          const on = stateFilter === s;
          const count = s === 'all' ? data?.staff.length : data?.counts[s];
          return (
            <button
              key={s}
              type="button"
              onClick={() => setStateFilter(s)}
              aria-pressed={on}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] cursor-pointer',
                on ? 'border-[#1B2A4E] bg-[#1B2A4E] text-white' : 'border-[#E8E2D6] bg-white text-[#1B2A4E]',
              )}
            >
              {s !== 'all' && <span className={cn('w-2.5 h-2.5 rounded-full', DOT[s])} />}
              {s === 'all' ? 'Everyone' : STATE_LABEL[s]}
              <b>{count ?? '–'}</b>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="h-20 rounded-xl bg-[#FBF8F3] animate-pulse" />
      ) : data && data.staff.length === 0 ? (
        <p className="text-sm text-[#55607A]">No active staff records yet.</p>
      ) : (
        <div className="rounded-xl border border-[#E8E2D6] divide-y divide-[#E8E2D6] overflow-hidden">
          {GROUPS.map(({ key, label }) => {
            const everyone = data?.staff.filter((s) => s.group === key) ?? [];
            if (everyone.length === 0) return null;
            const counts: Record<StaffPresenceState, number> = { arrived: 0, expected: 0, absent: 0, on_leave: 0 };
            everyone.forEach((p) => { counts[p.state]++; });
            const people = everyone
              .filter((p) => stateFilter === 'all' || p.state === stateFilter)
              .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.fullName.localeCompare(b.fullName));
            const isOpen = open[key];
            return (
              <div key={key} className="bg-white">
                <button
                  type="button"
                  onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}
                  aria-expanded={isOpen}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-left cursor-pointer hover:bg-[#FBF8F3]"
                >
                  <span className="flex-1 min-w-0">
                    <span className="block text-[14px] font-bold text-[#1B2A4E]">{label}</span>
                    <span className="block text-[11px] text-[#55607A]">{counts.arrived}/{everyone.length} in school</span>
                  </span>
                  <span className="flex items-center gap-2 text-[12px] font-semibold text-[#1B2A4E] shrink-0">
                    {(['arrived', 'expected', 'absent', ...(counts.on_leave ? ['on_leave' as const] : [])] as const).map((st) => (
                      <span key={st} className="inline-flex items-center gap-1" title={STATE_LABEL[st]}>
                        <span className={cn('w-2.5 h-2.5 rounded-full', DOT[st])} />{counts[st]}
                      </span>
                    ))}
                  </span>
                  <ChevronDown className={cn('w-4 h-4 text-[#55607A] transition-transform shrink-0', isOpen && 'rotate-180')} />
                </button>

                {isOpen && (
                  people.length === 0 ? (
                    <p className="px-3 pb-3 text-[12px] text-[#55607A]">Nobody here matches this filter.</p>
                  ) : (
                    <ul className={cn(listMaxHeight, 'overflow-y-auto border-t border-[#F0EBDF]')}>
                      {people.map((p) => {
                        const isSel = selected === p.employeeId;
                        return (
                          <li key={p.employeeId} className="border-b last:border-b-0 border-[#F0EBDF]">
                            <button
                              type="button"
                              onClick={() => setSelected((cur) => (cur === p.employeeId ? null : p.employeeId))}
                              aria-expanded={isSel}
                              aria-label={`${p.fullName}: ${STATE_LABEL[p.state]}`}
                              className={cn('w-full flex items-center gap-3 px-3 py-2 text-left cursor-pointer', isSel ? 'bg-[#EEF1F8]' : 'hover:bg-[#FBF8F3]')}
                            >
                              <span className={cn('w-3 h-3 rounded-full shrink-0', DOT[p.state])} />
                              <span className="flex-1 min-w-0">
                                <span className="block text-[13px] font-semibold text-[#1B2A4E] truncate">{p.fullName}</span>
                                <span className="block text-[11px] text-[#55607A] truncate">{p.designation} · {p.shiftName} {p.shiftStart}–{p.shiftEnd}</span>
                              </span>
                              <span className={cn(
                                'text-[11px] font-semibold text-right shrink-0 max-w-[45%]',
                                p.state === 'arrived' ? 'text-emerald-700' : p.state === 'expected' ? 'text-amber-700' : p.state === 'on_leave' ? 'text-gray-500' : 'text-red-600',
                              )}>
                                {detail(p)}
                              </span>
                            </button>
                            {isSel && (
                              <div className="px-3 pb-2.5 pl-9 flex flex-wrap items-center gap-2 text-[12px] text-[#55607A]">
                                <span>Shift: <b className="text-[#1B2A4E]">{p.shiftName}</b> {p.shiftStart}–{p.shiftEnd}{p.shiftAssigned ? '' : ' (default for role)'}</span>
                                {canAssign && data && data.shifts.length > 0 && (
                                  <select
                                    aria-label={`Shift for ${p.fullName}`}
                                    value={p.shiftAssigned ? p.shiftKey : ''}
                                    disabled={assign.isPending}
                                    onChange={(e) =>
                                      assign.mutate(
                                        { employeeId: p.employeeId, shiftKey: e.target.value || null },
                                        {
                                          onSuccess: () => toast.success(`${p.fullName}'s shift updated`),
                                          onError: (err) => toast.error((err as Error).message),
                                        },
                                      )
                                    }
                                    className="h-7 rounded-lg border border-[#E8E2D6] bg-white px-2 text-[12px] text-[#1B2A4E]"
                                  >
                                    <option value="">Default for role</option>
                                    {data.shifts.map((s) => (
                                      <option key={s.key} value={s.key}>{s.name} ({s.startTime}–{s.endTime})</option>
                                    ))}
                                  </select>
                                )}
                                {canMark && p.state !== 'on_leave' && <ManualStaffMark p={p} />}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
