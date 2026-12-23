// Device location for staff check-in. The server re-checks everything; these
// helpers only decide when it is worth asking it.

/** Same limit the server enforces (staff-presence.ts MAX_GEO_ACCURACY_METERS). */
export const MAX_ACCURACY_METERS = 150;

export type GeoPermission = 'granted' | 'prompt' | 'denied' | 'unsupported';

export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Mirrors staff-presence.ts isInsideFence: at least half the reported uncertainty must fit inside the radius. */
export function isInsideFence(distance: number, accuracy: number, radiusMeters: number): boolean {
  return distance + accuracy / 2 <= radiusMeters;
}

/** Current permission without triggering the browser prompt. Older WebViews have no Permissions API: "prompt". */
export async function geoPermission(): Promise<GeoPermission> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return 'unsupported';
  try {
    const status = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
    return (status?.state as GeoPermission | undefined) ?? 'prompt';
  } catch {
    return 'prompt';
  }
}

export class GeoError extends Error {
  constructor(public readonly kind: 'denied' | 'unavailable' | 'timeout' | 'unsupported', message: string) {
    super(message);
  }
}

/** One fresh, high-accuracy fix. Shows the browser's permission prompt if it hasn't been answered yet. */
export function getPosition(timeoutMs = 20_000): Promise<{ latitude: number; longitude: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new GeoError('unsupported', 'This device cannot share its location. Check in with the QR code at the gate.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => reject(
        err.code === err.PERMISSION_DENIED
          ? new GeoError('denied', 'Location is blocked for SchoolOS. Allow it in your browser or phone settings, or check in with the QR code at the gate.')
          : err.code === err.TIMEOUT
            ? new GeoError('timeout', 'Could not find your location in time. Step outside or near a window and try again.')
            : new GeoError('unavailable', 'Could not find your location. Turn on location (GPS) and try again.'),
      ),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15_000 },
    );
  });
}
