import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient, extractErrorMessage } from '@/services/api';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { shrinkPhoto } from '@/features/school-posts/lib/shrinkPhoto';

// Real profile photos. Someone without a photo gets their initials on a soft
// colour (fixed per person via `seed`).

const INITIAL_BGS = ['#E2ECFD', '#DFF5E5', '#FFF1C9', '#EDE4FF', '#FFE5D2', '#D9F3F6', '#FDE2E4', '#F6E1F5'];
function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
const initialsOf = (name = '') =>
  name.trim().split(/\s+/).filter(Boolean).map((n) => n[0]).slice(0, 2).join('').toUpperCase() || '?';

/** A person's photo, else their initials. */
export function StaffAvatar({
  photoUrl,
  name,
  seed,
  size = 44,
  muted = false,
  className = '',
}: {
  photoUrl?: string | null;
  name?: string;
  seed?: string;
  size?: number;
  muted?: boolean;
  className?: string;
}) {
  const tone = muted ? 'grayscale opacity-60' : '';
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

/** The signed-in user's own photo (top bar, profile pages). `photoUrl` overrides the account photo. */
export function MyAvatar({ size = 32, photoUrl, className }: { size?: number; photoUrl?: string | null; className?: string }) {
  const { user } = useAuth();
  const name = user ? `${user.firstName} ${user.lastName}`.trim() : '';
  return <StaffAvatar photoUrl={photoUrl || user?.photoUrl} name={name} seed={user?.userId} size={size} className={className} />;
}

const MAX_PICK_BYTES = 15 * 1024 * 1024;
/** Profile photos are shown small; 512px keeps them sharp and only a few dozen KB. */
const PROFILE_EDGE = 512;

export const profilePhotoApi = {
  async upload(file: File): Promise<void> {
    try {
      const blob = await shrinkPhoto(file, PROFILE_EDGE);
      const form = new FormData();
      form.append('file', blob, 'profile.jpg');
      await apiClient.post('/users/me/photo', form, { headers: { 'Content-Type': 'multipart/form-data' } });
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },
  async remove(): Promise<void> {
    try {
      await apiClient.delete('/users/me/photo');
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },
};

/**
 * "Edit profile": add, change or remove your profile picture. It shows in the
 * top bar and on the staff board.
 */
export function EditProfileModal({ open, onClose, roleLabel }: { open: boolean; onClose: () => void; roleLabel?: string }) {
  const { user, refreshUser } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;
  const name = user ? `${user.firstName} ${user.lastName}`.trim() : '';
  const hasPhoto = !!user?.photoUrl;

  const pick = async (file?: File | null) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('Please choose a picture (JPEG or PNG)'); return; }
    if (file.size > MAX_PICK_BYTES) { toast.error('That picture is too large. Choose one under 15 MB.'); return; }
    setBusy('upload');
    try {
      await profilePhotoApi.upload(file);
      await refreshUser();
      toast.success(hasPhoto ? 'Picture changed' : 'Picture added');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save your picture');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy('remove');
    try {
      await profilePhotoApi.remove();
      await refreshUser();
      toast.success('Picture removed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove your picture');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-profile-title"
        className="w-full max-w-sm bg-white rounded-2xl border border-[#E8E2D6] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 id="edit-profile-title" className="text-base font-bold text-[#1B2A4E]">Edit profile</h3>
          <button type="button" onClick={onClose} disabled={!!busy} aria-label="Close"
            className="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer disabled:opacity-40">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col items-center text-center">
          <div className="relative">
            <MyAvatar size={112} className="ring-4 ring-[#F1ECFB]" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={!!busy}
              aria-label={hasPhoto ? 'Change picture' : 'Add picture'}
              className="absolute bottom-0 right-0 w-9 h-9 rounded-full bg-[#1B2A4E] text-white flex items-center justify-center shadow ring-2 ring-white cursor-pointer disabled:opacity-60"
            >
              {busy === 'upload' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
            </button>
          </div>
          <p className="mt-3 text-[17px] font-bold text-[#1B2A4E]">{name}</p>
          {roleLabel && <p className="text-xs text-[#55607A]">{roleLabel}</p>}
        </div>

        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={!!busy}
            className="h-11 rounded-xl bg-[#1B2A4E] hover:bg-[#152240] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {busy === 'upload' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
            {hasPhoto ? 'Change picture' : 'Add picture'}
          </button>
          {hasPhoto && (
            <button
              type="button"
              onClick={() => void remove()}
              disabled={!!busy}
              className="h-11 rounded-xl border border-[#E8E2D6] text-sm font-semibold text-red-600 hover:bg-red-50 inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {busy === 'remove' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Remove picture
            </button>
          )}
        </div>
        <p className="mt-3 text-[11.5px] text-[#55607A] text-center">
          Your picture shows in the top bar and on the staff board.
        </p>
      </div>
    </div>
  );
}
