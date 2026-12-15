import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  User2,
  Phone,
  Mail,
  Building2,
  BookOpen,
  GraduationCap,
  Briefcase,
  BadgeCheck,
  Settings,
  LogOut,
  KeyRound,
  CreditCard,
  ScanLine,
  Headphones,
  MessageCircle,
  Moon,
  Fingerprint,
  MessageSquarePlus,
  Pencil,
  Smile,
} from 'lucide-react';
import { useTeacherWorkspace } from '../hooks/useTeacherWorkspace';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { DARK_MODE_ENABLED, useTeacherTheme } from '../context/TeacherThemeContext';
import { ThemeTogglePill } from '../components/ThemeTogglePill';
import { SUPPORT_PHONE } from '@/lib/support';
import { openFeedback } from '@/features/feedback/openFeedback';
import { AvatarPickerModal, MyAvatar } from '@/components/avatars/StaffAvatarCatalog';

const STATUS_LABEL: Record<string, string> = {
  active:      'Active',
  on_leave:    'On Leave',
  applicant:   'Applicant',
  suspended:   'Suspended',
  resigned:    'Resigned',
  retired:     'Retired',
  inactive:    'Inactive',
};

function InfoRow({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType;
  label: string;
  value?: string;
}) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-3 py-3 border-b border-gray-100 dark:border-white/5 last:border-0">
      <div className="w-8 h-8 rounded-xl bg-gray-100 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
        <Icon className="w-4 h-4 text-gray-500 dark:text-white/40" />
      </div>
      <div>
        <p className="text-xs text-gray-400 dark:text-white/30 font-medium">{label}</p>
        <p className="text-sm font-semibold text-gray-800 dark:text-white mt-0.5">{value}</p>
      </div>
    </div>
  );
}

function MenuRow({
  icon: Icon,
  label,
  onClick,
  danger,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-white teacher-glass-card border border-gray-100 dark:border-white/5 shadow-sm transition-colors ${
        danger ? 'hover:bg-red-50 dark:hover:bg-red-500/10' : 'hover:bg-gray-50 dark:hover:bg-white/5'
      }`}
    >
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
        danger ? 'bg-red-50 dark:bg-red-500/10' : 'bg-gray-100 dark:bg-white/10'
      }`}>
        <Icon className={`w-4.5 h-4.5 ${danger ? 'text-red-500 dark:text-red-400' : 'text-gray-500 dark:text-white/40'}`} />
      </div>
      <span className={`flex-1 text-left text-sm font-semibold ${danger ? 'text-red-600 dark:text-red-400' : 'text-gray-800 dark:text-white'}`}>
        {label}
      </span>
    </button>
  );
}

export function TeacherProfilePage() {
  const navigate              = useNavigate();
  const { logout }            = useAuth();
  const { theme, toggleTheme } = useTeacherTheme();
  const { data, isLoading }   = useTeacherWorkspace();
  const teacher                = data?.teacher;
  const [infoOpen, setInfoOpen] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);

  const totalClassesToday = data?.attendanceSummary.totalClassesToday ?? 0;
  const markedToday       = data?.attendanceSummary.classesMarkedToday ?? 0;

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-transparent">
      {/* Header */}
      <div className="bg-white teacher-glass-card border-b border-gray-100 dark:border-white/5 px-4 py-4 flex items-center gap-3">
        <button
          onClick={() => navigate('/teacher')}
          className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-gray-600 dark:text-white/60" />
        </button>
        <h1 className="text-base font-bold text-gray-900 dark:text-white">My Profile</h1>
      </div>

      {isLoading ? (
        <div className="p-4 space-y-4 animate-pulse">
          <div className="bg-white dark:bg-white/5 rounded-2xl h-32" />
          <div className="bg-white dark:bg-white/5 rounded-2xl h-40" />
        </div>
      ) : !teacher ? (
        <div className="p-6 text-center text-gray-400 dark:text-white/30 mt-10">
          <User2 className="w-12 h-12 mx-auto mb-3 text-gray-300 dark:text-white/20" />
          <p className="font-medium">Profile not found</p>
        </div>
      ) : (
        <div className="px-4 py-5 space-y-4">
          {/* Avatar card */}
          <div
            className="rounded-2xl p-6 text-center"
            style={{ background: 'linear-gradient(135deg, #1B2A4E 0%, #254A9A 100%)' }}
          >
            <button
              type="button"
              onClick={() => setAvatarPickerOpen(true)}
              aria-label="Change avatar"
              className="relative mx-auto mb-3 block w-20 h-20 rounded-full cursor-pointer group"
            >
              <MyAvatar size={80} photoUrl={teacher.photoUrl} className="border-2 border-white/40" />
              <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-white text-[#1B2A4E] flex items-center justify-center shadow group-hover:scale-105 transition-transform">
                <Smile className="w-4 h-4" />
              </span>
            </button>
            <h2 className="text-xl font-bold text-white">{teacher.fullName}</h2>
            <p className="text-white/70 text-sm mt-1">Employee ID: {teacher.employeeId}</p>
            <span
              className={`inline-block mt-2 px-3 py-1 rounded-full text-xs font-bold ${
                teacher.employmentStatus === 'active'
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-white/20 text-white/80'
              }`}
            >
              {STATUS_LABEL[teacher.employmentStatus] ?? teacher.employmentStatus}
            </span>
            <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setAvatarPickerOpen(true)}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-white/15 border border-white/30 text-white text-sm font-semibold hover:bg-white/25 cursor-pointer"
              >
                <Smile className="w-4 h-4" /> Choose avatar
              </button>
              <button
                type="button"
                onClick={() => navigate('/teacher/profile/edit')}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-white text-[#1B2A4E] text-sm font-semibold shadow-sm hover:bg-white/90 cursor-pointer"
              >
                <Pencil className="w-4 h-4" /> Edit Profile
              </button>
            </div>
            <AvatarPickerModal open={avatarPickerOpen} onClose={() => setAvatarPickerOpen(false)} />
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Classes Today',   value: String(totalClassesToday) },
              { label: 'Marked Today',    value: String(markedToday) },
              { label: 'Subjects',        value: String(teacher.subjects.length) },
            ].map((s) => (
              <div key={s.label} className="bg-white teacher-glass-card rounded-2xl border border-gray-100 dark:border-white/5 p-3 text-center">
                <p className="text-2xl font-bold text-gray-900 dark:text-white">{s.value}</p>
                <p className="text-xs text-gray-400 dark:text-white/30 mt-0.5">{s.label}</p>
              </div>
            ))}
          </div>

          {/* Personal Info — collapsed by default; tap the row to open it */}
          <div className="bg-white teacher-glass-card rounded-2xl border border-gray-100 dark:border-white/5 shadow-sm overflow-hidden">
            <button
              type="button"
              onClick={() => setInfoOpen((v) => !v)}
              className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-gray-100 dark:bg-white/10 flex items-center justify-center shrink-0">
                <User2 className="w-4.5 h-4.5 text-gray-500 dark:text-white/40" />
              </div>
              <span className="flex-1 text-left text-sm font-semibold text-gray-800 dark:text-white">Personal Info</span>
              {infoOpen ? (
                <ChevronUp className="w-4 h-4 text-gray-400 dark:text-white/30" />
              ) : (
                <ChevronDown className="w-4 h-4 text-gray-400 dark:text-white/30" />
              )}
            </button>

            {infoOpen && (
              <div className="border-t border-gray-100 dark:border-white/5 px-4 pb-4">
                {/* Contact & Info */}
                <div className="pt-1">
                  <InfoRow icon={Phone}     label="Phone"      value={teacher.phone} />
                  <InfoRow icon={Mail}      label="Email"      value={teacher.email} />
                  <InfoRow icon={Building2} label="Department" value={teacher.department} />
                </div>

                {/* Subjects */}
                {teacher.subjects.length > 0 && (
                  <div className="pt-4">
                    <div className="flex items-center gap-2 mb-3">
                      <BookOpen className="w-4 h-4 text-[#1B2A4E] dark:text-violet-300" />
                      <p className="text-sm font-bold text-gray-800 dark:text-white">Subjects</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {teacher.subjects.map((s) => (
                        <span
                          key={s}
                          className="px-3 py-1.5 bg-[#EEF1F8] dark:bg-[#A855F7]/15 text-[#1B2A4E] dark:text-violet-300 rounded-xl text-sm font-medium border border-[#1B2A4E]/20 dark:border-[#1B2A4E]/20"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Assigned Classes */}
                {teacher.assignedClasses.length > 0 && (
                  <div className="pt-4">
                    <div className="flex items-center gap-2 mb-3">
                      <GraduationCap className="w-4 h-4 text-[#1B2A4E]" />
                      <p className="text-sm font-bold text-gray-800">Assigned Classes</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {teacher.assignedClasses.map((c) => (
                        <span
                          key={c}
                          className="px-3 py-1.5 bg-[#EEF1F8] text-[#1B2A4E] rounded-xl text-sm font-medium border border-[#1B2A4E]/20"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Week summary */}
                {data && (
                  <div className="pt-4">
                    <div className="flex items-center gap-2 mb-3">
                      <Briefcase className="w-4 h-4 text-[#1B2A4E] dark:text-violet-300" />
                      <p className="text-sm font-bold text-gray-800 dark:text-white">Weekly Load</p>
                    </div>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((name, i) => {
                        const count = data.weekSchedule[i]?.entries.length ?? 0;
                        return (
                          <div key={name} className="shrink-0 text-center w-10">
                            <p className="text-xs text-gray-400 dark:text-white/30 font-medium">{name}</p>
                            <div
                              className={`mt-1 w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold ${
                                count > 0
                                  ? 'bg-[#EEF1F8] dark:bg-[#A855F7]/15 text-[#1B2A4E] dark:text-violet-300'
                                  : 'bg-gray-100 dark:bg-white/10 text-gray-300 dark:text-white/20'
                              }`}
                            >
                              {count}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Other options moved here from the old sidebar */}
          <div className="space-y-2">
            {/* Dark mode toggle — teacher workspace only, applies across every teacher page */}
            {DARK_MODE_ENABLED && (
            <div className="w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-white teacher-glass-card border border-gray-100 dark:border-white/5 shadow-sm">
              <div className="w-9 h-9 rounded-xl bg-gray-100 dark:bg-white/10 flex items-center justify-center shrink-0">
                <Moon className="w-4.5 h-4.5 text-gray-500 dark:text-white/40" />
              </div>
              <span className="flex-1 text-left text-sm font-semibold text-gray-800 dark:text-white">Dark Mode</span>
              <ThemeTogglePill theme={theme} onToggle={toggleTheme} />
            </div>
            )}

            <MenuRow icon={CreditCard} label="My ID Card"     onClick={() => navigate('/teacher/id-card')} />
            <MenuRow icon={ScanLine} label="My Attendance"    onClick={() => navigate('/teacher/my-attendance')} />
            <MenuRow icon={KeyRound} label="Change Password"  onClick={() => navigate('/teacher/change-password')} />
            <MenuRow icon={Fingerprint} label="Fingerprint Sign-In" onClick={() => navigate('/teacher/passkeys')} />

            <MenuRow icon={MessageSquarePlus} label="Feedback" onClick={() => openFeedback()} />

            {/* Contact support — tapping the row calls the school office;
                the WhatsApp icon opens a chat with the same number directly. */}
            <div className="w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-white teacher-glass-card border border-gray-100 dark:border-white/5 shadow-sm">
              <button
                type="button"
                onClick={() => { window.location.href = `tel:${SUPPORT_PHONE}`; }}
                className="flex-1 min-w-0 flex items-center gap-3 text-left"
              >
                <div className="w-9 h-9 rounded-xl bg-gray-100 dark:bg-white/10 flex items-center justify-center shrink-0">
                  <Headphones className="w-4.5 h-4.5 text-gray-500 dark:text-white/40" />
                </div>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-gray-800 dark:text-white">Contact Support</span>
                  <span className="block text-xs text-gray-400 dark:text-white/30">{SUPPORT_PHONE}</span>
                </span>
              </button>
              <a
                href={`https://wa.me/91${SUPPORT_PHONE}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Chat on WhatsApp"
                className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center shrink-0 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-colors"
              >
                <MessageCircle className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400" />
              </a>
            </div>

            <MenuRow icon={Settings} label="Settings"         onClick={() => navigate('/settings')} />
            <MenuRow icon={LogOut}   label="Log Out"          onClick={() => void logout()} danger />
          </div>

          {/* Employee badge */}
          <div className="flex items-center justify-center gap-2 py-2">
            <BadgeCheck className="w-4 h-4 text-gray-300 dark:text-white/20" />
            <p className="text-xs text-gray-400 dark:text-white/30">FNIC · Teacher Portal</p>
          </div>
        </div>
      )}
    </div>
  );
}
