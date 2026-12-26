import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, MessageCircle, Search, X } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { ACCOUNTANT_SECTIONS, ADMIN_SECTIONS, PRINCIPAL_SECTIONS } from '@/components/topbar/AppLauncherModal';
import { SiriMiniOrb } from '@/features/companion/CompanionBuddy';
import { useChatUnread } from '@/features/internal-messages/components/StaffChatPanel';
import { useStudentList } from '@/features/students/hooks/useStudents';
import { useTeacherList } from '@/features/teachers/hooks/useTeachers';
import { useSchoolClasses } from '@/features/school-classes/hooks/useSchoolClasses';
import './phoneHome.css';

/** "More", the grid button and Search all open this: assistant, staff chat and every screen of the role. */
export function PhoneMenuSheet() {
  const [mode, setMode] = useState<'menu' | 'search' | null>(null);
  const { pathname, search } = useLocation();
  useEffect(() => {
    const onOpen = (e: Event) => setMode((e as CustomEvent<'menu' | 'search'>).detail ?? 'menu');
    window.addEventListener('schoolos:phone-menu', onOpen);
    return () => window.removeEventListener('schoolos:phone-menu', onOpen);
  }, []);
  useEffect(() => setMode(null), [pathname, search]);
  return mode ? <Sheet focusSearch={mode === 'search'} onClose={() => setMode(null)} /> : null;
}

function Sheet({ focusSearch, onClose }: { focusSearch: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const accountant = user?.role === 'accountant';
  const sections = accountant ? ACCOUNTANT_SECTIONS : user?.role === 'admin' ? ADMIN_SECTIONS : PRINCIPAL_SECTIONS;
  const unread = useChatUnread(true).data ?? 0;
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => { if (focusSearch) inputRef.current?.focus(); }, [focusSearch]);
  useEffect(() => {
    const id = setTimeout(() => setQuery(text.trim()), 200);
    return () => clearTimeout(id);
  }, [text]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const go = (path: string) => { onClose(); navigate(path); };
  const q = query.toLowerCase();

  return (
    <div className="ph fixed inset-0 z-[70] flex items-end bg-[#0f1f45]/40" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="All sections" onClick={(e) => e.stopPropagation()}
        className="ph-sheet ph-bg w-full h-[86dvh] rounded-t-[24px] flex flex-col overflow-hidden">
        <div className="shrink-0 p-4 pb-3 flex items-center gap-2.5">
          <label className="ph-round flex-1 min-w-0 h-11 px-4 flex items-center gap-2.5 !bg-white">
            <Search className="w-4 h-4 shrink-0" />
            <input ref={inputRef} type="text" enterKeyHint="search" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search"
              placeholder={accountant ? 'Search students and screens' : 'Search students, teachers, screens'}
              className="w-full min-w-0 bg-transparent outline-none text-[16px] placeholder:text-[#5b6a8c]" />
          </label>
          <button type="button" onClick={onClose} aria-label="Close" className="ph-round w-11 h-11 shrink-0 flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 space-y-4" style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}>
          {q ? <Results q={q} raw={query} accountant={accountant} go={go}
            pages={sections.flatMap((g) => g.items.filter((it) => `${it.label} ${g.title}`.toLowerCase().includes(q))).slice(0, 8)} /> : (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <button type="button" data-siri-orb="true" className="ph-tile h-[58px] px-3 flex items-center gap-2.5 text-left text-[14px] font-semibold"
                  onClick={() => { onClose(); window.dispatchEvent(new CustomEvent('schoolos:toggle-assistant')); }}>
                  <SiriMiniOrb className="!w-8 !h-8 shrink-0" /> AI assistant
                </button>
                <button type="button" className="ph-tile h-[58px] px-3 flex items-center gap-2.5 text-left text-[14px] font-semibold" onClick={() => go('/chat')}>
                  <span className="ph-navy w-8 h-8 rounded-full flex items-center justify-center shrink-0"><MessageCircle className="w-4 h-4" /></span>
                  <span className="flex-1">Staff chat</span>
                  {unread > 0 && <span className="min-w-5 h-5 px-1 rounded-full bg-[#E53935] text-white text-[11px] font-bold flex items-center justify-center">{unread > 99 ? '99+' : unread}</span>}
                </button>
              </div>
              {sections.map((g) => (
                <Group key={g.id} title={g.title}>
                  {g.items.map((it) => <Row key={it.id} label={it.label} onClick={() => go(it.path)} />)}
                </Group>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Results({ q, raw, accountant, pages, go }: {
  q: string; raw: string; accountant: boolean; pages: { id: string; label: string; path: string }[]; go: (path: string) => void;
}) {
  const people = raw.length >= 2 ? raw : undefined;
  const { data: students } = useStudentList(people);
  const { data: teachers } = useTeacherList(people);
  const { data: classes } = useSchoolClasses();
  const s = people ? (students ?? []).slice(0, 6) : [];
  const t = people ? (teachers ?? []).slice(0, 5) : [];
  const c = accountant || !people ? [] : (classes ?? [])
    .flatMap((k) => k.sections.map((section) => ({ name: k.name, section })))
    .filter((k) => `${k.name} ${k.section}`.toLowerCase().includes(q)).slice(0, 5);

  if (!pages.length && !s.length && !t.length && !c.length) return <p className="py-10 text-center text-[14px]">No matches for “{raw}”</p>;
  return (
    <>
      {s.length > 0 && <Group title={accountant ? 'Students: open to collect fee' : 'Students'}>
        {s.map((x) => <Row key={x._id} label={x.fullName} note={`Class ${x.class}-${x.section}`} onClick={() => go(accountant ? `/accountant/collect-fee?studentId=${x._id}` : `/students/${x._id}`)} />)}
      </Group>}
      {t.length > 0 && <Group title="Teachers">
        {t.map((x) => <Row key={x._id} label={x.fullName} note={x.department} onClick={() => go(accountant ? `/accountant/teachers/${x._id}` : `/teachers/${x._id}`)} />)}
      </Group>}
      {c.length > 0 && <Group title="Classes">
        {c.map((x) => <Row key={`${x.name}-${x.section}`} label={`Class ${x.name}-${x.section}`} onClick={() => go(`/attendance/class/${encodeURIComponent(x.name)}/${encodeURIComponent(x.section)}`)} />)}
      </Group>}
      {pages.length > 0 && <Group title="Screens">
        {pages.map((x) => <Row key={x.id} label={x.label} onClick={() => go(x.path)} />)}
      </Group>}
    </>
  );
}

const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section>
    <h2 className="px-1 pb-1.5 text-[13px] font-bold">{title}</h2>
    <div className="ph-card overflow-hidden divide-y divide-[#c3d8f3]">{children}</div>
  </section>
);
const Row = ({ label, note, onClick }: { label: string; note?: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="w-full min-h-11 px-3.5 flex items-center gap-2 text-left active:bg-white/60">
    <span className="flex-1 min-w-0 truncate text-[14px] font-medium">{label}</span>
    {note && <span className="text-[12px] text-[#4a5a7d] shrink-0">{note}</span>}
    <ChevronRight className="w-4 h-4 text-[#6b7fa6] shrink-0" />
  </button>
);
