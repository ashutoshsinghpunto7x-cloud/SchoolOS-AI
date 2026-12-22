import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown, Bell, BusFront, CalendarDays, ChevronDown, ChevronRight, Copy, CreditCard, Database, FileText, Grip,
  Image as ImageIcon, IndianRupee, Info, Laptop, Layers, List, Loader2, Printer, ScrollText, Search, Store, Tag, Undo2,
  Users, X, type LucideIcon,
} from 'lucide-react';
import type { AccountantHomeData, AccountantHomeClass, PaymentMode, Student } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { ProfileMenu } from '@/components/topbar/Topbar';
import { AppLauncherModal } from '@/components/topbar/AppLauncherModal';
import { AvatarPickerModal } from '@/components/avatars/StaffAvatarCatalog';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import { useUpcomingEvents } from '@/features/events/hooks/useEvents';
import { useStudentsPaginated } from '@/features/students/hooks/useStudents';
import { useAccountantHome, usePrintReceipts, useSendFeeReminders } from '../hooks/useAccountantHome';
import { feeLabel, MODES, useFeeBill, type InvoiceStudent } from '../components/home/InvoiceCard';
import { PayVendorPanel } from '../components/home/PayVendorPanel';
import { inr, plural, whenPaid } from '../components/home/ui';
import { parseClassQuery } from '../components/StudentPicker';
import { ConcessionDialog } from '../components/shell/ConcessionDialog';
import { DownloadMenu, MenuItem, RailMenu } from '../components/shell/AccountantRail';
import { MORE_LINKS, RAIL_LINKS, TOP_LINKS, type AccountantLink } from '../components/shell/accountantNav';
import scene from '@/assets/winter/accountant-home-scene.webp';
import tileArt from '@/assets/winter/accountant-class-tile.webp';
import './winterHome.css';

/*
 * The accountant's laptop home in winter, drawn to match the design picture exactly.
 * Everything sits on a fixed 1108 x 625 stage (the picture's own size) that is scaled to the
 * window, so every number below is a pixel of the picture. The scenery and the empty frosted
 * cards are the picture itself with its words removed; all words, numbers and controls are live.
 * The fee logic is the same as the normal home (useFeeBill, the same API calls).
 */
const W = 1108;
const H = 625;
const LOW = 70;
const NAVY = '#0a1838';

function useStageScale() {
  const get = () => Math.min(window.innerWidth / W, window.innerHeight / H);
  const [scale, setScale] = useState(get);
  useEffect(() => {
    const on = () => setScale(get());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return scale;
}

/** Text placed on the stage. `right` puts its right edge at x instead of its left. */
function Txt({ x, y, size, weight = 500, color = NAVY, max, right, ls, children, style, title }: {
  x: number; y: number; size: number; weight?: number; color?: string; max?: number; right?: boolean; ls?: number;
  children: ReactNode; style?: CSSProperties; title?: string;
}) {
  return (
    <span title={title} className="absolute leading-none whitespace-nowrap pointer-events-none"
      style={{
        ...(right ? { right: W - x } : { left: x }), top: y, fontSize: size, fontWeight: weight, color, letterSpacing: ls,
        ...(max ? { maxWidth: max, overflow: 'hidden', textOverflow: 'ellipsis' } : null), ...style,
      }}>
      {children}
    </span>
  );
}

const Ic = ({ icon: I, x, y, size, color = NAVY, sw = 2 }: { icon: LucideIcon; x: number; y: number; size: number; color?: string; sw?: number }) => (
  <I aria-hidden="true" strokeWidth={sw} className="absolute pointer-events-none" style={{ left: x, top: y, width: size, height: size, color }} />
);

/** Invisible button over a part of the picture. */
function Hit({ x, y, w, h, r = h / 2, label, onClick, disabled, className, children, style }: {
  x: number; y: number; w: number; h: number; r?: number; label: string; onClick?: () => void; disabled?: boolean;
  className?: string; children?: ReactNode; style?: CSSProperties;
}) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className={cn('wh-hit absolute', className)} style={{ left: x, top: y, width: w, height: h, borderRadius: r, ...style }}>
      {children}
    </button>
  );
}

/** Renders its children at the window's own size, for menus built for the normal screens. */
function Native({ x, y, w, h, scale, children, className, ...rest }: {
  x: number; y: number; w: number; h: number; scale: number; children: ReactNode; className?: string; [k: `data-${string}`]: unknown;
}) {
  return (
    <div className="absolute" style={{ left: x, top: y, width: w, height: h }} {...rest}>
      <div className={cn('relative', className)} style={{ zoom: 1 / scale, width: w * scale, height: h * scale }}>{children}</div>
    </div>
  );
}

/** Drawn over a two-way switch when its second side is chosen (the picture shows the first side chosen). */
function SwitchOverlay({ x, y, w, h, split, track, pill, onSecond }: {
  x: number; y: number; w: number; h: number; split: number; track: string; pill: string; onSecond: boolean;
}) {
  if (!onSecond) return null;
  return (
    <div aria-hidden="true" className="absolute pointer-events-none" style={{ left: x, top: y, width: w, height: h, borderRadius: h / 2, background: track }}>
      <div className="absolute top-0 bottom-0 right-0 wh-pill" style={{ left: split - x, borderRadius: h / 2, background: pill }} />
    </div>
  );
}

function greeting(): string {
  const hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

/** Rail shortcuts in the picture, top to bottom: [icon, icon x, icon y, icon size, label x, label y]. */
const RAIL_SPOTS: Record<string, { icon: LucideIcon; ix: number; iy: number; is: number; lx: number; ly: number; hy: number }> = {
  'Collect fee': { icon: IndianRupee, ix: 41.5, iy: 128.6, is: 16.8, lx: 25, ly: 149.3, hy: 124 },
  Receipts:      { icon: FileText,    ix: 40.8, iy: 179.3, is: 17.5, lx: 30.5, ly: 201.3, hy: 174 },
  'Fee plans':   { icon: List,        ix: 39.5, iy: 229.4, is: 22.3, lx: 28.5, ly: 253.3, hy: 226 },
  Concessions:   { icon: Tag,         ix: 42.3, iy: 281.3, is: 17.5, lx: 23, ly: 303.3, hy: 276 },
  'Bus fees':    { icon: BusFront,    ix: 40, iy: 326, is: 22, lx: 31.5, ly: 352.3, hy: 324 },
  Cheques:       { icon: CreditCard,  ix: 41.1, iy: 377.5, is: 21, lx: 31, ly: 400.3, hy: 374 },
  Refunds:       { icon: Undo2,       ix: 40.5, iy: 426.5, is: 20, lx: 32.5, ly: 448.3, hy: 421 },
  Vendors:       { icon: Store,       ix: 42.3, iy: 475.3, is: 17.5, lx: 32, ly: 496.3, hy: 469 },
};

export function WinterAccountantHome() {
  const scale = useStageScale();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: home, error, refetch } = useAccountantHome();
  const receipts = usePrintReceipts();
  const searchRef = useRef<HTMLInputElement>(null);

  const [menu, setMenu] = useState<'more' | 'download' | 'profile' | null>(null);
  const [launcher, setLauncher] = useState(false);
  const [concession, setConcession] = useState(false);
  const [avatarPicker, setAvatarPicker] = useState(false);

  // undefined = not chosen yet (the family owing the most opens first); null = cleared.
  const [student, setStudent] = useState<InvoiceStudent | null | undefined>(undefined);
  const top = home?.defaulters.rows[0];
  useEffect(() => {
    if (top && student === undefined) setStudent({ studentId: top.studentId, name: top.studentName, classLabel: top.classLabel });
  }, [top, student]);

  useEffect(() => {
    if (!menu || menu === 'profile') return;
    const onDown = (e: PointerEvent) => { if (!(e.target as Element).closest('[data-rail-menu]')) setMenu(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [menu]);

  const initials = user ? `${user.firstName[0] ?? ''}${user.lastName[0] ?? ''}`.toUpperCase() : '';
  const run = (l: AccountantLink) => {
    if (l.action === 'download') { setMenu('download'); return; }
    setMenu(null);
    if (l.action === 'concession') setConcession(true);
    else if (l.path) navigate(l.path);
  };
  const railShown = RAIL_LINKS.filter((l) => RAIL_SPOTS[l.label]);
  const railMore = [...RAIL_LINKS.filter((l) => !RAIL_SPOTS[l.label]), ...MORE_LINKS];

  const NAV_SPOTS = [
    { x: 106, w: 58, tx: 120.6, size: 10.18, color: '#e3f4ff' }, { x: 172, w: 40, tx: 179.6, size: 10.21, color: '#1c2b50' },
    { x: 224, w: 52, tx: 231.6, size: 9.63, color: '#112451' }, { x: 291, w: 61, tx: 298.6, size: 10.49, color: '#1c2d53' },
    { x: 367, w: 54, tx: 375, size: 10.38, color: '#1a2d50' }, { x: 435, w: 54, tx: 442.6, size: 10.55, color: '#132951' },
  ];

  return (
    <div className="wh-root fixed inset-0 z-30 overflow-hidden bg-[#cfe0f5]">
      <div aria-hidden="true" className="absolute inset-0 bg-cover bg-center blur-2xl scale-110 opacity-90" style={{ backgroundImage: `url(${scene})` }} />
      <div className="absolute left-1/2 top-1/2 overflow-hidden rounded-[14px]"
        style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${scale})`, backgroundImage: `url(${scene})`, backgroundSize: `${W}px ${H}px` }}>

        {/* ── Top bar ── */}
        <Hit x={104} y={8} w={40} h={36} r={10} label="Home" onClick={() => navigate('/accountant')} />
        <Txt x={159.4} y={10.9} size={13.47} weight={700} color="#03133f">FNIC SCHOOL</Txt>
        <Txt x={159.5} y={28} size={9.77} color="#2d4265">My Campus</Txt>
        <nav aria-label="Main">
          {TOP_LINKS.map((l, i) => {
            const s = NAV_SPOTS[i];
            return (
              <Hit key={l.path} x={s.x} y={64} w={s.w} h={28} r={14} label={l.label} onClick={() => navigate(l.path)}>
                <Txt x={s.tx - s.x} y={7.8} size={s.size} weight={600} color={s.color}>{l.label}</Txt>
              </Hit>
            );
          })}
        </nav>
        <Hit x={905} y={13} w={32} h={32} label="Search a student" onClick={() => searchRef.current?.focus()} />
        <Ic icon={Search} x={912.6} y={21.6} size={16.8} color="#172544" />
        <Native x={946} y={13} w={32} h={32} scale={scale} className="wh-bell z-40">
          <NotificationBell />
        </Native>
        <Ic icon={Bell} x={954.8} y={23.4} size={14.2} color="#182647" />
        <Hit x={988} y={13} w={32} h={32} label="All apps" onClick={() => setLauncher((v) => !v)} />
        <Ic icon={Grip} x={997} y={22} size={16} color="#0c173a" />
        <Native x={1036} y={14} w={56} h={32} scale={scale} className="z-40" data-profile-menu>
          <button type="button" aria-label="Open account menu" aria-expanded={menu === 'profile'}
            onClick={() => setMenu((m) => (m === 'profile' ? null : 'profile'))}
            className="wh-hit absolute inset-0 rounded-full" />
          {menu === 'profile' && (
            <ProfileMenu displayName={user ? `${user.firstName} ${user.lastName}` : ''} roleLabel="Accountant" showSettings={false}
              onPickAvatar={() => setAvatarPicker(true)} onClose={() => setMenu(null)} />
          )}
        </Native>
        <Txt x={1053} y={25.3} size={9.47} weight={600} color="#e7eeff" style={{ transform: 'translateX(-50%)' }}>{initials}</Txt>
        <Ic icon={ChevronDown} x={1071.9} y={23} size={15} color="#091936" />

        {/* ── Left rail ── */}
        <nav aria-label="Accounts">
          {railShown.map((l) => {
            const s = RAIL_SPOTS[l.label];
            return (
              <Hit key={l.label} x={14} y={s.hy} w={74} h={44} r={12} label={l.label} onClick={() => run(l)}>
                <Ic icon={s.icon} x={s.ix - 14} y={s.iy - s.hy} size={s.is} color="#0e1a3e" />
                <Txt x={s.lx - 14} y={s.ly - s.hy} size={9.7} weight={l.label === 'Collect fee' ? 700 : 600} color={l.label === 'Collect fee' ? '#021a40' : '#232f4f'}>{l.label}</Txt>
              </Hit>
            );
          })}
          <div data-rail-menu className="absolute z-40" style={{ left: 14, top: 516, width: 74, height: 42 }}>
            <Hit x={0} y={0} w={74} h={42} r={12} label="More" onClick={() => setMenu((m) => (m ? null : 'more'))}>
              <Ic icon={ChevronDown} x={26.6} y={3} size={21} color="#131e39" />
              <Txt x={25.5} y={25} size={9.58} weight={600} color="#303b56">More</Txt>
            </Hit>
            {menu && menu !== 'profile' && (
              <Native x={0} y={0} w={74} h={42} scale={scale}>
                {menu === 'more' ? (
                  <RailMenu>
                    {railMore.map((l) => (
                      <MenuItem key={l.label} onClick={() => run(l)}><l.icon className="w-[18px] h-[18px] text-[#24479B]" /> {l.label}</MenuItem>
                    ))}
                  </RailMenu>
                ) : <DownloadMenu onDone={() => setMenu(null)} />}
              </Native>
            )}
          </div>
        </nav>

        {home ? (
          <>
            <FeesCard home={home} />
            <FeeCard home={home} student={student ?? null} onPick={setStudent} searchRef={searchRef} scale={scale} />
            <DefaultersCard home={home} onOpen={setStudent} />
            <MoneyCard home={home} />
            <ReceiptsCard home={home} receipts={receipts} />
          </>
        ) : error ? (
          <div className="absolute flex flex-col items-center justify-center gap-3 text-center" style={{ left: 104, top: 108, width: 660, height: 290 }}>
            <p style={{ fontSize: 13, color: NAVY }}>Could not load your accounts page. {error.message}</p>
            <button type="button" onClick={() => void refetch()} className="h-8 px-5 rounded-full bg-[#1a477a] text-white text-[12px] font-semibold cursor-pointer">Try again</button>
          </div>
        ) : (
          <Loader2 aria-label="Loading" className="absolute animate-spin text-[#1a477a]" style={{ left: 420, top: 250, width: 28, height: 28 }} />
        )}
      </div>

      {/* These open fixed to the window, so they live outside the scaled stage. */}
      <AppLauncherModal isOpen={launcher} onClose={() => setLauncher(false)} />
      {concession && <ConcessionDialog onClose={() => setConcession(false)} />}
      <AvatarPickerModal open={avatarPicker} onClose={() => setAvatarPicker(false)} />
    </div>
  );
}

/* ───────────────────────── Fees by class ───────────────────────── */

function FeesCard({ home }: { home: AccountantHomeData }) {
  const { fees, today, monthEnd } = home;
  const [chosen, setChosen] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const { mutate: remind, isPending } = useSendFeeReminders();

  const todayDate = new Date(`${today}T12:00:00+05:30`);
  const month = todayDate.toLocaleDateString('en-IN', { month: 'long', timeZone: 'Asia/Kolkata' });
  const most = fees.classes.reduce<AccountantHomeClass | null>((best, c) => (c.pendingAmount > (best?.pendingAmount ?? 0) ? c : best), null);
  const shown = fees.classes.find((c) => c.key === chosen) ?? most;
  const unpaid = shown?.unpaidStudentIds.length ?? 0;
  useEffect(() => { setArmed(false); }, [shown?.key]);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 6000);
    return () => clearTimeout(id);
  }, [armed]);

  const n = fees.classes.length;
  const gap = n > 10 ? 5 : 8;
  const tileW = n ? (631 - gap * (n - 1)) / n : 0;
  const labelSize = Math.min(17.5, tileW / 2.6);

  return (
    <section aria-label="Fees by class">
      <Ic icon={ImageIcon} x={125.3} y={129.3} size={20.4} color="#0c1e46" />
      <h1><Txt x={163.4} y={125.9} size={23.79} weight={700} color="#031135">{greeting()}</Txt></h1>
      <Txt x={164} y={157.8} size={11.66} color="#223860">
        {`${todayDate.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Asia/Kolkata' })}, ${todayDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}`}
      </Txt>

      <Ic icon={Layers} x={457.1} y={140.1} size={20.7} color="#255a48" />
      <Txt x={488} y={133.2} size={10.54} color="#2a4d49">Collected, {fees.percent}%</Txt>
      <Txt x={488} y={146.6} size={20.7} weight={700} ls={-0.29} color="#041137" max={86}>{inr(fees.collected)}</Txt>
      <Ic icon={Layers} x={602} y={138} size={24} color="#e6f7ff" />
      <Txt x={634.5} y={134.2} size={10.58} color="#c9e4ff" max={112}>Pending, {plural(fees.pendingStudents, 'student', 'students')}</Txt>
      <Txt x={635} y={148.6} size={17.6} weight={700} ls={0.43} color="#f0fbff" max={112}>{inr(fees.pending)}</Txt>

      <h2><Txt x={122.4} y={190.2} size={15} weight={700} color="#00113a">{month} Fees by class</Txt></h2>
      <Txt x={569} y={194.2} size={10.56} color="#1e3255">Students paid</Txt>
      <Txt x={669.5} y={193.9} size={10.79} color="#1d345a">Under {LOW}% paid</Txt>

      {n === 0 ? (
        <Txt x={440} y={270} size={12} color="#223860" style={{ transform: 'translateX(-50%)' }}>No fees are due in {month}. Add them from Fee plans.</Txt>
      ) : (
        <div className="absolute flex" style={{ left: 124, top: 222, width: 631, height: 112, gap }}>
          {fees.classes.map((c) => {
            const percent = c.total ? (c.paid / c.total) * 100 : 0;
            const picked = chosen === c.key;
            return (
              <button key={c.key} type="button" onClick={() => setChosen(c.key)} aria-pressed={shown?.key === c.key}
                aria-label={`Class ${c.label}: ${c.paid} of ${c.total} have paid`} title={`${c.paid} of ${c.total} have paid`}
                className={cn('wh-tile relative shrink-0 overflow-hidden cursor-pointer', picked && 'wh-tile-on')}
                style={{ width: tileW, height: 112, borderRadius: 12, backgroundImage: `url(${tileArt})` }}>
                {c.paid > 0 && (
                  <span className="wh-bar absolute inset-x-0 bottom-0" data-low={percent < LOW || undefined}
                    style={{ height: Math.max(30, (percent / 100) * 112), borderRadius: 11 }} />
                )}
                <span className="absolute inset-x-0 text-center leading-none font-bold whitespace-nowrap" style={{ top: 9.6, fontSize: labelSize, color: '#030d31' }}>{c.label}</span>
                <span className="absolute left-1/2 -translate-x-1/2 flex items-center justify-center font-semibold tabular-nums"
                  style={{ top: 85, minWidth: Math.min(33, tileW - 6), height: 19, padding: '0 4px', borderRadius: 10, background: '#262d3d', color: '#eef5fc', fontSize: 11.25 }}>
                  {c.paid}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <Ic icon={Info} x={132.3} y={359.3} size={16.4} color="#1e2d4b" />
      <Txt x={157.5} y={361} size={12.06} color="#192444" max={410}>
        {shown && unpaid > 0 ? (
          <>{shown.key === most?.key && 'Most pending. '}<b style={{ fontWeight: 700 }}>Class {shown.label}:</b> {shown.paid} of {shown.total} have paid. {inr(shown.pendingAmount)} is pending.</>
        ) : shown ? <><b style={{ fontWeight: 700 }}>Class {shown.label}:</b> everyone has paid.</> : `Every class has paid for ${month}.`}
      </Txt>
      <Hit x={578} y={353} w={174} h={30} label={unpaid ? `Remind ${plural(unpaid, 'parent', 'parents')} on WhatsApp` : 'Nobody to remind'}
        disabled={!shown || unpaid === 0 || isPending}
        onClick={() => {
          if (!shown) return;
          if (!armed) { setArmed(true); return; }
          setArmed(false);
          remind({ studentIds: shown.unpaidStudentIds, dueBefore: monthEnd });
        }}>
        <WhatsApp x={15.5} y={5.5} />
        <Txt x={41.5} y={9.1} size={10.89} weight={600} color="#d5ffe8">
          {isPending ? 'Sending…' : armed ? 'Tap again to send' : unpaid ? `Remind ${plural(unpaid, 'parent', 'parents')}` : 'Everyone has paid'}
        </Txt>
        <Ic icon={ChevronRight} x={144.1} y={4.7} size={20.6} color="#d3ffeb" />
      </Hit>
    </section>
  );
}

const WhatsApp = ({ x, y }: { x: number; y: number }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="absolute" style={{ left: x, top: y, width: 18, height: 18, color: '#c5ffdf' }}
    fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9z" />
    <path d="M9.6 8.2c-.4 1.7.5 3.6 1.9 5s3.2 2.2 4.9 1.8l.5-1.7-1.9-.9-.9.8c-1.1-.4-2.1-1.4-2.6-2.5l.8-.9-.9-1.9z" />
  </svg>
);

/* ───────────────────────── Collect fee / pay a vendor ───────────────────────── */

function FeeCard({ home, student, onPick, searchRef, scale }: {
  home: AccountantHomeData; student: InvoiceStudent | null; onPick: (s: InvoiceStudent | null) => void;
  searchRef: RefObject<HTMLInputElement>; scale: number;
}) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'fee' | 'vendor'>('fee');
  useEffect(() => { if (student) setTab('fee'); }, [student]);

  return (
    <section aria-label="Collect fee">
      <SwitchOverlay x={794} y={122} w={213} h={31} split={900} track="#dfedfe" pill="linear-gradient(180deg,#b4dafc,#a7d2ff)" onSecond={tab === 'vendor'} />
      <Hit x={794} y={123} w={105} h={30} label="Collect fee" onClick={() => setTab('fee')}>
        <Txt x={27} y={6.9} size={11.15} weight={600} color="#001039">Collect fee</Txt>
      </Hit>
      <Hit x={900} y={123} w={107} h={30} label="Pay a vendor" onClick={() => setTab('vendor')}>
        <Txt x={20.5} y={6.9} size={10.62} weight={600} color="#122040">Pay a vendor</Txt>
      </Hit>
      <Hit x={1019} y={122} w={32} h={32} label="Open the full fee collection page" onClick={() => navigate('/accountant/collect-fee')}>
        <Ic icon={Copy} x={7.4} y={7.4} size={15.3} color="#151f43" />
      </Hit>
      <Hit x={1056} y={122} w={32} h={32} label="Clear this student" onClick={() => onPick(null)}>
        <Ic icon={X} x={7.4} y={6.4} size={17.2} color="#0e193c" />
      </Hit>

      {tab === 'fee' ? (
        <>
          <Picker inputRef={searchRef} onPick={(s) => onPick({ studentId: s._id, name: s.fullName, classLabel: `${s.class} ${s.section}`.trim() })} />
          {student
            ? <Bill key={student.studentId} student={student} monthEnd={home.monthEnd} onNext={() => { onPick(null); searchRef.current?.focus(); }} />
            : (
              <>
                <Txt x={940} y={258} size={11} color="#3a4a68" style={{ transform: 'translateX(-50%)' }}>Search a student to collect their fee.</Txt>
                <Txt x={1006.5} y={361.2} size={10.66} weight={600} color="#e0f1ff" style={{ transform: 'translateX(-50%)' }}>Search a student first</Txt>
              </>
            )}
        </>
      ) : (
        <div className="wh-vendor absolute rounded-[14px]" style={{ left: 790, top: 158, width: 302, height: 236 }}>
          <Native x={4} y={4} w={294} h={228} scale={scale} className="flex flex-col gap-2.5">
            <PayVendorPanel today={home.today} />
          </Native>
        </div>
      )}
    </section>
  );
}

function Picker({ inputRef, onPick }: { inputRef: RefObject<HTMLInputElement>; onPick: (s: Student) => void }) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = setTimeout(() => { setQuery(text.trim()); setCursor(0); }, 250);
    return () => clearTimeout(id);
  }, [text]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const active = open && query.length > 0;
  const byClass = parseClassQuery(query);
  const { data, isFetching, isError } = useStudentsPaginated(
    active ? { status: 'active', limit: byClass ? 60 : 12, ...(byClass ?? { search: query }) } : { status: 'active', limit: 1 },
  );
  const waiting = isFetching || text.trim() !== query;
  const rows = active && !waiting ? data?.data ?? [] : [];
  const pick = (s: Student) => { onPick(s); setText(''); setQuery(''); setOpen(false); };

  return (
    <div ref={boxRef}>
      <Ic icon={Search} x={802.7} y={169.7} size={15.6} color="#262e4b" />
      <input ref={inputRef} value={text} placeholder="Search student or class" aria-label="Search student or class"
        role="combobox" aria-expanded={active} aria-controls="wh-picker"
        onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(c + 1, rows.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
          if (e.key === 'Enter' && rows[cursor]) { e.preventDefault(); pick(rows[cursor]); }
        }}
        className="wh-input absolute" style={{ left: 830, top: 167, width: 240, height: 20, fontSize: 10.92 }} />
      {active && waiting && <Loader2 className="absolute animate-spin text-[#262e4b]" style={{ left: 1066, top: 171, width: 12, height: 12 }} />}
      {active && !waiting && (
        <div id="wh-picker" role="listbox" className="wh-drop absolute z-20" style={{ left: 794, top: 196, width: 293, maxHeight: 170 }}>
          {rows.map((s, i) => (
            <button key={s._id} type="button" role="option" aria-selected={i === cursor} onClick={() => pick(s)} onMouseEnter={() => setCursor(i)}
              className={cn('w-full flex items-center justify-between gap-2 text-left cursor-pointer', i === cursor && 'bg-[#e3effd]')}
              style={{ height: 24, padding: '0 8px', borderRadius: 7 }}>
              <span className="truncate font-semibold" style={{ fontSize: 10.8, color: NAVY }}>{s.fullName}</span>
              <span className="shrink-0" style={{ fontSize: 9.8, color: '#55607a' }}>{s.class} {s.section}</span>
            </button>
          ))}
          {rows.length === 0 && <p style={{ padding: '6px 8px', fontSize: 10.5, color: '#55607a' }}>{isError ? 'Could not search just now. Try again.' : 'No student found.'}</p>}
        </div>
      )}
    </div>
  );
}

function Bill({ student, monthEnd, onNext }: { student: InvoiceStudent; monthEnd: string; onNext: () => void }) {
  const b = useFeeBill(student, monthEnd);
  const pendingTotal = b.dues.reduce((s, r) => s + r.balance, 0);
  const modeLabel = MODES.find((m) => m.value === b.mode)?.label ?? 'Cash';

  if (b.saved) {
    return (
      <>
        <Txt x={940} y={222} size={11} weight={600} color="#13713f" style={{ transform: 'translateX(-50%)' }}>Saved and sent to the printer</Txt>
        <Txt x={940} y={242} size={24} weight={700} color="#050b2e" style={{ transform: 'translateX(-50%)' }}>{inr(b.saved.total)}</Txt>
        <Txt x={940} y={274} size={11} color="#273252" max={270} style={{ transform: 'translateX(-50%)' }}>{student.name}, {student.classLabel}</Txt>
        {b.saved.receipt && <Txt x={940} y={292} size={10} color="#4e5461" max={270} style={{ transform: 'translateX(-50%)' }}>Receipt {b.saved.receipt}</Txt>}
        <Hit x={795} y={351} w={84} h={32} label="Print again" onClick={() => void b.reprint()} disabled={b.reprinting}>
          <Txt x={42} y={10} size={10.5} weight={600} color="#121e3d" style={{ transform: 'translateX(-50%)' }}>{b.reprinting ? 'Printing…' : 'Print again'}</Txt>
        </Hit>
        <Hit x={924} y={351} w={165} h={32} label="Next student" onClick={onNext}>
          <Txt x={82.5} y={10.2} size={10.66} weight={600} color="#e0f1ff" style={{ transform: 'translateX(-50%)' }}>Next student</Txt>
        </Hit>
      </>
    );
  }

  const rows = [
    ...(b.dues.length > 1 ? [{ id: 'all', label: 'Tick all', amount: null as number | null, on: b.allTicked, set: (v: boolean) => b.setTicked(v ? new Set(b.dues.map((r) => r._id)) : new Set()), small: true }] : []),
    ...b.dues.map((r) => ({ id: r._id, label: feeLabel(r), amount: r.balance as number | null, on: b.ticked.has(r._id), set: (v: boolean) => b.toggle(r._id, v), small: false })),
  ];

  return (
    <>
      <Txt x={803.5} y={211.5} size={12.03} weight={700} color="#09112e" max={180}>{student.name}, {student.classLabel}</Txt>
      {pendingTotal > 0 && <Txt x={1080} right y={208.1} size={11.42} weight={600} color="#67272a">{inr(pendingTotal)} pending</Txt>}

      {b.isLoading ? (
        <Loader2 className="absolute animate-spin text-[#1a477a]" style={{ left: 932, top: 256, width: 18, height: 18 }} />
      ) : b.isError ? (
        <Txt x={940} y={262} size={11} color="#3a4a68" style={{ transform: 'translateX(-50%)' }}>Could not load this student&apos;s fees.</Txt>
      ) : b.nothingDue ? (
        <Txt x={940} y={262} size={11} color="#3a4a68" style={{ transform: 'translateX(-50%)' }}>Nothing is due till the end of this month.</Txt>
      ) : (
        <div className="wh-scroll absolute" style={{ left: 800, top: 234, width: 285, height: 69 }}>
          {rows.map((r) => (
            <label key={r.id} className="relative flex items-center cursor-pointer" style={{ height: 22 }}>
              <Check checked={r.on} onChange={r.set} label={r.label} style={{ position: 'absolute', left: 8, top: 3 }} />
              <span className="absolute truncate" style={{ left: 30, right: 70, top: r.small ? 6.3 : 5.9, fontSize: r.small ? 9.74 : 11, fontWeight: 500, lineHeight: 1, color: r.on ? '#09112e' : r.small ? '#3a3f5a' : '#273252' }}>{r.label}</span>
              {r.amount !== null && (
                <span className="absolute tabular-nums" style={{ right: 12, top: 5.9, fontSize: 11.3, lineHeight: 1, fontWeight: r.on ? 700 : 500, color: r.on ? '#09112e' : '#4e5461' }}>{inr(r.amount)}</span>
              )}
            </label>
          ))}
          <label className="relative flex items-center cursor-pointer" style={{ height: 22 }}>
            <Check checked={b.lateFee} onChange={b.setLateFee} label="Late fee" style={{ position: 'absolute', left: 8, top: 3 }} />
            <span className="absolute" style={{ left: 30, top: 5.9, fontSize: 11, fontWeight: 500, lineHeight: 1, color: b.lateFee ? '#09112e' : '#273252' }}>Late fee</span>
            {b.lateFee ? (
              <input type="number" min="0" value={b.lateAmount} aria-label="Late fee amount" onChange={(e) => b.setLateAmount(e.target.value)}
                className="absolute text-right font-semibold rounded-md bg-[#e7f0fc] outline-none focus:ring-1 focus:ring-[#2a6fd0]"
                style={{ right: 12, top: 3, width: 52, height: 16, fontSize: 10.5, padding: '0 4px', color: '#09112e' }} />
            ) : <span className="absolute" style={{ right: 12, top: 5.9, fontSize: 11.3, lineHeight: 1, color: '#4e5461' }}>{inr(Number(b.lateAmount) || 0)}</span>}
          </label>
        </div>
      )}

      <Txt x={807} y={314.4} size={13.17} weight={700} color="#070e33">Total</Txt>
      {b.needsRef && (
        <input value={b.refNumber} onChange={(e) => b.setRefNumber(e.target.value)} placeholder="Cheque / txn no." aria-label="Cheque, DD, card or challan number"
          className="absolute rounded-md bg-[#e7f0fc] outline-none focus:ring-1 focus:ring-[#2a6fd0]"
          style={{ left: 850, top: 312, width: 110, height: 18, fontSize: 10, padding: '0 6px', color: '#09112e' }} />
      )}
      <Txt x={1073} right y={313.7} size={16.25} weight={700} color="#050b2e">{inr(b.total)}</Txt>

      {b.nothingDue ? (
        <Hit x={924} y={351} w={165} h={32} label="Collect fee in advance" onClick={b.collectAdvance}>
          <Txt x={82.5} y={10.2} size={10.66} weight={600} color="#e0f1ff" style={{ transform: 'translateX(-50%)' }}>Collect fee in advance</Txt>
        </Hit>
      ) : (
        <>
          <select value={b.mode} onChange={(e) => b.setMode(e.target.value as PaymentMode)} aria-label="How the parent paid"
            className="wh-select absolute" style={{ left: 795, top: 351, width: 84, height: 32 }}>
            {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
          <Txt x={807} y={359.9} size={11.5} weight={600} color="#121e3d" max={48}>{modeLabel}</Txt>
          <Ic icon={ChevronDown} x={856.9} y={359} size={15} color="#0f1d3a" />
          <Hit x={886} y={351} w={30} h={32} label="Print a bill only. Nothing is marked as paid." onClick={b.bill}
            disabled={b.billing || b.saving || b.chosen.length === 0}>
            {b.billing ? <Loader2 className="absolute animate-spin" style={{ left: 7.6, top: 8.4, width: 15, height: 15, color: '#1c2648' }} />
              : <Ic icon={FileText} x={7.1} y={8.4} size={15.3} color="#1c2648" />}
          </Hit>
          <Hit x={924} y={351} w={165} h={32} label={b.chosen.length ? 'Save and print the receipt' : 'Tick the months paid'}
            onClick={() => void b.save()} disabled={b.saving || b.isLoading || b.isError || b.chosen.length === 0} className="wh-main">
            {b.saving ? <Loader2 className="absolute animate-spin" style={{ left: 16.4, top: 8.4, width: 15, height: 15, color: '#d7eeff' }} />
              : <Ic icon={Printer} x={16.4} y={8.4} size={15.3} color="#d7eeff" />}
            <Txt x={44} y={10.2} size={10.66} weight={600} color="#e0f1ff">{b.chosen.length ? 'Save & print' : 'Tick the months paid'}</Txt>
          </Hit>
        </>
      )}
    </>
  );
}

function Check({ checked, onChange, label, disabled, style }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; style?: CSSProperties;
}) {
  return (
    <span className="wh-check" style={style}>
      <input type="checkbox" checked={checked} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </span>
  );
}

/* ───────────────────────── Defaulters ───────────────────────── */

function DefaultersCard({ home, onOpen }: { home: AccountantHomeData; onOpen: (s: InvoiceStudent) => void }) {
  const { families, rows } = home.defaulters;
  const [tab, setTab] = useState<'list' | 'message'>('list');
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [armed, setArmed] = useState(false);
  const { mutate: remind, isPending } = useSendFeeReminders();
  const reachable = useMemo(() => rows.filter((r) => r.hasPhone), [rows]);
  const chosen = reachable.filter((r) => ticked.has(r.studentId));
  useEffect(() => { setArmed(false); }, [chosen.length]);
  const toggle = (id: string, on: boolean) => setTicked((cur) => { const next = new Set(cur); if (on) next.add(id); else next.delete(id); return next; });
  const sample = chosen[0] ?? reachable[0];

  return (
    <section aria-label="Defaulters">
      <Ic icon={Users} x={115.9} y={427.8} size={26.4} color="#24294d" />
      <h2><Txt x={152.4} y={430.8} size={14.64} weight={700} color="#090e33">Defaulters</Txt></h2>
      <Txt x={153} y={449} size={9.69} color="#515065" max={200}>
        {chosen.length ? `${plural(new Set(chosen.map((r) => r.familyKey)).size, 'family', 'families')} ticked, ${inr(chosen.reduce((s, r) => s + r.amount, 0))}`
          : `${plural(families, 'family', 'families')}, 2 months or more`}
      </Txt>
      <SwitchOverlay x={356} y={427} w={116} h={27} split={404} track="#dfdfe8" pill="#fafbfe" onSecond={tab === 'message'} />
      <Hit x={357} y={427} w={46} h={27} r={12} label="List" onClick={() => setTab('list')}>
        <Txt x={14.5} y={8} size={10.35} weight={600} color="#1f2443">List</Txt>
      </Hit>
      <Hit x={404} y={427} w={68} h={27} r={12} label="Message" onClick={() => setTab('message')}>
        <Txt x={12.5} y={8.3} size={10.06} weight={600} color="#292d43">Message</Txt>
      </Hit>

      {rows.length === 0 ? (
        <Txt x={296} y={508} size={11} color="#515065" style={{ transform: 'translateX(-50%)' }}>No family owes two months or more.</Txt>
      ) : tab === 'list' ? (
        <ul className="wh-scroll absolute" style={{ left: 112, top: 466, width: 370, height: 98, paddingTop: 8 }}>
          {rows.map((r, i) => (
            <li key={r.studentId} className="relative" style={{ height: 29, borderTop: i ? '1px solid rgba(178,150,166,.32)' : undefined, marginRight: 13 }}>
              <Check checked={ticked.has(r.studentId) && r.hasPhone} disabled={!r.hasPhone} label={`Choose ${r.studentName}`}
                onChange={(on) => toggle(r.studentId, on)} style={{ position: 'absolute', left: 10, top: 6.5 }} />
              <span className="absolute flex items-center justify-center font-bold"
                style={{ left: 34, top: 5, minWidth: 37, height: 19, padding: '0 4px', borderRadius: 9, background: '#fdfdff', boxShadow: '0 1px 3px rgba(150,120,140,.18)', fontSize: 10, color: '#161d38' }}>
                {r.classLabel}
              </span>
              <button type="button" title="Show this student's bill" onClick={() => onOpen({ studentId: r.studentId, name: r.studentName, classLabel: r.classLabel })}
                className="absolute truncate text-left cursor-pointer hover:underline" style={{ left: 80.5, top: 8.6, width: 130, fontSize: 10.8, lineHeight: 1, fontWeight: 500, color: '#303554' }}>
                {r.studentName}
              </button>
              <span className="absolute whitespace-nowrap" style={{ left: 222, top: 8.8, fontSize: 10.9, lineHeight: 1, color: '#656169' }}>{r.hasPhone ? `${r.months} months` : 'No phone'}</span>
              <span className="absolute whitespace-nowrap tabular-nums" style={{ right: 12, top: 7.8, fontSize: 12.5, lineHeight: 1, fontWeight: 700, color: '#0f1231' }}>{inr(r.amount)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="absolute overflow-y-auto wh-scroll" style={{ left: 118, top: 468, width: 356, height: 94 }}>
          <p style={{ fontSize: 9.6, color: '#515065' }}>Each parent gets this with their own child&apos;s name and amount.</p>
          <p className="mt-1 rounded-[10px] rounded-tl-[3px] bg-white/80" style={{ padding: '6px 9px', fontSize: 10.4, lineHeight: 1.45, color: '#161d38' }}>
            Dear Parent, this is a reminder that the school fee of <b>{sample ? inr(sample.amount) : 'the amount'}</b> for{' '}
            <b>{sample?.studentName ?? 'your child'}</b> is due on <b>{sample?.oldestDue ?? 'the due date'}</b>. Please pay at the school office or online to avoid a late fee.
          </p>
        </div>
      )}

      {chosen.length > 0 && (
        <button type="button" disabled={isPending}
          onClick={() => {
            if (!armed) { setArmed(true); return; }
            remind({ studentIds: chosen.map((r) => r.studentId), dueBefore: home.today }, { onSuccess: () => setTicked(new Set()) });
            setArmed(false);
          }}
          className="wh-send absolute flex items-center justify-center gap-1.5 font-semibold cursor-pointer"
          style={{ left: 330, top: 536, width: 140, height: 25, borderRadius: 13, fontSize: 10.2 }}>
          {isPending ? 'Sending…' : armed ? `Tap again to send ${chosen.length}` : `Send ${chosen.length} on WhatsApp`}
        </button>
      )}
    </section>
  );
}

/* ───────────────────────── Money today ───────────────────────── */

function MoneyCard({ home }: { home: AccountantHomeData }) {
  const navigate = useNavigate();
  const { money } = home;
  const [tab, setTab] = useState<'in' | 'out'>('in');
  const fit = (v: string, base: number, room: number) => Math.min(base, room / (v.length * 0.58));
  const tiles: { x: number; w: number; icon: LucideIcon | null; ix: number; iy: number; is: number; ic: string; label: string; lx: number; ly: number; lc: string; vx: number; value: number }[] = [
    { x: 506, w: 69, icon: Laptop, ix: 528.3, iy: 476.8, is: 25.4, ic: '#252e49', label: 'Online', lx: 518, ly: 507.2, lc: '#2d4060', vx: 518, value: money.online },
    { x: 583, w: 73, icon: Users, ix: 608.2, iy: 480.3, is: 20.4, ic: '#1a2848', label: 'At counter', lx: 594, ly: 508.2, lc: '#36564c', vx: 595, value: money.counter },
    { x: 664, w: 69, icon: ArrowDown, ix: 687.5, iy: 476.5, is: 27, ic: '#5a191b', label: 'Paid out', lx: 675.5, ly: 507.2, lc: '#6e3636', vx: 677, value: money.paidOut },
    { x: 741, w: 69, icon: null, ix: 765.2, iy: 479.2, is: 21.6, ic: '#1d3336', label: 'Cash box', lx: 753, ly: 508.2, lc: '#36594c', vx: 754, value: money.cashBox },
  ];

  return (
    <section aria-label="Money today">
      <Ic icon={Database} x={509.8} y={427.9} size={26.2} color="#0e273c" />
      <h2><Txt x={545.4} y={431.5} size={14.76} weight={700} color="#04132e">Money today</Txt></h2>
      <SwitchOverlay x={675} y={428} w={135} h={27} split={740} track="#cfe9e4" pill="#fefefe" onSecond={tab === 'out'} />
      <Hit x={676} y={427} w={63} h={27} r={12} label="Came in" onClick={() => setTab('in')}>
        <Txt x={10} y={5.1} size={11.64} weight={600} color="#1d2831">Came in</Txt>
      </Hit>
      <Hit x={740} y={427} w={70} h={27} r={12} label="Went out" onClick={() => setTab('out')}>
        <Txt x={13} y={9.3} size={9.96} weight={600} color="#1d4737">Went out</Txt>
      </Hit>

      {tab === 'in' ? tiles.map((t) => {
        const v = inr(t.value);
        return (
          <Hit key={t.label} x={t.x} y={470} w={t.w} h={82} r={12} label={`${t.label}: ${v}. Open receipts`} onClick={() => navigate('/accountant/receipts')}>
            {t.icon ? <Ic icon={t.icon} x={t.ix - t.x} y={t.iy - 470} size={t.is} color={t.ic} /> : <CashBox x={t.ix - t.x} y={t.iy - 470} />}
            <Txt x={t.lx - t.x} y={t.ly - 470} size={t.label === 'At counter' ? 10.6 : 10.9} color={t.lc}>{t.label}</Txt>
            <Txt x={t.vx - t.x} y={54.5} size={fit(v, 15, t.w - (t.vx - t.x) - 4)} weight={700} color="#0b1336">{v}</Txt>
          </Hit>
        );
      }) : (
        <div className="wh-cover absolute" style={{ left: 503, top: 466, width: 311, height: 90, borderRadius: 12 }}>
          {money.wentOut.length === 0 ? (
            <p className="h-full flex items-center justify-center" style={{ fontSize: 11, color: '#36564c' }}>No money paid out yet today.</p>
          ) : (
            <ul className="wh-scroll h-full" style={{ padding: '2px 8px' }}>
              {money.wentOut.map((r) => (
                <li key={r.id} className="flex items-center gap-2" style={{ height: 26, borderBottom: '1px solid rgba(120,180,150,.3)' }}>
                  <span className="flex-1 min-w-0 truncate" style={{ fontSize: 10.4, fontWeight: 500, color: '#04132e' }}>{r.title} <span style={{ color: '#3c5547', fontWeight: 400 }}>· {r.detail}</span></span>
                  <span className="tabular-nums" style={{ fontSize: 11, fontWeight: 700, color: '#04132e' }}>{inr(r.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

const CashBox = ({ x, y }: { x: number; y: number }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="absolute" style={{ left: x, top: y, width: 21.6, height: 21.6, color: '#1d3336' }}
    fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="12" cy="12" r="2.2" /><path d="M7 7h.01M17 7h.01M7 17h.01M17 17h.01" />
  </svg>
);

/* ───────────────────────── Receipts to give / calendar ───────────────────────── */

function ReceiptsCard({ home, receipts }: { home: AccountantHomeData; receipts: ReturnType<typeof usePrintReceipts> }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'receipts' | 'calendar'>('receipts');
  const rows = home.receiptsToGive;
  const { print, printing } = receipts;

  return (
    <section aria-label="Receipts to give">
      <SwitchOverlay x={845} y={425} w={245} h={30} split={988} track="#e2f0fe" pill="#d3e9fd" onSecond={tab === 'calendar'} />
      <Hit x={846} y={425} w={140} h={30} label="Receipts to give" onClick={() => setTab('receipts')}>
        <Ic icon={ScrollText} x={14.3} y={6.6} size={16.8} color="#112a50" />
        <Txt x={40.5} y={7.9} size={11.17} weight={600} color="#081839">Receipts to give</Txt>
      </Hit>
      <Hit x={990} y={425} w={100} h={30} label="Calendar" onClick={() => setTab('calendar')}>
        <Ic icon={CalendarDays} x={15.6} y={6.3} size={16.4} color="#0e1a38" />
        <Txt x={41} y={7.95} size={10.51} weight={600} color="#202b4b">Calendar</Txt>
      </Hit>

      {tab === 'receipts' ? (
        rows.length === 0 ? (
          <>
            <ScrollText aria-hidden="true" strokeWidth={1.5} className="absolute" style={{ left: 943, top: 472, width: 44, height: 44, color: '#2f63b0' }} />
            <Txt x={887.5} y={519.9} size={11.02} color="#2d3d59">No receipts left to give. Online</Txt>
            <Txt x={884.5} y={535.9} size={11.16} color="#273855">payments from the last 7 days.</Txt>
          </>
        ) : (
          <>
            <Txt x={852} y={464} size={9.8} color="#16384a">{rows.length} paid online. Give each a printed receipt.</Txt>
            <ul className="wh-scroll absolute" style={{ left: 846, top: 478, width: 246, height: 62 }}>
              {rows.map((r) => {
                const key = r.paymentIds[0];
                return (
                  <li key={key} className="relative" style={{ height: 31, borderTop: '1px solid rgba(120,160,210,.3)', marginRight: 8 }}>
                    <span className="absolute truncate" style={{ left: 4, right: 60, top: 5, fontSize: 10.6, lineHeight: 1.1, fontWeight: 500, color: NAVY }}>{r.studentName}</span>
                    <span className="absolute truncate" style={{ left: 4, right: 60, top: 18, fontSize: 9, lineHeight: 1, color: '#16384a' }}>Class {r.classLabel}, {whenPaid(r.at, home.today)}</span>
                    <button type="button" onClick={() => void print(key, r.paymentIds, { toGive: true })} disabled={!!printing} aria-label={`Print receipt for ${r.studentName}`}
                      className="absolute flex items-center justify-center rounded-full bg-[#1a477a] hover:bg-[#24579a] text-white font-semibold cursor-pointer disabled:cursor-wait"
                      style={{ right: 2, top: 5, width: 50, height: 21, fontSize: 9.8 }}>
                      {printing === key ? <Loader2 className="animate-spin" style={{ width: 11, height: 11 }} /> : 'Print'}
                    </button>
                  </li>
                );
              })}
            </ul>
            {rows.length > 1 && (
              <button type="button" disabled={!!printing} onClick={() => void print('all', rows.flatMap((r) => r.paymentIds).slice(0, 200), { toGive: true })}
                className="absolute flex items-center justify-center gap-1.5 rounded-full bg-[#1a477a] hover:bg-[#24579a] text-white font-semibold cursor-pointer disabled:opacity-60"
                style={{ left: 846, top: 543, width: 240, height: 22, fontSize: 10 }}>
                {printing === 'all' ? <Loader2 className="animate-spin" style={{ width: 11, height: 11 }} /> : <Printer style={{ width: 11, height: 11 }} />} Print all {rows.length}
              </button>
            )}
          </>
        )
      ) : <Coming today={home.today} onOpen={(path) => navigate(path)} />}
    </section>
  );
}

function Coming({ today, onOpen }: { today: string; onOpen: (path: string) => void }) {
  const { data, isLoading, isError } = useUpcomingEvents({ limit: 12, days: 60 });
  const day = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' });
  if (isLoading) return <Loader2 className="absolute animate-spin text-[#1a477a]" style={{ left: 958, top: 500, width: 18, height: 18 }} />;
  if (isError || !data?.length) {
    return <Txt x={968} y={505} size={10.8} color="#2d3d59" style={{ transform: 'translateX(-50%)' }}>{isError ? 'Could not load the calendar.' : 'Nothing on the calendar for 60 days.'}</Txt>;
  }
  return (
    <ul className="wh-scroll absolute" style={{ left: 846, top: 464, width: 246, height: 100 }}>
      {data.map((e) => {
        const start = e.startDate.slice(0, 10);
        const end = e.endDate.slice(0, 10);
        return (
          <li key={e._id}>
            <button type="button" onClick={() => onOpen(`/calendar/${e._id}`)} className="w-full flex items-center gap-2 text-left cursor-pointer group" style={{ height: 32, marginRight: 8 }}>
              <span className="shrink-0 flex flex-col items-center justify-center rounded-[8px] bg-white/80" style={{ width: 27, height: 27, color: NAVY }}>
                <b style={{ fontSize: 10.5, lineHeight: 1 }}>{day(e.startDate, { day: 'numeric' })}</b>
                <span style={{ fontSize: 7.5, lineHeight: 1 }}>{day(e.startDate, { month: 'short' })}</span>
              </span>
              <span className="min-w-0">
                <span className="block truncate group-hover:underline" style={{ fontSize: 10.4, fontWeight: 500, color: NAVY }}>{e.title}</span>
                <span className="block truncate" style={{ fontSize: 8.8, color: '#16384a' }}>
                  {start <= today && today <= end ? 'Today' : day(e.startDate, { weekday: 'long' })}{end > start && `, till ${day(e.endDate, { day: 'numeric', month: 'short' })}`}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

