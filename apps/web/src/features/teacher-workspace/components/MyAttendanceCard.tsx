import { useState } from 'react';
import { CheckCircle2, Loader2, LogIn, LogOut, MapPin } from 'lucide-react';
import { useMyAttendanceToday, useSelfPunch } from '@/features/employees/hooks/useStaffAttendance';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { getPosition } from '@/features/employees/lib/geo';
import { useSendInternalMessage } from '@/features/internal-messages/hooks/useInternalMessages';
import { useAuth } from '@/features/auth/hooks/useAuth';

const STATUS_LABEL: Record<string, string> = {
  present: 'Present', late: 'Late', half_day: 'Half Day', absent: 'Absent',
};

function timeLabel(iso?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

/** Teacher marks their own attendance; the principal sees it live. While the
 *  school checks attendance by location, the tap sends the phone's position and
 *  only counts on campus (the server decides). */
export function MyAttendanceCard({ className = '' }: { className?: string }) {
  const { data: record, isLoading, isError } = useMyAttendanceToday();
  const { mutate, isPending, error } = useSelfPunch();
  const { data: settings } = useSchoolSettings();
  const fence = settings?.geofence;
  const byLocation = !!fence?.enabled && fence.latitude !== undefined && fence.longitude !== undefined;
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const ask = useSendInternalMessage();
  const { user } = useAuth();
  const [asked, setAsked] = useState(false);

  const onTap = async () => {
    setGeoError(null);
    if (!byLocation) { mutate(undefined); return; }
    setLocating(true);
    try {
      mutate(await getPosition());
    } catch (err) {
      setGeoError(err instanceof Error ? err.message : 'Could not find your location.');
    } finally {
      setLocating(false);
    }
  };
  const busy = isPending || locating;

  // No phone signal, GPS off or out of range: one tap asks the principal to
  // mark it from their dashboard, with the time the teacher actually arrived.
  const askPrincipal = (problem: string) => {
    const now = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
    const checkedInAlready = Boolean(record?.checkIn);
    ask.mutate({
      recipientRole: 'principal',
      priority: 'high',
      subject: `${checkedInAlready ? 'Check-out' : 'Attendance'} request — ${user ? `${user.firstName} ${user.lastName}`.trim() || user.email : 'a teacher'}`,
      body: `I couldn't ${checkedInAlready ? 'check out' : 'check in'} on the app at ${now} (${problem}). ` +
        `Please mark me from your dashboard: Teachers & staff → tap my name → ${checkedInAlready ? 'set leaving time' : 'Present'}.`,
    }, { onSuccess: () => setAsked(true) });
  };

  // No linked employee record (or any load failure) — hide rather than nag.
  if (isError) return null;

  const checkedIn = Boolean(record?.checkIn);
  const checkedOut = Boolean(record?.checkOut);

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-gray-900 dark:text-white">My Attendance</p>
          {isLoading ? (
            <p className="text-xs text-gray-400 mt-0.5">Loading…</p>
          ) : !checkedIn ? (
            <p className="text-xs text-gray-500 dark:text-white/50 mt-0.5">You haven't checked in today.</p>
          ) : (
            <p className="text-xs text-gray-500 dark:text-white/50 mt-0.5">
              {STATUS_LABEL[record!.status] ?? record!.status} · In {timeLabel(record!.checkIn?.time)}
              {checkedOut && ` · Out ${timeLabel(record!.checkOut?.time)}`}
            </p>
          )}
        </div>

        {checkedOut ? (
          <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 shrink-0">
            <CheckCircle2 className="w-4 h-4" /> Done for today
          </span>
        ) : (
          <button
            type="button"
            disabled={isLoading || busy}
            onClick={() => void onTap()}
            className={`shrink-0 h-11 px-5 rounded-xl text-sm font-bold text-white flex items-center gap-2 disabled:opacity-60 transition-colors ${
              checkedIn ? 'bg-orange-500 hover:bg-orange-600' : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : checkedIn ? <LogOut className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
            {checkedIn ? 'Check Out' : 'Check In'}
          </button>
        )}
      </div>
      {byLocation && !checkedOut && !geoError && !error && (
        <p className="text-[11px] text-gray-400 dark:text-white/40 mt-2 flex items-center gap-1">
          <MapPin className="w-3 h-3 shrink-0" /> {locating ? 'Finding your location…' : 'Uses your location — works on campus only.'}
        </p>
      )}
      {(geoError || error) && <p className="text-xs text-red-600 mt-2">{geoError ?? error?.message}</p>}
      {(geoError || error) && !checkedOut && user?.role !== 'principal' && user?.role !== 'admin' && (
        asked ? (
          <p className="text-xs text-emerald-700 mt-1">Sent. The principal will mark your attendance.</p>
        ) : (
          <button
            type="button"
            disabled={ask.isPending}
            onClick={() => askPrincipal(geoError ?? error?.message ?? 'check-in failed')}
            className="mt-1.5 text-xs font-semibold text-[#254A9A] hover:underline disabled:opacity-60"
          >
            {ask.isPending ? 'Sending…' : 'Can\'t check in? Ask the principal to mark you'}
          </button>
        )
      )}
      {ask.isError && <p className="text-xs text-red-600 mt-1">{(ask.error as Error).message}</p>}
    </div>
  );
}
