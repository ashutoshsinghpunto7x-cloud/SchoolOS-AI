import { useId, useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, extractErrorMessage } from '@/services/api';
import { useAuth } from '@/features/auth/hooks/useAuth';

// Illustrated staff avatars. The id list must match the server's
// apps/server/src/features/users/avatar-presets.ts (unknown ids are rejected).
// Someone who hasn't picked one gets a neutral initials circle; we never guess
// a face for them.

type Hair =
  | 'short' | 'side' | 'long' | 'bun' | 'braid' | 'ponytail' | 'hijab' | 'turban' | 'bald' | 'curly' | 'pixie';
type Outfit = 'collar' | 'kurta' | 'sari' | 'blazer' | 'plain';

export interface AvatarPreset {
  id: string;
  bg: string;
  skin: string;
  hair: string;
  hairStyle: Hair;
  outfit: Outfit;
  cloth: string;
  accent?: string;
  glasses?: boolean;
  bindi?: boolean;
  facial?: 'beard' | 'moustache';
  /** Beard / moustache / brow colour when it differs from `hair` (e.g. a coloured turban). */
  facialColor?: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'av01', bg: '#FDE2E4', skin: '#E2A47F', hair: '#2A1E1A', hairStyle: 'bun',      outfit: 'sari',   cloth: '#E8590C', accent: '#FFD43B', bindi: true },
  { id: 'av02', bg: '#E2ECFD', skin: '#C98B62', hair: '#1F1A17', hairStyle: 'side',     outfit: 'collar', cloth: '#1C7ED6' },
  { id: 'av03', bg: '#DFF5E5', skin: '#E6B08E', hair: '#0B7285', hairStyle: 'hijab',    outfit: 'plain',  cloth: '#0B7285' },
  { id: 'av04', bg: '#FFF1C9', skin: '#B97A55', hair: '#E9ECEF', hairStyle: 'bald',     outfit: 'kurta',  cloth: '#F59F00', glasses: true },
  { id: 'av05', bg: '#EDE4FF', skin: '#D99873', hair: '#231B17', hairStyle: 'long',     outfit: 'sari',   cloth: '#7048E8', accent: '#F783AC', bindi: true },
  { id: 'av06', bg: '#D9F3F6', skin: '#C68660', hair: '#16120F', hairStyle: 'short',    outfit: 'kurta',  cloth: '#2B8A3E', facial: 'beard' },
  { id: 'av07', bg: '#FFE5D2', skin: '#E4AA86', hair: '#3B2A22', hairStyle: 'ponytail', outfit: 'collar', cloth: '#E8590C', glasses: true },
  { id: 'av08', bg: '#FFF1C9', skin: '#B9764F', hair: '#E8590C', hairStyle: 'turban',   outfit: 'blazer', cloth: '#1B2A4E', facial: 'beard', facialColor: '#1F1A17' },
  { id: 'av09', bg: '#E2ECFD', skin: '#E8B593', hair: '#1E1E1E', hairStyle: 'braid',    outfit: 'plain',  cloth: '#F08C00' },
  { id: 'av10', bg: '#F6E1F5', skin: '#A86B46', hair: '#14110F', hairStyle: 'side',     outfit: 'blazer', cloth: '#364FC7', glasses: true },
  { id: 'av11', bg: '#DFF5E5', skin: '#D49470', hair: '#ADB5BD', hairStyle: 'bun',      outfit: 'sari',   cloth: '#C2255C', accent: '#FCC419', glasses: true },
  { id: 'av12', bg: '#FDE2E4', skin: '#C9875E', hair: '#2F2620', hairStyle: 'curly',    outfit: 'collar', cloth: '#5F3DC4' },
  { id: 'av13', bg: '#EDE4FF', skin: '#E0A07A', hair: '#1A1614', hairStyle: 'pixie',    outfit: 'blazer', cloth: '#2B8A3E', glasses: true },
  { id: 'av14', bg: '#D9F3F6', skin: '#B57350', hair: '#121010', hairStyle: 'short',    outfit: 'collar', cloth: '#C92A2A', facial: 'moustache' },
  { id: 'av15', bg: '#FFE5D2', skin: '#DDA07B', hair: '#251C18', hairStyle: 'long',     outfit: 'kurta',  cloth: '#0CA678', bindi: true },
  { id: 'av16', bg: '#E2ECFD', skin: '#C08058', hair: '#DEE2E6', hairStyle: 'side',     outfit: 'kurta',  cloth: '#495057', glasses: true, facial: 'moustache' },
];

const PRESET_BY_ID = new Map(AVATAR_PRESETS.map((p) => [p.id, p]));
export const findAvatarPreset = (id?: string | null) => (id ? PRESET_BY_ID.get(id) : undefined);

const INITIAL_BGS = ['#E2ECFD', '#DFF5E5', '#FFF1C9', '#EDE4FF', '#FFE5D2', '#D9F3F6', '#FDE2E4', '#F6E1F5'];
function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
const initialsOf = (name = '') =>
  name.trim().split(/\s+/).filter(Boolean).map((n) => n[0]).slice(0, 2).join('').toUpperCase() || '?';

// ── Drawing ──────────────────────────────────────────────────────────────────

function HairBack({ p }: { p: AvatarPreset }) {
  switch (p.hairStyle) {
    case 'long':
      return <path d="M18.5 31C17.5 17 24.5 13.5 32 13.5S46.5 17 45.5 31L47 47C42 50 22 50 17 47Z" fill={p.hair} />;
    case 'bun':
      return <circle cx="32" cy="12.5" r="6" fill={p.hair} />;
    case 'braid':
      return (
        <g fill={p.hair}>
          <path d="M19.5 30C19 18 25 14.5 32 14.5S45 18 44.5 30Z" />
          {[0, 1, 2, 3].map((i) => <ellipse key={i} cx={43.5 + i * 0.6} cy={33 + i * 5} rx="3" ry="3.2" />)}
        </g>
      );
    case 'ponytail':
      return <path d="M42 18C49 17 51 25 49 33C48 38 45 40 44 38C46 32 45 24 41 21Z" fill={p.hair} />;
    case 'hijab':
      return <path d="M16.5 35C15.5 18 23.5 12.5 32 12.5S48.5 18 47.5 35C47.5 46 41 52 32 52S16.5 46 16.5 35Z" fill={p.hair} />;
    default:
      return null;
  }
}

function HairFront({ p }: { p: AvatarPreset }) {
  const c = p.hair;
  switch (p.hairStyle) {
    case 'short':
      return <path d="M20.6 28.5C19.8 18.5 25.5 15.5 32 15.5S44.2 18.5 43.4 28.5C42 23.5 38 21.2 32 21.2S22 23.5 20.6 28.5Z" fill={c} />;
    case 'side':
      return <path d="M20.6 29C19.6 18.5 25.6 15 32.5 15.5C39.5 16 44.4 19.5 43.4 29C41.6 23 37 22.6 30 20.6C27 23 23.4 24.6 20.6 29Z" fill={c} />;
    case 'pixie':
      return <path d="M20.4 30C19 18 25.5 14.8 32.5 15.2C40 15.6 45.2 19.5 43.6 28C41 25.5 39.5 22 36 21.2C32 24.5 25 25 20.4 30Z" fill={c} />;
    case 'long':
    case 'bun':
    case 'braid':
    case 'ponytail':
      return <path d="M20.5 30C20 19.5 26 15.5 32 15.5S44 19.5 43.5 30C41.5 23.5 36.5 20.5 32 19.8C27.5 20.5 22.5 23.5 20.5 30Z" fill={c} />;
    case 'curly':
      return (
        <g fill={c}>
          {[[22, 24], [24.5, 19.5], [29, 16.5], [34.5, 16], [39.5, 18.5], [42.5, 23]].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="4.6" />
          ))}
        </g>
      );
    case 'bald':
      return (
        <g fill={c}>
          <path d="M20.6 31.5C20.2 27 21 24.5 23 23.2L23.4 31Z" />
          <path d="M43.4 31.5C43.8 27 43 24.5 41 23.2L40.6 31Z" />
        </g>
      );
    case 'turban':
      return (
        <g>
          <path d="M19.4 26C18.8 15.5 25 11.5 32 11.5S45.2 15.5 44.6 26C40.5 22.2 36 21.6 32 23.6C28 21.6 23.5 22.2 19.4 26Z" fill={c} />
          <path d="M23 21.5C27 17 35 15 41 19" stroke="#00000022" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        </g>
      );
    case 'hijab':
      return <path d="M19.8 33C19.6 22 25 17.6 32 17.6S44.4 22 44.2 33C42.6 25.5 38 21.8 32 21.8S21.4 25.5 19.8 33Z" fill="#00000018" />;
    default:
      return null;
  }
}

function Outfit({ p }: { p: AvatarPreset }) {
  return (
    <g>
      <path d="M9 66C10 51 19 45.5 32 45.5S54 51 55 66Z" fill={p.cloth} />
      {p.outfit === 'collar' && <path d="M27 45.4L32 51.5L37 45.4L35.2 44.6L32 48.4L28.8 44.6Z" fill="#FFFFFF" />}
      {p.outfit === 'kurta' && (
        <g>
          <path d="M32 46.5V56" stroke="#00000030" strokeWidth="1.3" />
          <circle cx="32" cy="50" r="0.8" fill="#FFFFFFCC" />
          <circle cx="32" cy="53.5" r="0.8" fill="#FFFFFFCC" />
        </g>
      )}
      {p.outfit === 'sari' && <path d="M37.5 45.6C42.5 47.5 46.5 53 47.6 66H40.2C39.4 56 36.5 49.5 33 46.3Z" fill={p.accent ?? '#FFD43B'} />}
      {p.outfit === 'blazer' && (
        <g>
          <path d="M28 45.6L32 54L36 45.6Z" fill="#FFFFFF" />
          <path d="M26.5 45.8L31.4 55L28.6 56.5L24.4 47Z" fill="#00000030" />
          <path d="M37.5 45.8L32.6 55L35.4 56.5L39.6 47Z" fill="#00000030" />
        </g>
      )}
    </g>
  );
}

function AvatarArt({ p }: { p: AvatarPreset }) {
  const clip = useId();
  const beard = p.facial === 'beard';
  const greyHair = ['#E9ECEF', '#DEE2E6', '#ADB5BD'].includes(p.hair);
  const browColor = p.facialColor ?? (p.hairStyle === 'hijab' ? '#2A1E1A' : greyHair ? '#6B5B53' : p.hair);
  const facialColor = p.facialColor ?? p.hair;
  return (
    <>
      <defs>
        <clipPath id={clip}><circle cx="32" cy="32" r="32" /></clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <circle cx="32" cy="32" r="32" fill={p.bg} />
        <HairBack p={p} />
        <Outfit p={p} />
        <rect x="28" y="38" width="8" height="9" rx="3.5" fill={p.skin} />
        <path d="M28 43.5C30.5 45 33.5 45 36 43.5V40H28Z" fill="#00000014" />
        {p.hairStyle !== 'hijab' && p.hairStyle !== 'turban' && (
          <>
            <circle cx="20.8" cy="31" r="2.6" fill={p.skin} />
            <circle cx="43.2" cy="31" r="2.6" fill={p.skin} />
          </>
        )}
        <ellipse cx="32" cy="30" rx="11.2" ry="12.6" fill={p.skin} />
        {beard && <path d="M21 30.5C21.5 41 26.5 45.5 32 45.5S42.5 41 43 30.5C41.5 35.5 38 37.6 32 37.6S22.5 35.5 21 30.5Z" fill={facialColor} />}
        <HairFront p={p} />
        {/* brows */}
        <path d="M25.3 26.4Q27.5 25.2 29.6 26.2M34.4 26.2Q36.5 25.2 38.7 26.4" stroke={browColor} strokeWidth="1.1" strokeLinecap="round" fill="none" />
        {/* eyes */}
        <ellipse cx="27.5" cy="29.6" rx="1.3" ry="1.6" fill="#2B2118" />
        <ellipse cx="36.5" cy="29.6" rx="1.3" ry="1.6" fill="#2B2118" />
        {/* nose + cheeks */}
        <path d="M32 30.5Q30.9 33 32.6 33.6" stroke="#00000033" strokeWidth="1" strokeLinecap="round" fill="none" />
        <circle cx="25" cy="34" r="2" fill="#F08C7E" opacity="0.28" />
        <circle cx="39" cy="34" r="2" fill="#F08C7E" opacity="0.28" />
        {p.facial === 'moustache' && <path d="M27.6 35.4C29.4 34 31 34.3 32 35.2C33 34.3 34.6 34 36.4 35.4C34.6 36.6 33 36.3 32 35.8C31 36.3 29.4 36.6 27.6 35.4Z" fill={facialColor} />}
        <path d="M28.8 36.4Q32 39 35.2 36.4" stroke={beard ? '#F6D2BF' : '#8A3B2A'} strokeWidth="1.3" strokeLinecap="round" fill="none" />
        {p.bindi && <circle cx="32" cy="24.6" r="1" fill="#E03131" />}
        {p.glasses && (
          <g stroke="#2B2118" strokeWidth="1.2" fill="#FFFFFF22">
            <rect x="23.6" y="26.9" width="7.6" height="5.6" rx="2.4" />
            <rect x="32.8" y="26.9" width="7.6" height="5.6" rx="2.4" />
            <path d="M31.2 29H32.8" fill="none" />
          </g>
        )}
      </g>
    </>
  );
}

/**
 * A staff member's face: their chosen illustrated avatar, else their photo,
 * else initials on a pastel circle (colour fixed per person via `seed`).
 */
export function StaffAvatar({
  preset,
  photoUrl,
  name,
  seed,
  size = 44,
  muted = false,
  className = '',
}: {
  preset?: string | null;
  photoUrl?: string | null;
  name?: string;
  seed?: string;
  size?: number;
  muted?: boolean;
  className?: string;
}) {
  const p = findAvatarPreset(preset);
  const tone = muted ? 'grayscale opacity-60' : '';
  if (p) {
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={name ? `${name}'s avatar` : 'Avatar'}
        className={`rounded-full shrink-0 ${tone} ${className}`}>
        <AvatarArt p={p} />
      </svg>
    );
  }
  if (photoUrl) {
    return (
      <img src={photoUrl} alt={name ?? ''} width={size} height={size}
        className={`rounded-full object-cover shrink-0 ${tone} ${className}`} style={{ width: size, height: size }} />
    );
  }
  const bg = INITIAL_BGS[hashString(seed || name || '?') % INITIAL_BGS.length];
  return (
    <span
      aria-label={name}
      className={`rounded-full shrink-0 inline-flex items-center justify-center font-bold text-[#1B2A4E] ${tone} ${className}`}
      style={{ width: size, height: size, backgroundColor: bg, fontSize: Math.max(10, Math.round(size * 0.36)) }}
    >
      {initialsOf(name)}
    </span>
  );
}

/** The signed-in user's own avatar (topbar, profile pages). */
export function MyAvatar({ size = 32, photoUrl, className }: { size?: number; photoUrl?: string | null; className?: string }) {
  const { user } = useAuth();
  const name = user ? `${user.firstName} ${user.lastName}`.trim() : '';
  return <StaffAvatar preset={user?.avatarPreset} photoUrl={photoUrl} name={name} seed={user?.userId} size={size} className={className} />;
}

export const avatarApi = {
  async set(avatarPreset: string | null): Promise<void> {
    try {
      await apiClient.patch('/users/me/avatar', { avatarPreset });
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },
};

/** Grid of illustrated avatars; saves to the account so it shows everywhere (incl. the principal's board). */
export function AvatarPickerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, refreshUser } = useAuth();
  const [saving, setSaving] = useState<string | null>(null);
  if (!open) return null;

  const current = user?.avatarPreset ?? null;
  const name = user ? `${user.firstName} ${user.lastName}`.trim() : '';

  const choose = async (id: string | null) => {
    if (saving) return;
    setSaving(id ?? 'none');
    try {
      await avatarApi.set(id);
      await refreshUser();
      toast.success(id ? 'Avatar updated' : 'Avatar removed');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save your avatar');
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="avatar-picker-title"
        className="w-full max-w-md bg-white rounded-2xl border border-[#E8E2D6] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 id="avatar-picker-title" className="text-base font-bold text-[#1B2A4E]">Choose your avatar</h3>
          <button type="button" onClick={onClose} aria-label="Close"
            className="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-[#55607A] mt-1 mb-4">
          Shown on your profile, in chats and on the principal&apos;s staff board. You can change it any time.
        </p>

        <div className="grid grid-cols-4 gap-2.5">
          {AVATAR_PRESETS.map((p, i) => {
            const selected = current === p.id;
            return (
              <button
                key={p.id}
                type="button"
                disabled={!!saving}
                onClick={() => void choose(p.id)}
                aria-label={`Avatar ${i + 1}${selected ? ' (current)' : ''}`}
                aria-pressed={selected}
                className={`relative aspect-square rounded-2xl flex items-center justify-center border-2 transition-all cursor-pointer disabled:cursor-wait ${
                  selected ? 'border-[#1B2A4E] bg-[#EEF1F8]' : 'border-transparent hover:border-[#254A9A]/30 hover:bg-[#FBF8F3]'
                }`}
              >
                <StaffAvatar preset={p.id} size={60} />
                {saving === p.id && (
                  <span className="absolute inset-0 rounded-2xl bg-white/60 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-[#1B2A4E]" />
                  </span>
                )}
                {selected && (
                  <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#1B2A4E] text-white flex items-center justify-center">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <StaffAvatar name={name} seed={user?.userId} size={32} />
            <span className="text-xs text-[#55607A] truncate">No avatar: show your photo or initials</span>
          </div>
          <button
            type="button"
            disabled={!!saving || !current}
            onClick={() => void choose(null)}
            className="h-8 px-3 rounded-lg border border-[#E8E2D6] text-xs font-semibold text-[#1B2A4E] hover:bg-gray-50 disabled:opacity-40 cursor-pointer shrink-0"
          >
            {saving === 'none' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Use this'}
          </button>
        </div>
      </div>
    </div>
  );
}
