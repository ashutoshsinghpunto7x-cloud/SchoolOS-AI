import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Camera, Loader2, Lock, Send, Smile, Trash2, User2 } from 'lucide-react';
import { AvatarPickerModal, MyAvatar } from '@/components/avatars/StaffAvatarCatalog';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { toast } from 'sonner';
import { useTeacherWorkspace, teacherWorkspaceKeys } from '../hooks/useTeacherWorkspace';
import { teacherWorkspaceApi } from '../api/teacher-workspace.api';
import { goBackOrFallback } from '@/lib/navigation';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

const CHANGEABLE: Array<{ key: string; label: string }> = [
  { key: 'name', label: 'Name' },
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email' },
  { key: 'department', label: 'Department' },
  { key: 'subjects', label: 'Subjects' },
  { key: 'classes', label: 'Assigned classes' },
  { key: 'other', label: 'Something else' },
];

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="py-3 border-b last:border-b-0 border-gray-100 dark:border-white/5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 dark:text-white/30">{label}</p>
      <p className="text-sm font-medium text-gray-800 dark:text-white mt-0.5 break-words">{value || '—'}</p>
    </div>
  );
}

/**
 * Teacher's full profile. The photo is the only thing a teacher can change
 * here; every other detail is read-only and can only be changed by sending a
 * request to the principal.
 */
export function TeacherEditProfilePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data, isLoading } = useTeacherWorkspace();
  const teacher = data?.teacher;
  const fileRef = useRef<HTMLInputElement>(null);

  const [fields, setFields] = useState<string[]>([]);
  const [details, setDetails] = useState('');

  const refresh = () => qc.invalidateQueries({ queryKey: teacherWorkspaceKeys.me });

  const upload = useMutation({
    mutationFn: (file: File) => teacherWorkspaceApi.uploadMyPhoto(file),
    onSuccess: () => { void refresh(); toast.success('Profile photo updated'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const removePhoto = useMutation({
    mutationFn: () => teacherWorkspaceApi.removeMyPhoto(),
    onSuccess: () => { void refresh(); toast.success('Profile photo removed'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const request = useMutation({
    mutationFn: () => teacherWorkspaceApi.requestProfileChange({ fields, details: details.trim() }),
    onSuccess: () => { setFields([]); setDetails(''); toast.success('Request sent to the principal'); },
    onError: (e: Error) => toast.error(e.message),
  });

  const { user } = useAuth();
  const [avatarOpen, setAvatarOpen] = useState(false);

  const pickPhoto = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('Please choose an image'); return; }
    if (file.size > MAX_PHOTO_BYTES) { toast.error('Photo must be under 5 MB'); return; }
    upload.mutate(file);
    if (fileRef.current) fileRef.current.value = '';
  };

  const busy = upload.isPending || removePhoto.isPending;

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-transparent">
      <div className="bg-white teacher-glass-card border-b border-gray-100 dark:border-white/5 px-4 py-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => goBackOrFallback(navigate, '/teacher/profile')}
          aria-label="Back"
          className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-gray-600 dark:text-white/60" />
        </button>
        <h1 className="text-base font-bold text-gray-900 dark:text-white">Edit Profile</h1>
      </div>

      {isLoading ? (
        <div className="p-4 space-y-4 animate-pulse">
          <div className="bg-white dark:bg-white/5 rounded-2xl h-40" />
          <div className="bg-white dark:bg-white/5 rounded-2xl h-64" />
        </div>
      ) : !teacher ? (
        <div className="p-6 text-center text-gray-400 mt-10">
          <User2 className="w-12 h-12 mx-auto mb-3 text-gray-300" />
          <p className="font-medium">Profile not found</p>
        </div>
      ) : (
        <div className="px-4 py-5 space-y-4 max-w-xl mx-auto">
          {/* Photo — the one thing a teacher can change */}
          <div className="bg-white teacher-glass-card rounded-2xl border border-gray-100 dark:border-white/5 shadow-sm p-5 text-center">
            <div className="relative w-28 h-28 mx-auto">
              <MyAvatar size={112} photoUrl={teacher.photoUrl} className="border-4 border-white shadow" />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
                aria-label="Change profile photo"
                className="absolute bottom-0 right-0 w-9 h-9 rounded-full bg-[#00A884] text-white flex items-center justify-center shadow ring-2 ring-white disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
              </button>
            </div>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickPhoto(e.target.files?.[0])} />
            <h2 className="mt-3 text-lg font-bold text-gray-900 dark:text-white">{teacher.fullName}</h2>
            <div className="mt-3 flex justify-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setAvatarOpen(true)}
                className="h-9 px-4 rounded-xl bg-[#EEF1F8] text-[#1B2A4E] text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <Smile className="w-4 h-4" /> Choose avatar
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
                className="h-9 px-4 rounded-xl bg-[#1B2A4E] text-white text-sm font-semibold disabled:opacity-60"
              >
                Change photo
              </button>
              {teacher.photoUrl && (
                <button
                  type="button"
                  onClick={() => removePhoto.mutate()}
                  disabled={busy}
                  className="h-9 px-3 rounded-xl border border-gray-200 dark:border-white/10 text-sm font-semibold text-red-600 flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Trash2 className="w-4 h-4" /> Remove photo
                </button>
              )}
            </div>
            {user?.avatarPreset && teacher.photoUrl && (
              <p className="mt-2 text-xs text-gray-500 dark:text-white/50">
                Your avatar is shown instead of your photo. Choose &ldquo;No avatar&rdquo; to show the photo.
              </p>
            )}
            <AvatarPickerModal open={avatarOpen} onClose={() => setAvatarOpen(false)} />
          </div>

          {/* Everything else — view only */}
          <div className="bg-white teacher-glass-card rounded-2xl border border-gray-100 dark:border-white/5 shadow-sm px-4 py-1">
            <div className="flex items-center gap-2 pt-3 pb-1 text-xs text-gray-500 dark:text-white/40">
              <Lock className="w-3.5 h-3.5" /> Only the principal can change these details
            </div>
            <Field label="Full name" value={teacher.fullName} />
            <Field label="Employee ID" value={teacher.employeeId} />
            <Field label="Phone" value={teacher.phone} />
            <Field label="Email" value={teacher.email} />
            <Field label="Department" value={teacher.department} />
            <Field label="Subjects" value={teacher.subjects.join(', ')} />
            <Field label="Assigned classes" value={teacher.assignedClasses.join(', ')} />
            <Field
              label="Class teacher of"
              value={data?.classTeacherOf.map((c) => `${c.class}–${c.section}`).join(', ')}
            />
            <Field label="Status" value={teacher.employmentStatus} />
          </div>

          {/* Request a change */}
          <form
            onSubmit={(e) => { e.preventDefault(); if (fields.length && details.trim().length >= 3) request.mutate(); }}
            className="bg-white teacher-glass-card rounded-2xl border border-gray-100 dark:border-white/5 shadow-sm p-4 space-y-3"
          >
            <div>
              <p className="text-sm font-bold text-gray-900 dark:text-white">Request a change</p>
              <p className="text-xs text-gray-500 dark:text-white/40">Your request goes to the principal, who updates it if approved.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {CHANGEABLE.map((f) => {
                const on = fields.includes(f.key);
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setFields((cur) => (on ? cur.filter((x) => x !== f.key) : [...cur, f.key]))}
                    className={`px-3 py-1.5 rounded-full border text-xs font-semibold ${
                      on ? 'bg-[#1B2A4E] border-[#1B2A4E] text-white' : 'border-gray-200 dark:border-white/10 text-gray-600 dark:text-white/60'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="What should it be changed to? e.g. New phone number 98xxxxxx10"
              className="w-full resize-none rounded-xl border border-gray-200 dark:border-white/10 bg-[#FBF8F3] dark:bg-white/5 p-3 text-sm text-gray-800 dark:text-white outline-none focus:border-[#254A9A]"
            />
            <button
              type="submit"
              disabled={request.isPending || fields.length === 0 || details.trim().length < 3}
              className="w-full h-10 rounded-xl bg-[#1B2A4E] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {request.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send request to principal
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
