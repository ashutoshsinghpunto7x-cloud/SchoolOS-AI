import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { MapPin, X } from 'lucide-react';
import { toast } from 'sonner';
import type { UserRole } from '@schoolos/types';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { staffAttendanceApi } from '../api/staff-attendance.api';
import { staffAttendanceKeys, useMyAttendanceToday } from '../hooks/useStaffAttendance';
import { distanceMeters, geoPermission, getPosition, isInsideFence, MAX_ACCURACY_METERS, type GeoPermission } from '../lib/geo';

/** Roles that can be employees — must match STAFF_SELF_ROLES in staff-attendance.routes.ts. */
const STAFF_ROLES: UserRole[] = [
  'teacher', 'principal', 'incharge', 'admin', 'reception', 'accountant',
  'operations_manager', 'academic_coordinator', 'driver',
];

/** After a failed attempt, wait this long before trying again. */
const RETRY_COOLDOWN_MS = 2 * 60_000;

function istTimeNow(): string {
  return new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
}
const todayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/**
 * Mounted once in AppLayout. While a staff member (principal included) has
 * SchoolOS open and hasn't checked in today, it checks them in the moment
 * their device is inside the school geofence. The server re-verifies the
 * distance and never checks anyone out.
 *
 * Location is never requested out of the blue: until the person has allowed
 * it, a small card explains why it's needed and asks. If they block it, the
 * card says how to allow it, or to use the QR code at the gate instead.
 */
export function GeoAutoCheckIn() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: settings } = useSchoolSettings();

  const isStaff = !!user && STAFF_ROLES.includes(user.role as UserRole);
  const fence = settings?.geofence;
  const fenceReady = !!fence?.enabled && fence.latitude !== undefined && fence.longitude !== undefined;
  const schoolEnd = settings?.attendanceRules.schoolEndTime ?? '23:59';

  const { data: today, isSuccess, isError } = useMyAttendanceToday({ enabled: isStaff && fenceReady });
  const needsCheckIn = isSuccess && !today?.checkIn && today?.status !== 'absent';
  const active = isStaff && fenceReady && needsCheckIn && !isError && istTimeNow() < schoolEnd;

  const [permission, setPermission] = useState<GeoPermission | null>(null);
  const dismissKey = `schoolos:geo-card-dismissed:${user?.userId ?? 'anon'}`;
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(dismissKey) === todayKey());
  const [asking, setAsking] = useState(false);

  const inFlight = useRef(false);
  const cooldownUntil = useRef(0);
  const stopped = useRef(false);

  // Read the permission without prompting, and follow changes made in settings.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let status: PermissionStatus | undefined;
    void geoPermission().then((p) => { if (!cancelled) setPermission(p); });
    void navigator.permissions?.query({ name: 'geolocation' as PermissionName })
      .then((s) => { status = s; s.onchange = () => setPermission(s.state as GeoPermission); })
      .catch(() => {});
    return () => { cancelled = true; if (status) status.onchange = null; };
  }, [active]);

  /** Sends one fix to the server if it looks like it's on campus. */
  const tryFix = useCallback(async (latitude: number, longitude: number, accuracy: number): Promise<boolean> => {
    if (!fence || fence.latitude === undefined || fence.longitude === undefined) return false;
    if (inFlight.current || stopped.current || Date.now() < cooldownUntil.current) return false;
    if (accuracy > MAX_ACCURACY_METERS) return false; // wait for a better fix
    if (!isInsideFence(distanceMeters(latitude, longitude, fence.latitude, fence.longitude), accuracy, fence.radiusMeters)) return false;

    inFlight.current = true;
    try {
      const res = await staffAttendanceApi.geoCheckIn({ latitude, longitude, accuracy });
      if (!res.inside) { cooldownUntil.current = Date.now() + RETRY_COOLDOWN_MS; return false; }
      stopped.current = true;
      if (res.action === 'check_in') {
        const at = res.record?.checkIn?.time ? new Date(res.record.checkIn.time) : new Date();
        toast.success(`You're at school — checked in at ${at.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`);
      }
      void qc.invalidateQueries({ queryKey: staffAttendanceKeys.all });
      return true;
    } catch {
      // Not an employee, outside hours, imprecise fix… try again later, quietly.
      cooldownUntil.current = Date.now() + RETRY_COOLDOWN_MS;
      return false;
    } finally {
      inFlight.current = false;
    }
  }, [fence, qc]);

  // Watch the position only once permission is granted — never prompts by itself.
  useEffect(() => {
    if (!active || permission !== 'granted') return;
    stopped.current = false;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (istTimeNow() >= schoolEnd) { navigator.geolocation.clearWatch(watchId); return; }
        void tryFix(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy)
          .then((done) => { if (done) navigator.geolocation.clearWatch(watchId); });
      },
      (err) => { if (err.code === err.PERMISSION_DENIED) setPermission('denied'); },
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 60_000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [active, permission, schoolEnd, tryFix]);

  const dismiss = () => {
    localStorage.setItem(dismissKey, todayKey());
    setDismissed(true);
  };

  const askNow = async () => {
    setAsking(true);
    try {
      const pos = await getPosition();
      setPermission('granted');
      const done = await tryFix(pos.latitude, pos.longitude, pos.accuracy);
      if (!done) toast.info("Location is on. You'll be checked in automatically when you reach school.");
    } catch (err) {
      const denied = err instanceof Error && 'kind' in err && (err as { kind: string }).kind === 'denied';
      if (denied) setPermission('denied');
      else toast.error(err instanceof Error ? err.message : 'Could not find your location.');
    } finally {
      setAsking(false);
    }
  };

  if (!active || dismissed || (permission !== 'prompt' && permission !== 'denied')) return null;

  const blocked = permission === 'denied';
  return (
    <div
      role="dialog"
      aria-label="Location check-in"
      className="fixed z-[55] left-3 right-3 bottom-20 sm:left-auto sm:right-5 sm:bottom-5 sm:w-[360px] rounded-2xl bg-white shadow-xl border border-[#E8E2D6] p-4"
    >
      <button type="button" onClick={dismiss} aria-label="Not now" className="absolute right-2 top-2 p-1.5 rounded-full text-gray-400 hover:bg-gray-100 cursor-pointer">
        <X className="w-4 h-4" />
      </button>
      <div className="flex items-start gap-3 pr-6">
        <span className="w-9 h-9 shrink-0 rounded-full bg-[#EEF1F8] flex items-center justify-center">
          <MapPin className="w-[18px] h-[18px] text-[#254A9A]" />
        </span>
        <div className="min-w-0">
          <p className="m-0 text-[14px] font-bold text-[#1B2A4E]">
            {blocked ? 'Location is blocked' : 'Check in automatically at school'}
          </p>
          <p className="m-0 mt-1 text-[12.5px] leading-[18px] text-[#55607A]">
            {blocked
              ? 'Your school marks staff attendance by location. Allow location for SchoolOS in your browser or phone settings — or check in with the QR code at the gate.'
              : 'Your school marks staff attendance by location. SchoolOS uses it only to confirm you are on campus, and stops once you are checked in.'}
          </p>
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={dismiss} className="h-9 px-3 rounded-xl text-[13px] font-semibold text-[#55607A] hover:bg-gray-100 cursor-pointer">
          {blocked ? 'OK' : 'Not now'}
        </button>
        {!blocked && (
          <button
            type="button"
            disabled={asking}
            onClick={() => void askNow()}
            className="h-9 px-4 rounded-xl bg-[#1B2A4E] hover:bg-[#2A3D6E] text-white text-[13px] font-semibold disabled:opacity-60 cursor-pointer"
          >
            {asking ? 'Finding you…' : 'Turn on location'}
          </button>
        )}
      </div>
    </div>
  );
}
