import { createContext, useContext, useEffect, useMemo, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { Check, ChevronsRight, Clock, Loader2, MessageCircle, Mic, Moon, X } from 'lucide-react';
import { toast } from 'sonner';
import type { StaffPresenceEntry } from '@schoolos/types';
import { useUpcomingEvents } from '@/features/events/hooks/useEvents';
import { useBulkCall, useBulkWhatsApp } from '@/features/communication/hooks/useCommunication';
import { StaffAvatar } from '@/components/avatars/StaffAvatarCatalog';
import { localDateString } from '@/lib/date';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useAmbientWinter } from '@/features/winter-ambient/useAmbientWinter';
import { useTeacherTheme } from '@/features/teacher-workspace/context/TeacherThemeContext';
import { WinterBanner } from '@/features/winter-ambient/WinterBanner';

// Building blocks for the laptop/desktop "bento" dashboards (principal,
// reception, accountant). Phones keep their existing screens: every page
// renders these inside `hidden lg:flex`.

export const BENTO = {
  lavender: 'bg-gradient-to-br from-[#F1EAFF] to-[#D9C9FF] shadow-[0_14px_34px_-20px_rgba(108,72,214,0.55)]',
  sky: 'bg-gradient-to-br from-[#E4F5FF] to-[#BCE2FB] shadow-[0_14px_34px_-20px_rgba(34,128,196,0.55)]',
  mint: 'bg-gradient-to-br from-[#E3F9EB] to-[#B5EACB] shadow-[0_14px_34px_-20px_rgba(36,140,80,0.55)]',
  rose: 'bg-gradient-to-br from-[#FFE7E6] to-[#FBC3C0] shadow-[0_14px_34px_-20px_rgba(214,72,72,0.5)]',
  butter: 'bg-gradient-to-br from-[#FFF4CC] to-[#FCDA7E] shadow-[0_14px_34px_-20px_rgba(196,140,20,0.55)]',
} as const;

/** Flat card colours of the standard (non-winter) laptop look. */
const CALM_BENTO: Record<keyof typeof BENTO, string> = {
  lavender: 'bg-[#E3D2FC]', sky: 'bg-[#D9EEF8]', mint: 'bg-[#DFF3E5]', rose: 'bg-[#FEE2DF]', butter: 'bg-[#FFE8A8]',
};

export type BentoScene = 'winter' | 'calm';
/**
 * Set by BentoShell: 'winter' draws every BentoCard as frosted glass (principal winter scene),
 * 'calm' is the standard laptop look. Null (cards used on a phone) keeps the soft gradients.
 */
export const BentoSceneContext = createContext<BentoScene | null>(null);
export const useCalmBento = () => useContext(BentoSceneContext) === 'calm';

export function BentoCard({
  tone,
  className = '',
  children,
}: {
  tone: keyof typeof BENTO;
  className?: string;
  children: ReactNode;
}) {
  const scene = useContext(BentoSceneContext);
  const surface = scene === 'calm' ? `${CALM_BENTO[tone]} rounded-[20px] px-6 py-5`
    : `${scene === 'winter' ? 'pw-glass' : BENTO[tone]} rounded-[26px] p-6`;
  return <section className={`${surface} flex flex-col min-w-0 ${className}`}>{children}</section>;
}

/** Card headings in the standard (non-winter) look. */
const HEADING = "text-[20px] leading-[26px] font-['Baloo_2','DM_Sans',sans-serif]";

export function BentoTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const calm = useCalmBento();
  return (
    <div className="flex items-center justify-between gap-3 mb-4 min-h-9">
      <h2 className={`${calm ? HEADING : 'text-[18px] tracking-tight'} font-bold text-[#1B2A4E] m-0`}>{children}</h2>
      {right}
    </div>
  );
}

export function longDate(d = new Date()): string {
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/** True when AppLayout's seasonal banner (which already says hello + the date) is on screen. */
export function useGreetingBannerShown(): boolean {
  const { user } = useAuth();
  const ambient = useAmbientWinter(user?.role);
  const { theme } = useTeacherTheme();
  return ambient.active && theme !== 'dark';
}

/** "Good morning, Meera" + date — skipped when the seasonal banner above already shows it. */
export function BentoGreeting({ greetingText, firstName }: { greetingText: string; firstName: string }) {
  if (useGreetingBannerShown()) return null;
  return (
    <div className="min-w-0">
      <h1 className="text-[34px] leading-tight font-extrabold text-[#1B2A4E] tracking-tight m-0 truncate">
        {greetingText}{firstName ? `, ${firstName}` : ''}
      </h1>
      <p className="text-[16px] text-[#3B4660] mt-1">{longDate()}</p>
    </div>
  );
}

/**
 * Page shell: icon rail on the left, scrolling content on the right. Desktop only.
 * The seasonal banner is drawn here (AppLayout's copy is hidden on lg via
 * `[data-bento-shell]`) so the rail starts at the very top, beside it.
 */
export function BentoShell({ rail, children, hideBanner = false, scene = null, decor }: {
  rail: ReactNode;
  children: ReactNode;
  hideBanner?: boolean;
  /** 'winter': frosted cards on an icy page (the page adds its own art, see `decor`). 'calm': flat cards. */
  scene?: BentoScene | null;
  /** Page-level extras drawn with the shell (e.g. snowfall), desktop only like the shell. */
  decor?: ReactNode;
}) {
  const { user } = useAuth();
  const bannerShown = useGreetingBannerShown() && !hideBanner;
  return (
    <BentoSceneContext.Provider value={scene}>
      <div
        data-bento-shell
        data-principal-winter={scene === 'winter' ? '' : undefined}
        className={`hidden lg:flex flex-1 min-h-0 w-full font-['DM_Sans','Plus_Jakarta_Sans',sans-serif] ${scene === 'winter' ? 'pw-winter' : scene === 'calm' ? 'bg-[#FAF9FE]' : 'bg-white'}`}
      >
        {decor}
        {rail}
        <div className={`flex-1 min-w-0 ${scene === 'calm' ? 'px-6 pb-6 flex flex-col gap-4' : 'pr-6 xl:pr-8 pl-2 py-6 space-y-6 max-w-[1500px] mx-auto'}`}>
          {bannerShown && <WinterBanner firstName={user?.firstName ?? ''} inline />}
          {children}
        </div>
      </div>
    </BentoSceneContext.Provider>
  );
}

// ── Options capsule ──────────────────────────────────────────────────────────

export interface RailItem {
  /** Stable id (also the label). */
  label: string;
  path?: string;
  /** SVG path data, 24×24 stroke icon. */
  d: string;
  badge?: number;
  onClick?: () => void;
}

const RAIL_ITEM_H = 64;       // one icon + label
const RAIL_CHROME_H = 76;     // pop-out button + capsule padding
const TOPBAR_H = 76;

/** How many options fit in one column of the capsule without scrolling. */
function useRailCapacity(): number {
  const calc = () => Math.max(4, Math.floor((window.innerHeight - TOPBAR_H - 32 - RAIL_CHROME_H) / RAIL_ITEM_H));
  const [cap, setCap] = useState(() => (typeof window === 'undefined' ? 9 : calc()));
  useEffect(() => {
    const onResize = () => setCap(calc());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return cap;
}

/**
 * Soft floating capsule of shortcuts. One column shows as many options as fit
 * the screen height (never scrolls); the pop-out button on top opens the rest
 * as extra columns to the right, over the page. Pass `dragBind` (from
 * useDragReorder) to let people rearrange the options.
 */
export function DesktopLeftIconRail({
  items,
  onNavigate,
  dragBind,
  dragging,
  onResetOrder,
}: {
  items: RailItem[];
  onNavigate: (path: string) => void;
  /** Kept for callers; the capsule now sizes itself to the screen. */
  maxVisible?: number;
  dragBind?: (id: string) => HTMLAttributes<HTMLElement>;
  dragging?: string | null;
  onResetOrder?: () => void;
}) {
  const capacity = useRailCapacity();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const columns: RailItem[][] = [];
  for (let i = 0; i < items.length; i += capacity) columns.push(items.slice(i, i + capacity));
  const extra = columns.slice(1);
  const hiddenCount = items.length - (columns[0]?.length ?? 0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown); };
  }, [open]);

  const go = (it: RailItem) => {
    setOpen(false);
    if (it.onClick) it.onClick(); else if (it.path) onNavigate(it.path);
  };

  const renderItem = (it: RailItem) => (
    <button
      key={it.label}
      type="button"
      {...(dragBind ? dragBind(it.label) : {})}
      onClick={() => go(it)}
      title={dragBind ? `${it.label} — drag to rearrange` : it.label}
      style={{ height: RAIL_ITEM_H }}
      className={`group relative w-[76px] shrink-0 flex flex-col items-center justify-center gap-1 text-[#1B2A4E] cursor-pointer [-webkit-touch-callout:none] ${
        dragging === it.label ? 'opacity-70 cursor-grabbing' : ''
      }`}
    >
      <span className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
        dragging === it.label ? 'bg-[#E7DEFB] ring-2 ring-[#7C5CD6]/40' : 'group-hover:bg-[#EEE8FB]'
      }`}>
        <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d={it.d} />
        </svg>
        {typeof it.badge === 'number' && it.badge > 0 && (
          <span className="absolute -top-0.5 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#E8590C] text-white text-[9.5px] font-bold flex items-center justify-center ring-2 ring-white">
            {it.badge > 99 ? '99+' : it.badge}
          </span>
        )}
      </span>
      <span className="text-[10.5px] font-medium leading-tight text-center px-0.5 line-clamp-1">{it.label}</span>
    </button>
  );

  return (
    // In-flow placeholder keeps the page from shifting; the capsule floats over it when opened.
    <div className="relative w-[104px] shrink-0">
      <div ref={rootRef} className="sticky top-4 z-30 ml-4 mt-6 w-max">
        <nav
          aria-label="Shortcuts"
          className="flex flex-col items-center rounded-[40px] bg-white/90 backdrop-blur-md border border-[#ECE6F7] shadow-[0_10px_30px_-12px_rgba(27,42,78,0.25)] py-2.5 select-none"
        >
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-label={open ? 'Hide more options' : `Show ${hiddenCount} more options`}
              title={open ? 'Hide' : 'More options'}
              className={`relative mb-1.5 self-start ml-4 w-11 h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                open ? 'bg-[#1B2A4E] text-white' : 'bg-[#F1ECFB] text-[#1B2A4E] hover:bg-[#E7DEFB]'
              }`}
            >
              <ChevronsRight className={`w-5 h-5 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
              {!open && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#7C5CD6] text-white text-[9.5px] font-bold flex items-center justify-center ring-2 ring-white">
                  +{hiddenCount}
                </span>
              )}
            </button>
          )}
          <div className="flex items-start">
            <div className="flex flex-col">{columns[0]?.map(renderItem)}</div>
            {extra.length > 0 && (
              <div
                aria-hidden={!open}
                className="flex items-start overflow-hidden transition-[max-width,opacity] duration-300 ease-out"
                style={{ maxWidth: open ? extra.length * 84 : 0, opacity: open ? 1 : 0 }}
              >
                {extra.map((col, i) => (
                  <div key={i} className="flex flex-col border-l border-[#ECE6F7] ml-1 pl-1">
                    {col.map(renderItem)}
                  </div>
                ))}
              </div>
            )}
          </div>
          {open && onResetOrder && (
            <button type="button" onClick={onResetOrder} className="mt-1 text-[10.5px] font-semibold text-[#E8590C] hover:underline cursor-pointer">
              Reset order
            </button>
          )}
        </nav>
      </div>
    </div>
  );
}

// ── Staff faces ──────────────────────────────────────────────────────────────

const STATE_STYLE: Record<StaffPresenceEntry['state'], { ring: string; badge: string; label: string }> = {
  arrived:  { ring: 'ring-[#2F9E44]', badge: 'bg-[#2F9E44]', label: 'In school' },
  absent:   { ring: 'ring-[#E03131]', badge: 'bg-[#E03131]', label: 'Not in' },
  expected: { ring: 'ring-[#F08C00]', badge: 'bg-[#F08C00]', label: 'Not due yet' },
  on_leave: { ring: 'ring-[#868E96]', badge: 'bg-[#868E96]', label: 'On leave' },
};

function StateIcon({ state }: { state: StaffPresenceEntry['state'] }) {
  const cls = 'w-3 h-3 text-white';
  if (state === 'arrived') return <Check className={cls} strokeWidth={3} />;
  if (state === 'absent') return <X className={cls} strokeWidth={3} />;
  if (state === 'on_leave') return <Moon className={cls} strokeWidth={2.6} />;
  return <Clock className={cls} strokeWidth={2.6} />;
}

/** Avatar with a status ring and corner badge (green in / red not in / amber not due / grey on leave). */
export function PresenceFace({
  person,
  size = 64,
  onClick,
  bg = '#E7DEFB',
}: {
  person: StaffPresenceEntry;
  size?: number;
  onClick?: () => void;
  bg?: string;
}) {
  const calm = useCalmBento();
  const s = STATE_STYLE[person.state];
  // The standard look rings only the people who are not here, so they stand out.
  const ring = !calm || person.state === 'absent' || person.state === 'on_leave' ? s.ring : 'ring-white';
  const first = person.fullName.split(' ')[0];
  const detail = person.checkInTime ? `${s.label} · since ${person.checkInTime}` : `${s.label} · due ${person.shiftStart}`;
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${person.fullName} — ${detail}`}
      className="group flex flex-col items-center gap-1.5 min-w-0 cursor-pointer"
    >
      <span className={`relative rounded-full ring-[3px] ${ring} ${calm ? 'ring-offset-0' : 'ring-offset-2'} transition-transform group-hover:-translate-y-0.5`} style={{ ['--tw-ring-offset-color' as string]: bg }}>
        <StaffAvatar
          preset={person.avatarPreset}
          photoUrl={person.photoUrl}
          name={person.fullName}
          seed={person.employeeId}
          size={size}
          muted={person.state === 'on_leave'}
        />
        <span className={`absolute -bottom-0.5 -right-0.5 w-[22px] h-[22px] rounded-full ${s.badge} flex items-center justify-center border-2`} style={{ borderColor: bg }}>
          <StateIcon state={person.state} />
        </span>
      </span>
      <span className="text-[13px] font-semibold text-[#1B2A4E] truncate max-w-[84px]">{first}</span>
    </button>
  );
}

export function PresenceLegendPill({ counts }: { counts: Partial<Record<StaffPresenceEntry['state'], number>> }) {
  const items: { state: StaffPresenceEntry['state']; text: string }[] = [
    { state: 'arrived', text: `${counts.arrived ?? 0} present` },
    { state: 'absent', text: `${counts.absent ?? 0} absent` },
    ...(counts.on_leave ? [{ state: 'on_leave' as const, text: `${counts.on_leave} on leave` }] : []),
    ...(counts.expected ? [{ state: 'expected' as const, text: `${counts.expected} not due yet` }] : []),
  ];
  return (
    <div className="flex items-center gap-4 bg-white rounded-full pl-3 pr-5 py-2.5 shadow-[0_1px_2px_rgba(27,42,78,0.06)]">
      {items.map((it) => (
        <span key={it.state} className="inline-flex items-center gap-2 text-[15px] font-semibold text-[#1B2A4E] whitespace-nowrap">
          <span className={`w-[22px] h-[22px] rounded-full ${STATE_STYLE[it.state].badge} flex items-center justify-center`}>
            <StateIcon state={it.state} />
          </span>
          {it.text}
        </span>
      ))}
    </div>
  );
}

// ── Calendar ─────────────────────────────────────────────────────────────────

const EVENT_COLORS = ['#7048E8', '#F08C00', '#E03131', '#2F9E44'];

/** Month calendar with dots on days that have school events, plus a small legend. */
export function DesktopCalendarCard({ onOpenCalendar, onOpenEvent, decoration }: {
  onOpenCalendar: () => void;
  onOpenEvent?: (id: string) => void;
  /** Background art drawn behind the calendar (winter scene). */
  decoration?: ReactNode;
}) {
  const calm = useCalmBento();
  const { data: upcoming = [] } = useUpcomingEvents({ limit: 20 });
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const todayDate = now.getDate();

  const monthLabel = now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const firstDayMon = (new Date(year, month, 1).getDay() + 6) % 7; // Mon=0..Sun=6
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const thisMonth = useMemo(
    () =>
      upcoming
        .filter((ev) => {
          const d = new Date(ev.startDate);
          return d.getFullYear() === year && d.getMonth() === month;
        })
        .map((ev, i) => ({ ...ev, day: new Date(ev.startDate).getDate(), color: EVENT_COLORS[i % EVENT_COLORS.length] })),
    [upcoming, year, month],
  );
  const eventByDay = useMemo(() => {
    const map = new Map<number, (typeof thisMonth)[number]>();
    thisMonth.forEach((ev) => { if (!map.has(ev.day)) map.set(ev.day, ev); });
    return map;
  }, [thisMonth]);

  const cells: Array<number | null> = [
    ...Array.from({ length: firstDayMon }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <BentoCard tone="sky" className="h-full">
      {decoration}
      <button type="button" onClick={onOpenCalendar} className={`self-start font-bold text-[#1B2A4E] hover:underline cursor-pointer ${calm ? `${HEADING} mb-3` : 'text-[18px] mb-4'}`}>
        {monthLabel}
      </button>
      <div className="grid grid-cols-7 text-center text-[12.5px] font-medium text-[#55607A] mb-1">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {cells.map((day, i) => {
          if (!day) return <span key={`e-${i}`} />;
          const isToday = day === todayDate;
          const ev = eventByDay.get(day);
          const isSunday = i % 7 === 6;
          return (
            <button
              key={day}
              type="button"
              onClick={() => (ev && onOpenEvent ? onOpenEvent(ev._id) : onOpenCalendar())}
              title={ev?.title}
              className="h-10 flex flex-col items-center justify-center cursor-pointer"
            >
              <span className={`w-8 h-8 rounded-full flex items-center justify-center text-[14px] ${
                isToday ? 'bg-[#1B2A4E] text-white font-bold'
                  : ev ? 'font-bold text-[#1B2A4E] hover:bg-white/60'
                  : isSunday ? 'text-[#E03131] hover:bg-white/60' : 'text-[#1B2A4E] hover:bg-white/60'
              }`}>
                {day}
              </span>
              <span className="h-1.5 mt-0.5">
                {ev && !isToday && <span className="block w-1.5 h-1.5 rounded-full" style={{ backgroundColor: ev.color }} />}
              </span>
            </button>
          );
        })}
      </div>
      <div className={`mt-auto flex text-[#1B2A4E] ${calm ? 'pt-3 flex-col items-start gap-1 text-[14px] border-t border-[#BCDFEE]' : 'pt-4 flex-wrap gap-x-4 gap-y-1.5 text-[13px]'}`}>
        {thisMonth.slice(0, 4).map((ev) => (
          <button key={ev._id} type="button" onClick={() => (onOpenEvent ? onOpenEvent(ev._id) : onOpenCalendar())}
            className="inline-flex items-center gap-1.5 max-w-[220px] cursor-pointer hover:underline">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: ev.color }} />
            <span className="truncate">{ev.day} {ev.title}</span>
          </button>
        ))}
        {thisMonth.length === 0 && <span className="text-[#55607A]">No events left this month</span>}
      </div>
    </BentoCard>
  );
}

// ── To do ────────────────────────────────────────────────────────────────────

export interface BentoTodoItem {
  id: string;
  label: string;
  /** Short right-hand note, e.g. "Now" or a count. Never a made-up time. */
  note?: string;
  onClick?: () => void;
}

/** Today's to-dos, built from live queues. Ticks are personal and last for the day (stored on this device). */
export function DesktopTodoCard({
  title = 'To do today',
  items,
  storageKey,
  loading,
}: {
  title?: string;
  items: BentoTodoItem[];
  storageKey: string;
  loading?: boolean;
}) {
  const key = `${storageKey}:${localDateString()}`;
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try { setTicked(JSON.parse(localStorage.getItem(key) ?? '{}')); } catch { setTicked({}); }
  }, [key]);
  const toggle = (id: string) =>
    setTicked((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode */ }
      return next;
    });
  const left = items.filter((it) => !ticked[it.id]).length;

  return (
    <BentoCard tone="rose" className="h-full">
      <BentoTitle right={<span className="text-[14px] font-medium text-[#55607A]">{loading ? '…' : `${left} left`}</span>}>{title}</BentoTitle>
      <ul className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 max-h-[300px]">
        {items.map((it) => {
          const done = !!ticked[it.id];
          return (
            <li key={it.id} className="flex items-center gap-3 py-3 border-b border-[#1B2A4E]/10 last:border-b-0">
              <button
                type="button"
                onClick={() => toggle(it.id)}
                aria-label={done ? `Mark "${it.label}" not done` : `Mark "${it.label}" done`}
                aria-pressed={done}
                className={`w-[22px] h-[22px] rounded-md flex items-center justify-center shrink-0 border-2 cursor-pointer transition-colors ${
                  done ? 'bg-[#2B8A3E] border-[#2B8A3E] text-white' : 'bg-white border-[#ADB5BD] hover:border-[#1B2A4E]'
                }`}
              >
                {done && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
              </button>
              <button
                type="button"
                onClick={it.onClick}
                className={`flex-1 min-w-0 text-left text-[15px] truncate cursor-pointer hover:underline ${done ? 'line-through text-[#868E96]' : 'text-[#1B2A4E]'}`}
              >
                {it.label}
              </button>
              {it.note && <span className="text-[13px] text-[#55607A] shrink-0">{it.note}</span>}
            </li>
          );
        })}
        {!loading && items.length === 0 && (
          <li className="py-8 text-center text-[14px] text-[#55607A]">Nothing waiting for you today.</li>
        )}
      </ul>
    </BentoCard>
  );
}

// ── Message parents ──────────────────────────────────────────────────────────

export type Audience = 'all_parents' | 'absent_today' | 'fee_defaulters';
export const AUDIENCE_LABEL: Record<Audience, string> = {
  all_parents: 'All parents',
  absent_today: 'Parents of absent students',
  fee_defaulters: 'Parents with fees due',
};

/** Writing and sending a notice to parents. The first send() only asks; the second one sends. */
export function useMessageParents() {
  const [channel, setChannel] = useState<'whatsapp' | 'voice'>('whatsapp');
  const [audience, setAudience] = useState<Audience>('all_parents');
  const [message, setMessage] = useState('');
  const [confirming, setConfirming] = useState(false);

  const bulkWhatsApp = useBulkWhatsApp();
  const bulkCall = useBulkCall();
  const busy = bulkWhatsApp.isPending || bulkCall.isPending;
  const text = message.trim();

  useEffect(() => setConfirming(false), [channel, audience, message]);

  const send = async () => {
    if (!text) { toast.error('Write the message first'); return; }
    if (!confirming) { setConfirming(true); return; }
    try {
      if (channel === 'whatsapp') {
        const res = await bulkWhatsApp.mutateAsync({ audience, message: text });
        toast.success(`WhatsApp is going out to ${res.totalRecipients} parent${res.totalRecipients === 1 ? '' : 's'}`);
      } else {
        // No recorded clip: the call reads out exactly what was typed.
        const res = await bulkCall.mutateAsync({ audience, script: text });
        toast.success(`Voice calls are going out to ${res.totalRecipients} parent${res.totalRecipients === 1 ? '' : 's'}`);
      }
      setMessage('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send the message');
    } finally {
      setConfirming(false);
    }
  };

  return { channel, setChannel, audience, setAudience, message, setMessage, confirming, busy, text, send };
}

/** WhatsApp or voice-call notice to a group of parents. Always asks for confirmation before sending. */
export function DesktopMessageParentsCard() {
  const calm = useCalmBento();
  const { channel, setChannel, audience, setAudience, message, setMessage, confirming, busy, text, send } = useMessageParents();

  const tab = (value: 'whatsapp' | 'voice', icon: ReactNode, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={channel === value}
      onClick={() => setChannel(value)}
      className={`h-11 rounded-xl text-[15px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
        channel === value ? 'bg-white text-[#1B2A4E] shadow-[0_1px_2px_rgba(27,42,78,0.08)]' : 'text-[#1B2A4E]/80 hover:text-[#1B2A4E]'
      }`}
    >
      {icon} {label}
    </button>
  );

  return (
    <BentoCard tone="butter" className="h-full">
      <BentoTitle>Message parents</BentoTitle>
      <div role="tablist" className={`grid grid-cols-2 rounded-2xl p-1 gap-1 ${calm ? 'bg-[#F0CB61] mb-3' : 'bg-[#F5D77E]/60 mb-4'}`}>
        {tab('whatsapp', <MessageCircle className="w-4 h-4" />, 'WhatsApp')}
        {tab('voice', <Mic className="w-4 h-4" />, 'Voice message')}
      </div>
      <textarea
        rows={4}
        value={message}
        maxLength={1000}
        onChange={(e) => setMessage(e.target.value)}
        aria-label="Message to parents"
        placeholder={channel === 'whatsapp' ? 'e.g. School will open at 9:30 am tomorrow because of fog.' : 'Type what the call should say…'}
        className="w-full flex-1 min-h-[110px] rounded-2xl bg-white px-4 py-3 text-[15px] text-[#1B2A4E] placeholder:text-[#ADB5BD] border border-transparent focus:border-[#1B2A4E]/20 focus:outline-none resize-none"
      />
      <div className={`flex items-center gap-3 ${calm ? 'mt-3' : 'mt-4'}`}>
        <select
          value={audience}
          onChange={(e) => setAudience(e.target.value as Audience)}
          aria-label="Who gets it"
          className="flex-1 min-w-0 h-12 px-4 rounded-2xl bg-white text-[15px] font-medium text-[#1B2A4E] border-0 focus:outline-none cursor-pointer"
        >
          {(Object.keys(AUDIENCE_LABEL) as Audience[]).map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
        </select>
        <button
          type="button"
          disabled={busy || !text}
          onClick={() => void send()}
          className={`h-12 px-5 ${calm ? 'rounded-[13px]' : 'rounded-full'} text-white text-[15px] font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer shrink-0 transition-colors ${
            confirming ? 'bg-[#E8590C] hover:bg-[#D9480F]' : calm ? 'bg-[#13713F] hover:bg-[#0E5C32]' : 'bg-[#1E6B3A] hover:bg-[#185A30]'
          }`}
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          {confirming ? 'Tap again to send' : channel === 'whatsapp' ? 'Send on WhatsApp' : 'Start calls'}
        </button>
      </div>
      {confirming && (
        <p className="mt-2 text-[12.5px] text-[#8A5A00]">
          This goes to <b>{AUDIENCE_LABEL[audience].toLowerCase()}</b> {channel === 'whatsapp' ? 'on WhatsApp' : 'as a phone call'}. Tap again to confirm.
        </p>
      )}
    </BentoCard>
  );
}
