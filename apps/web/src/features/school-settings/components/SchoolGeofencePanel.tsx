import { useEffect, useState } from 'react';
import { MapPin, Loader2, CheckCircle2, AlertCircle, LocateFixed, ExternalLink } from 'lucide-react';
import { useSchoolSettings, useUpdateGeofence } from '../hooks/useSchoolSettings';

const inputCls = 'w-full h-10 px-3 rounded-xl border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#1B2A4E]/20 focus:border-[#1B2A4E]';
const labelCls = 'block text-xs font-semibold text-gray-600 mb-1';

// FNIC Triveni Nagar is the only campus. Its preset point is the Triveni
// Nagar (226020) area centre — OpenStreetMap has no pin for the building —
// so it must be confirmed on site before auto check-in can be trusted.
const FNIC_LABEL = 'FNIC – Florence Nightingale Inter College, Tulsi Puram, Triveni Nagar-2, Lucknow 226020';
const SCHOOL_MAP_SEARCH = 'https://www.google.com/maps/search/?api=1&query=' +
  encodeURIComponent('Florence Nightingale Inter College, Tulsi Puram, Triveni Nagar, Lucknow 226020');

/** Admin/principal sets the school's location + radius for automatic staff check-in. */
export function SchoolGeofencePanel() {
  const { data: settings, isLoading } = useSchoolSettings();
  const { mutateAsync, isPending, error, isSuccess, reset } = useUpdateGeofence();

  const [enabled, setEnabled] = useState(false);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [radius, setRadius] = useState('150');
  const [approximate, setApproximate] = useState(true);
  const [locating, setLocating] = useState(false);
  const [locateMsg, setLocateMsg] = useState<string | null>(null);

  useEffect(() => {
    const g = settings?.geofence;
    if (!g) return;
    setEnabled(g.enabled);
    setLatitude(g.latitude !== undefined ? String(g.latitude) : '');
    setLongitude(g.longitude !== undefined ? String(g.longitude) : '');
    setRadius(String(g.radiusMeters));
    setApproximate(g.approximate ?? false);
  }, [settings]);

  function captureCurrentLocation() {
    if (!('geolocation' in navigator)) {
      setLocateMsg('This device cannot share its location.');
      return;
    }
    setLocating(true);
    setLocateMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setApproximate(false);
        setLocateMsg(`School gate location captured (±${Math.round(pos.coords.accuracy)} m). Check it on the map, then Save.`);
        setLocating(false);
      },
      (err) => {
        setLocateMsg(err.code === err.PERMISSION_DENIED ? 'Location permission was denied.' : 'Could not get your location. Try again outdoors.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    reset();
    const lat = latitude.trim() === '' ? undefined : Number(latitude);
    const lng = longitude.trim() === '' ? undefined : Number(longitude);
    await mutateAsync({ enabled, latitude: lat, longitude: lng, radiusMeters: Number(radius), label: FNIC_LABEL, approximate });
  }

  const errMsg = error instanceof Error ? error.message : null;
  const hasCoords = latitude.trim() !== '' && longitude.trim() !== '';
  const mapUrl = hasCoords && !approximate
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`
    : SCHOOL_MAP_SEARCH;

  if (isLoading) {
    return <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 h-48 animate-pulse mt-5" />;
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 mt-5">
      <div className="flex items-center gap-2 mb-1">
        <MapPin className="w-4 h-4 text-gray-400" />
        <h2 className="text-sm font-bold text-gray-900">School Location &amp; Auto Check-In</h2>
      </div>
      <p className="text-xs text-gray-400 mb-2">
        Staff are checked in automatically when their phone is inside this radius of the school while the SchoolOS
        app is open.
      </p>
      <p className="text-xs font-semibold text-gray-700 mb-3">📍 {FNIC_LABEL}</p>
      {approximate && (
        <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 rounded-xl px-3 py-2 mb-4">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            These coordinates are the centre of Triveni Nagar, not the school building. Stand at the FNIC gate, tap
            “Use my current location”, then Save — before turning auto check-in on.
          </span>
        </div>
      )}

      <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
        <label className="flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="w-4 h-4 rounded accent-[#1B2A4E]"
          />
          <span className="text-sm font-semibold text-gray-800">Turn on automatic check-in</span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label>
            <span className={labelCls}>Latitude</span>
            <input inputMode="decimal" value={latitude} onChange={(e) => { setLatitude(e.target.value); setApproximate(false); }} className={inputCls} />
          </label>
          <label>
            <span className={labelCls}>Longitude</span>
            <input inputMode="decimal" value={longitude} onChange={(e) => { setLongitude(e.target.value); setApproximate(false); }} className={inputCls} />
          </label>
          <label>
            <span className={labelCls}>Radius (metres)</span>
            <input type="number" min={25} max={2000} value={radius} onChange={(e) => setRadius(e.target.value)} className={inputCls} />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={captureCurrentLocation}
            disabled={locating}
            className="h-9 px-3 rounded-xl border border-[#1B2A4E]/20 text-[#1B2A4E] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#EEF1F8] disabled:opacity-60"
          >
            {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LocateFixed className="w-3.5 h-3.5" />}
            Use my current location
          </button>
          <a
            href={mapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3 rounded-xl border border-gray-200 text-gray-600 text-xs font-semibold flex items-center gap-1.5 hover:bg-gray-50"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {hasCoords && !approximate ? 'Check on map' : 'Find FNIC on map'}
          </a>
        </div>
        {locateMsg && <p className="text-xs text-gray-500">{locateMsg}</p>}

        {errMsg && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {errMsg}
          </div>
        )}
        {isSuccess && !errMsg && (
          <div className="flex items-center gap-2 text-sm text-emerald-700 bg-emerald-50 rounded-xl px-3 py-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> School location saved.
          </div>
        )}

        <button
          type="submit"
          disabled={isPending}
          className="h-10 px-4 bg-[#1B2A4E] hover:bg-[#2C4177] disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center gap-2"
        >
          {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Save Location
        </button>
      </form>
    </div>
  );
}
