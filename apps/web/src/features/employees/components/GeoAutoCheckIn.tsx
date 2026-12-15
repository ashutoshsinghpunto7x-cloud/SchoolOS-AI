import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { UserRole } from '@schoolos/types';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { staffAttendanceApi } from '../api/staff-attendance.api';
import { staffAttendanceKeys, useMyAttendanceToday } from '../hooks/useStaffAttendance';

/** Roles that can be employees — must match STAFF_SELF_ROLES in staff-attendance.routes.ts. */
const STAFF_ROLES: UserRole[] = [
  'teacher', 'principal', 'incharge', 'admin', 'reception', 'accountant',
  'operations_manager', 'academic_coordinator', 'driver',
];

/** Same limit the server enforces (staff-presence.ts MAX_GEO_ACCURACY_METERS). */
const MAX_ACCURACY_METERS = 150;
/** After a failed attempt, wait this long before trying again. */
const RETRY_COOLDOWN_MS = 2 * 60_000;

function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

function istTimeNow(): string {
  return new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
}

/**
 * Invisible watcher mounted once in AppLayout. While a staff member has
 * SchoolOS open (browser or the Android app's WebView) and hasn't checked in
 * today, it watches the device location and checks them in automatically
 * the moment they are inside the school geofence. The server re-verifies the
 * distance. It never checks anyone out.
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

  const inFlight = useRef(false);
  const cooldownUntil = useRef(0);

  useEffect(() => {
    if (!active || !fence || !('geolocation' in navigator)) return;
    const { latitude: lat, longitude: lng, radiusMeters } = fence as { latitude: number; longitude: number; radiusMeters: number };
    let watchId: number | null = null;

    const stop = () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      watchId = null;
    };

    const onFix = async (pos: GeolocationPosition) => {
      const { latitude, longitude, accuracy } = pos.coords;
      if (inFlight.current || Date.now() < cooldownUntil.current) return;
      if (istTimeNow() >= schoolEnd) { stop(); return; }
      if (accuracy > MAX_ACCURACY_METERS) return; // wait for a better fix
      if (distanceMeters(latitude, longitude, lat, lng) > radiusMeters) return;

      inFlight.current = true;
      try {
        const res = await staffAttendanceApi.geoCheckIn({ latitude, longitude, accuracy });
        if (res.inside) {
          stop();
          if (res.action === 'check_in') {
            const at = res.record?.checkIn?.time ? new Date(res.record.checkIn.time) : new Date();
            toast.success(`You're at school — checked in at ${at.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`);
          }
          void qc.invalidateQueries({ queryKey: staffAttendanceKeys.all });
        } else {
          cooldownUntil.current = Date.now() + RETRY_COOLDOWN_MS;
        }
      } catch {
        // Not an employee, outside hours, imprecise fix… try again later, quietly.
        cooldownUntil.current = Date.now() + RETRY_COOLDOWN_MS;
      } finally {
        inFlight.current = false;
      }
    };

    watchId = navigator.geolocation.watchPosition(
      (pos) => { void onFix(pos); },
      (err) => { if (err.code === err.PERMISSION_DENIED) stop(); },
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 60_000 },
    );
    return stop;
  }, [active, fence, schoolEnd, qc]);

  return null;
}
