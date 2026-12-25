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
import { WindySnow } from '@/features/principal/winter/WindySnow';
import { useAccountantHome, usePrintReceipts, useSendFeeReminders } from '../hooks/useAccountantHome';
import { feeLabel, MODES, useFeeBill, type InvoiceStudent } from '../components/home/InvoiceCard';
import { PayVendorPanel } from '../components/home/PayVendorPanel';
import { dayLabel, inr, plural, whenPaid } from '../components/home/ui';
import { parseClassQuery } from '../components/StudentPicker';
import { ConcessionDialog } from '../components/shell/ConcessionDialog';
import { DownloadMenu, MenuItem, RailMenu } from '../components/shell/AccountantRail';
import { MORE_LINKS, RAIL_LINKS, TOP_LINKS, type AccountantLink } from '../components/shell/accountantNav';
import scene from './art/acc-scene-wide.webp';
import tileArt from './art/acc-class-tile.webp';
import logoArt from './art/acc-logo.webp';
import mountainArt from './art/acc-mountain.webp';
import branchArt from './art/acc-branch.webp';
import treesLeftArt from './art/acc-trees-left.webp';
import treesRightArt from './art/acc-trees-right.webp';
import cardFeesArt from './art/acc-card-fees.webp';
import cardFeeArt from './art/acc-card-fee.webp';
import cardDefArt from './art/acc-card-def.webp';
import cardMoneyArt from './art/acc-card-money.webp';
import cardRailArt from './art/acc-card-rail.webp';
import './winterHome.css';

/*
 * The accountant's laptop home in winter, drawn from the design picture.
 *
 * Sizes are the picture's own pixels (it is 1108 x 625). The page is scaled so the picture's height
 * (or its width, on a tall window) fills the window, and the space left over goes to the cards:
 * they stretch to the window's edges instead of the picture sitting in the middle like a photo.
 * The frosted cards are pieces of the picture that keep their corners and stretch in the middle;
 * the scenery is the picture without its cards, widened by reflection. The pine branch and the corner
 * trees are cut out of it and sway in the breeze (WindySnow), with light snow falling over everything.
 * The fee logic is the same as the normal home (useFeeBill, the same API calls).
 */
const W = 1108;
const H = 625;
const LOW = 70;
const NAVY = '#0a1838';
/** The widened scenery: the picture less a 3px rim each side, plus 320px reflected on each side. */
const SCENE_W = 1742;

interface Stage { s: number; ex: number; ey: number; lw: number; lh: number }

function useStage(): Stage {
  const get = (): Stage => {
    const s = Math.min(window.innerWidth / W, window.innerHeight / H);
    const lw = window.innerWidth / s;
    const lh = window.innerHeight / s;
    return { s, lw, lh, ex: lw - W, ey: lh - H };
  };
  const [stage, setStage] = useState(get);
  useEffect(() => {
    const on = () => setStage(get());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return stage;
}

/** A card's place on the page. */
interface Box { x: number; y: number; w: number; h: number }
const place = (b: Box): CSSProperties => ({ position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h });

/** Text placed in its parent. `r` puts its right edge that far from the parent's right edge; `center` centres it on x. */
function Txt({ x, r, y, size, weight = 500, color = NAVY, max, ls, children, style, center }: {
  x?: number; r?: number; y: number; size: number; weight?: number; color?: string; max?: number; ls?: number;
  children: ReactNode; style?: CSSProperties; center?: boolean;
}) {
  return (
    <span className="absolute leading-none whitespace-nowrap pointer-events-none"
      style={{
        ...(r !== undefined ? { right: r } : { left: x }), top: y, fontSize: size, fontWeight: weight, color, letterSpacing: ls,
        ...(max ? { maxWidth: max, overflow: 'hidden', textOverflow: 'ellipsis' } : null),
        ...(center ? { transform: 'translateX(-50%)' } : null), ...style,
      }}>
      {children}
    </span>
  );
}

const Ic = ({ icon: I, x, y, size, color = NAVY, sw = 2 }: { icon: LucideIcon; x: number; y: number; size: number; color?: string; sw?: number }) => (
  <I aria-hidden="true" strokeWidth={sw} className="absolute pointer-events-none" style={{ left: x, top: y, width: size, height: size, color }} />
);

/** A button over a spot of the page. */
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
function Native({ x, y, w, h, s, children, className, ...rest }: {
  x: number; y: number; w: number; h: number; s: number; children: ReactNode; className?: string; [k: `data-${string}`]: unknown;
}) {
  return (
    <div className="absolute" style={{ left: x, top: y, width: w, height: h }} {...rest}>
      <div className={cn('relative', className)} style={{ zoom: 1 / s, width: w * s, height: h * s }}>{children}</div>
    </div>
  );
}

/** Frosted card cut from the picture: corners kept, middle stretched to the card's size. */
function Glass({ art, box, m = 9, slice = 34 }: { art: string; box: Box; m?: number; slice?: number }) {
  return (
    <span aria-hidden="true" className="absolute pointer-events-none"
      style={{
        left: box.x - m, top: box.y - m, width: box.w + 2 * m, height: box.h + 2 * m,
        borderStyle: 'solid', borderWidth: slice, borderImage: `url(${art}) ${slice} fill / ${slice}px stretch`,
      }} />
  );
}

/** Two-way switch: a pale track with the chosen side raised. */
function Switch<T extends string>({ box, value, options, onChange, tone, radius }: {
  box: Box; value: T; tone: 'blue' | 'rose' | 'mint' | 'sky'; radius?: number; onChange: (v: T) => void;
  options: { value: T; label: string; icon?: LucideIcon; size: number; color: string; grow?: number }[];
}) {
  const r = radius ?? box.h / 2;
  return (
    <div role="tablist" className={cn('wg-track absolute flex', `wg-track-${tone}`)} style={{ ...place(box), borderRadius: r, padding: 1 }}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={cn('wg-seg relative h-full flex items-center justify-center gap-[7px] cursor-pointer whitespace-nowrap', value === o.value && `wg-seg-on wg-on-${tone}`)}
          style={{ flex: o.grow ?? 1, borderRadius: r, fontSize: o.size, fontWeight: 600, color: o.color }}>
          {o.icon && <o.icon aria-hidden="true" strokeWidth={2} style={{ width: o.size * 1.5, height: o.size * 1.5 }} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

function greeting(): string {
  const hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

/** Rail shortcuts in the picture, top to bottom. */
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

/** Where each card goes. Extra width goes mostly to the fees-by-class card; extra height mostly to the top row. */
function layout({ ex, ey }: Stage) {
  const topH = 296 + ey * 0.6;
  const botY = 411 + ey * 0.6;
  const botH = 163 + ey * 0.4;
  const split = 767 + ex * 0.75;
  const defR = 485 + ex * 0.42;
  const monR = 823 + ex * 0.72;
  return {
    rail: { x: 9, y: 94, w: 82, h: 479 + ey },
    fees: { x: 101, y: 105, w: split - 101, h: topH },
    fee: { x: split + 10, y: 105, w: 1103 + ex - (split + 10), h: topH },
    def: { x: 101, y: botY, w: defR - 101, h: botH },
    money: { x: defR + 8, y: botY, w: monR - (defR + 8), h: botH },
    rec: { x: monR + 8, y: botY, w: 1103 + ex - (monR + 8), h: botH },
  };
}

export function WinterAccountantHome() {
  const stage = useStage();
  const { s, ex, ey, lw, lh } = stage;
  const L = layout(stage);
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
    { x: 106, w: 58, tx: 120.6, size: 10.18 }, { x: 172, w: 40, tx: 179.6, size: 10.21 },
    { x: 224, w: 52, tx: 231.6, size: 9.63 }, { x: 291, w: 61, tx: 298.6, size: 10.49 },
    { x: 367, w: 54, tx: 375, size: 10.38 }, { x: 435, w: 54, tx: 442.6, size: 10.55 },
  ];
  const R = ex; // the right-hand header items keep their distance from the right edge
  const sceneW = Math.max(SCENE_W, lw);

  return (
    <div className="wh-root fixed inset-0 z-30 overflow-hidden bg-[#d4e7fb]">
      <div className="absolute left-0 top-0" style={{ width: lw, height: lh, zoom: s }}>
        {/* Scenery: the picture without its cards, widened by reflection; its middle band stretches on tall windows. */}
        <span aria-hidden="true" className="absolute top-0 pointer-events-none"
          style={{
            left: (lw - sceneW) / 2, width: sceneW, height: lh, borderStyle: 'solid', borderWidth: '100px 0 60px 0',
            borderImage: `url(${scene}) 100 0 60 0 fill / 100px 0 60px 0 stretch`,
          }} />

        {/* ── Top bar ── */}
        <Hit x={102} y={6} w={44} h={38} r={10} label="Home" onClick={() => navigate('/accountant')}>
          <img src={logoArt} alt="" className="absolute pointer-events-none" style={{ left: 3, top: 2, width: 37, height: 34 }} />
        </Hit>
        <span aria-hidden="true" className="absolute" style={{ left: 149.3, top: 11, width: 1.5, height: 29, background: '#3a5179', borderRadius: 1 }} />
        <Txt x={159.4} y={10.9} size={13.47} weight={700} color="#03133f">FNIC SCHOOL</Txt>
        <Txt x={159.5} y={28} size={9.77} color="#2d4265">My Campus</Txt>
        <span aria-hidden="true" className="wg-navtrack absolute" style={{ left: 100, top: 60, width: 395, height: 36, borderRadius: 18 }} />
        <nav aria-label="Main">
          {TOP_LINKS.map((l, i) => {
            const sp = NAV_SPOTS[i];
            return (
              <Hit key={l.path} x={sp.x} y={64} w={sp.w} h={28} r={14} label={l.label} onClick={() => navigate(l.path)} className={i === 0 ? 'wg-navy' : undefined}>
                <Txt x={sp.tx - sp.x} y={7.8} size={sp.size} weight={600} color={i === 0 ? '#e3f4ff' : '#16284d'}>{l.label}</Txt>
              </Hit>
            );
          })}
        </nav>
        {[905, 946, 988].map((x) => <span key={x} aria-hidden="true" className="wg-circle absolute" style={{ left: x + R, top: 13, width: 32, height: 32, borderRadius: 16 }} />)}
        <Hit x={905 + R} y={13} w={32} h={32} label="Search a student" onClick={() => searchRef.current?.focus()}>
          <Ic icon={Search} x={7.6} y={8.6} size={16.8} color="#172544" />
        </Hit>
        <Ic icon={Bell} x={954.8 + R} y={23.4} size={14.2} color="#182647" />
        <Native x={946 + R} y={13} w={32} h={32} s={s} className="wh-bell z-40">
          <NotificationBell />
        </Native>
        <Hit x={988 + R} y={13} w={32} h={32} label="All apps" onClick={() => setLauncher((v) => !v)}>
          <Ic icon={Grip} x={9} y={9} size={16} color="#0c173a" />
        </Hit>
        <span aria-hidden="true" className="wg-circle absolute" style={{ left: 1036 + R, top: 14, width: 58, height: 32, borderRadius: 16 }} />
        <span aria-hidden="true" className="wg-avatar absolute flex items-center justify-center font-semibold"
          style={{ left: 1037 + R, top: 15, width: 30, height: 30, borderRadius: 15, fontSize: 9.47, color: '#e7eeff' }}>{initials}</span>
        <Ic icon={ChevronDown} x={1071.9 + R} y={23} size={15} color="#091936" />
        <Native x={1036 + R} y={14} w={58} h={32} s={s} className="z-40" data-profile-menu>
          <button type="button" aria-label="Open account menu" aria-expanded={menu === 'profile'}
            onClick={() => setMenu((m) => (m === 'profile' ? null : 'profile'))}
            className="wh-hit absolute inset-0 rounded-full" />
          {menu === 'profile' && (
            <ProfileMenu displayName={user ? `${user.firstName} ${user.lastName}` : ''} roleLabel="Accountant" showSettings={false}
              onPickAvatar={() => setAvatarPicker(true)} onClose={() => setMenu(null)} />
          )}
        </Native>

        {/* ── Left rail ── */}
        <Glass art={cardRailArt} box={L.rail} slice={30} />
        <span aria-hidden="true" className="wg-rail-on absolute" style={{ left: 14, top: 124, width: 74, height: 42, borderRadius: 12 }} />
        <nav aria-label="Accounts">
          {railShown.map((l) => {
            const sp = RAIL_SPOTS[l.label];
            const on = l.label === 'Collect fee';
            return (
              <Hit key={l.label} x={14} y={sp.hy} w={74} h={on ? 42 : 44} r={12} label={l.label} onClick={() => run(l)}>
                <Ic icon={sp.icon} x={sp.ix - 14} y={sp.iy - sp.hy} size={sp.is} color="#0e1a3e" />
                <Txt x={sp.lx - 14} y={sp.ly - sp.hy} size={9.7} weight={on ? 700 : 600} color={on ? '#021a40' : '#232f4f'}>{l.label}</Txt>
              </Hit>
            );
          })}
          <div data-rail-menu className="absolute z-40" style={{ left: 14, top: 516 + ey, width: 74, height: 42 }}>
            <Hit x={0} y={0} w={74} h={42} r={12} label="More" onClick={() => setMenu((m) => (m ? null : 'more'))}>
              <Ic icon={ChevronDown} x={26.6} y={3} size={21} color="#131e39" />
              <Txt x={25.5} y={25} size={9.58} weight={600} color="#303b56">More</Txt>
            </Hit>
            {menu && menu !== 'profile' && (
              <Native x={0} y={0} w={74} h={42} s={s}>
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

        {/* ── Cards ── */}
        <Glass art={cardFeesArt} box={L.fees} />
        <Glass art={cardFeeArt} box={L.fee} />
        <Glass art={cardDefArt} box={L.def} />
        <Glass art={cardMoneyArt} box={L.money} />
        <Glass art={cardFeeArt} box={L.rec} />
        {home ? (
          <>
            <FeesCard box={L.fees} home={home} />
            <FeeCard box={L.fee} home={home} student={student ?? null} onPick={setStudent} searchRef={searchRef} s={s} />
            <DefaultersCard box={L.def} home={home} onOpen={setStudent} />
            <MoneyCard box={L.money} home={home} />
            <ReceiptsCard box={L.rec} home={home} receipts={receipts} />
          </>
        ) : error ? (
          <div className="absolute flex flex-col items-center justify-center gap-3 text-center" style={place(L.fees)}>
            <p style={{ fontSize: 13, color: NAVY }}>Could not load your accounts page. {error.message}</p>
            <button type="button" onClick={() => void refetch()} className="wg-main h-8 px-5 rounded-full text-white text-[12px] font-semibold cursor-pointer">Try again</button>
          </div>
        ) : (
          <Loader2 aria-label="Loading" className="absolute animate-spin text-[#1a477a]" style={{ left: L.fees.x + L.fees.w / 2 - 14, top: 240, width: 28, height: 28 }} />
        )}

        {/* ── Scenery in front: the branch over the top-left corner, trees in the bottom corners. They sway in the breeze. ── */}
        <span aria-hidden="true" data-pw-branch className="absolute pointer-events-none" style={{ left: 0, top: 0, width: 96, height: 80, transformOrigin: '0 0', willChange: 'transform' }}>
          <img src={branchArt} alt="" draggable={false} className="block w-full h-full" />
        </span>
        <span aria-hidden="true" data-pw-sway="0.7" data-pw-phase="1.2" className="absolute pointer-events-none"
          style={{ left: 0, top: 532 + ey, width: 104, height: 86, transformOrigin: '50% 100%', willChange: 'transform' }}>
          <img src={treesLeftArt} alt="" draggable={false} className="block w-full h-full" />
        </span>
        <span aria-hidden="true" data-pw-sway="0.8" data-pw-phase="2.7" className="absolute pointer-events-none"
          style={{ left: 994 + ex, top: 486 + ey, width: 114, height: 128, transformOrigin: '60% 100%', willChange: 'transform' }}>
          <img src={treesRightArt} alt="" draggable={false} className="block w-full h-full" />
        </span>
      </div>

      <WindySnow density={0.45} windScale={0.55} />
      {/* These open fixed to the window, so they live outside the scaled page. */}
      <AppLauncherModal isOpen={launcher} onClose={() => setLauncher(false)} />
      {concession && <ConcessionDialog onClose={() => setConcession(false)} />}
      <AvatarPickerModal open={avatarPicker} onClose={() => setAvatarPicker(false)} />
    </div>
  );
}

/* ───────────────────────── Fees by class ─────────────────────────
   Positions are the picture's less the card's corner (101, 105). Things on the right keep their distance
   from the card's right edge (the picture's card is 666 wide); the bottom strip keeps its distance from the bottom (296 high). */

function FeesCard({ box, home }: { box: Box; home: AccountantHomeData }) {
  const { fees, today, monthEnd } = home;
  const [chosen, setChosen] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const { mutate: remind, isPending } = useSendFeeReminders();
  const rx = (x: number) => box.w - (666 - x);
  const by = (y: number) => box.h - (296 - y);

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
  const rowW = rx(654) - 23;
  const tileH = by(229) - 117;
  const tileW = n ? Math.min(150, (rowW - gap * (n - 1)) / n) : 0;
  const labelSize = Math.min(17.5, tileW / 2.6);
  const day = `${todayDate.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Asia/Kolkata' })}, ${todayDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}`;

  return (
    <section aria-label="Fees by class" style={place(box)}>
      <img src={mountainArt} alt="" aria-hidden="true" className="absolute pointer-events-none" style={{ left: 185 + (box.w - 666) * 0.35, top: 41, width: 228, height: 68 }} />
      <span aria-hidden="true" className="wg-circle absolute" style={{ left: 15, top: 15, width: 39, height: 39, borderRadius: 20 }} />
      <Ic icon={ImageIcon} x={24.3} y={24.3} size={20.4} color="#0c1e46" />
      <h1><Txt x={62.4} y={20.9} size={23.79} weight={700} color="#031135">{greeting()}</Txt></h1>
      <Txt x={63} y={52.8} size={11.66} color="#223860">{day}</Txt>

      <span aria-hidden="true" className="wg-chip absolute" style={{ left: rx(344), top: 17, width: 133, height: 55, borderRadius: 13 }}>
        <Ic icon={Layers} x={12.1} y={17.1} size={20.7} color="#255a48" />
        <Txt x={43} y={11.2} size={10.54} color="#2a4d49">Collected, {fees.percent}%</Txt>
        <Txt x={43} y={24.6} size={20.7} weight={700} ls={-0.29} color="#041137" max={86}>{inr(fees.collected)}</Txt>
      </span>
      <span aria-hidden="true" className="wg-navy absolute" style={{ left: rx(488), top: 17, width: 162, height: 55, borderRadius: 13 }}>
        <Ic icon={Layers} x={13} y={16} size={24} color="#e6f7ff" />
        <Txt x={45.5} y={12.2} size={10.58} color="#c9e4ff" max={112}>Pending, {plural(fees.pendingStudents, 'student', 'students')}</Txt>
        <Txt x={46} y={26.6} size={17.6} weight={700} ls={0.43} color="#f0fbff" max={112}>{inr(fees.pending)}</Txt>
      </span>
      <span className="sr-only">Collected {inr(fees.collected)}, {fees.percent}%. Pending {inr(fees.pending)} from {plural(fees.pendingStudents, 'student', 'students')}.</span>

      <h2><Txt x={21.4} y={85.2} size={15} weight={700} color="#00113a">{month} Fees by class</Txt></h2>
      <span aria-hidden="true" className="absolute" style={{ left: rx(453), top: 89, width: 10, height: 10, borderRadius: 2.5, background: '#6c61d9' }} />
      <Txt x={rx(468)} y={89.2} size={10.56} color="#1e3255">Students paid</Txt>
      <span aria-hidden="true" className="absolute" style={{ left: rx(554), top: 89, width: 10, height: 10, borderRadius: 2.5, background: '#f39a2a' }} />
      <Txt x={rx(568.5)} y={88.9} size={10.79} color="#1d345a">Under {LOW}% paid</Txt>

      {n === 0 ? (
        <Txt x={box.w / 2} y={165} size={12} color="#223860" center>No fees are due in {month}. Add them from Fee plans.</Txt>
      ) : (
        <div className="absolute flex justify-center" style={{ left: 23, top: 117, width: rowW, height: tileH, gap }}>
          {fees.classes.map((c) => {
            const percent = c.total ? (c.paid / c.total) * 100 : 0;
            return (
              <button key={c.key} type="button" onClick={() => setChosen(c.key)} aria-pressed={shown?.key === c.key}
                aria-label={`Class ${c.label}: ${c.paid} of ${c.total} have paid`} title={`${c.paid} of ${c.total} have paid`}
                className={cn('wh-tile relative shrink-0 overflow-hidden cursor-pointer', chosen === c.key && 'wh-tile-on')}
                style={{ width: tileW, height: tileH, borderRadius: 12, backgroundImage: `url(${tileArt})` }}>
                {c.paid > 0 && (
                  <span className="wh-bar absolute inset-x-0 bottom-0" data-low={percent < LOW || undefined}
                    style={{ height: Math.max(30, (percent / 100) * tileH), borderRadius: 11 }} />
                )}
                <span className="absolute inset-x-0 text-center leading-none font-bold whitespace-nowrap" style={{ top: 9.6, fontSize: labelSize, color: '#030d31' }}>{c.label}</span>
                <span className="absolute left-1/2 -translate-x-1/2 flex items-center justify-center font-semibold tabular-nums"
                  style={{ bottom: 8, minWidth: Math.min(33, tileW - 6), height: 19, padding: '0 4px', borderRadius: 10, background: '#262d3d', color: '#eef5fc', fontSize: 11.25 }}>
                  {c.paid}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <span aria-hidden="true" className="wg-strip absolute" style={{ left: 15, top: by(243), width: rx(655) - 15, height: 40, borderRadius: 20 }} />
      <Ic icon={Info} x={31.3} y={by(254.3)} size={16.4} color="#1e2d4b" />
      <Txt x={56.5} y={by(256)} size={12.06} color="#192444" max={rx(470) - 56.5}>
        {shown && unpaid > 0 ? (
          <>{shown.key === most?.key && 'Most pending. '}<b style={{ fontWeight: 700 }}>Class {shown.label}:</b> {shown.paid} of {shown.total} have paid. {inr(shown.pendingAmount)} is pending.</>
        ) : shown ? <><b style={{ fontWeight: 700 }}>Class {shown.label}:</b> everyone has paid.</> : `Every class has paid for ${month}.`}
      </Txt>
      <Hit x={rx(477)} y={by(248)} w={174} h={30} label={unpaid ? `Remind ${plural(unpaid, 'parent', 'parents')} on WhatsApp` : 'Nobody to remind'}
        disabled={!shown || unpaid === 0 || isPending} className="wg-green"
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

/* ───────────────────────── Collect fee / pay a vendor ─────────────────────────
   Card corner in the picture: (777, 105), 326 x 296. */

function FeeCard({ box, home, student, onPick, searchRef, s }: {
  box: Box; home: AccountantHomeData; student: InvoiceStudent | null; onPick: (st: InvoiceStudent | null) => void;
  searchRef: RefObject<HTMLInputElement>; s: number;
}) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'fee' | 'vendor'>('fee');
  useEffect(() => { if (student) setTab('fee'); }, [student]);
  const rx = (x: number) => box.w - (326 - x);
  const by = (y: number) => box.h - (296 - y);

  return (
    <section aria-label="Collect fee" style={place(box)}>
      <Switch box={{ x: 17, y: 17, w: rx(230) - 17, h: 31 }} value={tab} onChange={setTab} tone="blue"
        options={[{ value: 'fee', label: 'Collect fee', size: 11.15, color: '#001039' }, { value: 'vendor', label: 'Pay a vendor', size: 10.62, color: '#122040' }]} />
      <span aria-hidden="true" className="wg-circle absolute" style={{ left: rx(242), top: 17, width: 32, height: 32, borderRadius: 16 }} />
      <Hit x={rx(242)} y={17} w={32} h={32} label="Open the full fee collection page" onClick={() => navigate('/accountant/collect-fee')}>
        <Ic icon={Copy} x={8.4} y={8.4} size={15.3} color="#151f43" />
      </Hit>
      <span aria-hidden="true" className="wg-circle absolute" style={{ left: rx(279), top: 17, width: 32, height: 32, borderRadius: 16 }} />
      <Hit x={rx(279)} y={17} w={32} h={32} label="Clear this student" onClick={() => onPick(null)}>
        <Ic icon={X} x={7.4} y={7.4} size={17.2} color="#0e193c" />
      </Hit>

      {tab === 'fee' ? (
        <>
          <span aria-hidden="true" className="wg-strip absolute" style={{ left: 15, top: 56, width: rx(311) - 15, height: 32, borderRadius: 16 }} />
          <Picker inputRef={searchRef} width={rx(311) - 15} onPick={(st) => onPick({ studentId: st._id, name: st.fullName, classLabel: `${st.class} ${st.section}`.trim() })} />
          <span aria-hidden="true" className="wg-bill absolute" style={{ left: 15, top: 96, width: rx(311) - 15, height: by(232) - 96, borderRadius: 14 }} />
          <span aria-hidden="true" className="absolute" style={{ left: 30, top: by(201), width: rx(296) - 30, borderTop: '1.2px dashed #a9b9cf' }} />
          {student
            ? <Bill key={student.studentId} rx={rx} by={by} w={box.w} student={student} monthEnd={home.monthEnd} onNext={() => { onPick(null); searchRef.current?.focus(); }} />
            : (
              <>
                <Txt x={box.w / 2} y={(96 + by(201)) / 2 - 6} size={11} color="#3a4a68" center>Search a student to collect their fee.</Txt>
                <span aria-hidden="true" className="wg-main absolute" style={{ left: 147, top: by(245), width: rx(312) - 147, height: 32, borderRadius: 16, opacity: 0.85 }} />
                <Txt x={(147 + rx(312)) / 2} y={by(255.2)} size={10.66} weight={600} color="#e0f1ff" center>Search a student first</Txt>
              </>
            )}
        </>
      ) : (
        <div className="wh-vendor absolute rounded-[14px]" style={{ left: 13, top: 53, width: box.w - 26, height: box.h - 66 }}>
          <Native x={4} y={4} w={box.w - 34} h={box.h - 74} s={s} className="flex flex-col gap-2.5">
            <PayVendorPanel today={home.today} />
          </Native>
        </div>
      )}
    </section>
  );
}

function Picker({ inputRef, onPick, width }: { inputRef: RefObject<HTMLInputElement>; onPick: (st: Student) => void; width: number }) {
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
  const pick = (st: Student) => { onPick(st); setText(''); setQuery(''); setOpen(false); };

  return (
    <div ref={boxRef}>
      <Ic icon={Search} x={25.7} y={64.7} size={15.6} color="#262e4b" />
      <input ref={inputRef} value={text} placeholder="Search student or class" aria-label="Search student or class"
        role="combobox" aria-expanded={active} aria-controls="wh-picker"
        onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(c + 1, rows.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
          if (e.key === 'Enter' && rows[cursor]) { e.preventDefault(); pick(rows[cursor]); }
        }}
        className="wh-input absolute" style={{ left: 53, top: 62, width: width - 60, height: 20, fontSize: 10.92 }} />
      {active && waiting && <Loader2 className="absolute animate-spin text-[#262e4b]" style={{ left: width - 2, top: 66, width: 12, height: 12 }} />}
      {active && !waiting && (
        <div id="wh-picker" role="listbox" className="wh-drop absolute z-20" style={{ left: 15, top: 91, width, maxHeight: 170 }}>
          {rows.map((st, i) => (
            <button key={st._id} type="button" role="option" aria-selected={i === cursor} onClick={() => pick(st)} onMouseEnter={() => setCursor(i)}
              className={cn('w-full flex items-center justify-between gap-2 text-left cursor-pointer', i === cursor && 'bg-[#e3effd]')}
              style={{ height: 24, padding: '0 8px', borderRadius: 7 }}>
              <span className="truncate font-semibold" style={{ fontSize: 10.8, color: NAVY }}>{st.fullName}</span>
              <span className="shrink-0" style={{ fontSize: 9.8, color: '#55607a' }}>{st.class} {st.section}</span>
            </button>
          ))}
          {rows.length === 0 && <p style={{ padding: '6px 8px', fontSize: 10.5, color: '#55607a' }}>{isError ? 'Could not search just now. Try again.' : 'No student found.'}</p>}
        </div>
      )}
    </div>
  );
}

function Bill({ student, monthEnd, onNext, rx, by, w }: {
  student: InvoiceStudent; monthEnd: string; onNext: () => void; rx: (x: number) => number; by: (y: number) => number; w: number;
}) {
  const b = useFeeBill(student, monthEnd);
  const pendingTotal = b.dues.reduce((sum, r) => sum + r.balance, 0);
  const modeLabel = MODES.find((m) => m.value === b.mode)?.label ?? 'Cash';
  const mainX = 147;
  const mainW = rx(312) - mainX;
  const btnY = by(246);
  const listTop = 129;
  const listH = by(198) - listTop;
  const mid = (96 + by(201)) / 2;

  if (b.saved) {
    return (
      <>
        <Txt x={w / 2} y={mid - 40} size={11} weight={600} color="#13713f" center>Saved and sent to the printer</Txt>
        <Txt x={w / 2} y={mid - 20} size={24} weight={700} color="#050b2e" center>{inr(b.saved.total)}</Txt>
        <Txt x={w / 2} y={mid + 12} size={11} color="#273252" max={w - 60} center>{student.name}, {student.classLabel}</Txt>
        {b.saved.receipt && <Txt x={w / 2} y={mid + 30} size={10} color="#4e5461" max={w - 60} center>Receipt {b.saved.receipt}</Txt>}
        <Hit x={18} y={btnY} w={84} h={32} label="Print again" onClick={() => void b.reprint()} disabled={b.reprinting} className="wg-strip">
          <Txt x={42} y={10} size={10.5} weight={600} color="#121e3d" center>{b.reprinting ? 'Printing…' : 'Print again'}</Txt>
        </Hit>
        <Hit x={mainX} y={btnY} w={mainW} h={32} label="Next student" onClick={onNext} className="wg-main">
          <Txt x={mainW / 2} y={10.2} size={10.66} weight={600} color="#e0f1ff" center>Next student</Txt>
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
      <Txt x={26.5} y={106.5} size={12.03} weight={700} color="#09112e" max={w - 150}>{student.name}, {student.classLabel}</Txt>
      {pendingTotal > 0 && <Txt r={23} y={103.1} size={11.42} weight={600} color="#67272a">{inr(pendingTotal)} pending</Txt>}
      <span aria-hidden="true" className="absolute" style={{ left: 15, top: 127, width: rx(311) - 15, borderTop: '1px solid #d6e3f2' }} />

      {b.isLoading ? (
        <Loader2 className="absolute animate-spin text-[#1a477a]" style={{ left: w / 2 - 9, top: listTop + listH / 2 - 9, width: 18, height: 18 }} />
      ) : b.isError ? (
        <Txt x={w / 2} y={listTop + listH / 2 - 6} size={11} color="#3a4a68" center>Could not load this student&apos;s fees.</Txt>
      ) : b.nothingDue ? (
        <Txt x={w / 2} y={listTop + listH / 2 - 6} size={11} color="#3a4a68" center>Nothing is due till the end of this month.</Txt>
      ) : (
        <div className="wh-scroll absolute" style={{ left: 23, top: listTop, width: rx(308) - 23, height: listH }}>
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

      <Txt x={30} y={by(209.4)} size={13.17} weight={700} color="#070e33">Total</Txt>
      {b.needsRef && (
        <input value={b.refNumber} onChange={(e) => b.setRefNumber(e.target.value)} placeholder="Cheque / txn no." aria-label="Cheque, DD, card or challan number"
          className="absolute rounded-md bg-[#e7f0fc] outline-none focus:ring-1 focus:ring-[#2a6fd0]"
          style={{ left: 73, top: by(207), width: 110, height: 18, fontSize: 10, padding: '0 6px', color: '#09112e' }} />
      )}
      <Txt r={30} y={by(208.7)} size={16.25} weight={700} color="#050b2e">{inr(b.total)}</Txt>

      {b.nothingDue ? (
        <Hit x={mainX} y={btnY} w={mainW} h={32} label="Collect fee in advance" onClick={b.collectAdvance} className="wg-main">
          <Txt x={mainW / 2} y={10.2} size={10.66} weight={600} color="#e0f1ff" center>Collect fee in advance</Txt>
        </Hit>
      ) : (
        <>
          <span aria-hidden="true" className="wg-strip absolute" style={{ left: 18, top: btnY, width: 84, height: 32, borderRadius: 16 }} />
          <select value={b.mode} onChange={(e) => b.setMode(e.target.value as PaymentMode)} aria-label="How the parent paid"
            className="wh-select absolute" style={{ left: 18, top: btnY, width: 84, height: 32 }}>
            {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
          <Txt x={30} y={btnY + 8.9} size={11.5} weight={600} color="#121e3d" max={48}>{modeLabel}</Txt>
          <Ic icon={ChevronDown} x={79.9} y={btnY + 8} size={15} color="#0f1d3a" />
          <span aria-hidden="true" className="wg-circle absolute" style={{ left: 109, top: btnY, width: 32, height: 32, borderRadius: 16 }} />
          <Hit x={109} y={btnY} w={32} h={32} label="Print a bill only. Nothing is marked as paid." onClick={b.bill}
            disabled={b.billing || b.saving || b.chosen.length === 0}>
            {b.billing ? <Loader2 className="absolute animate-spin" style={{ left: 8.4, top: 8.4, width: 15, height: 15, color: '#1c2648' }} />
              : <Ic icon={FileText} x={8.1} y={8.4} size={15.3} color="#1c2648" />}
          </Hit>
          <Hit x={mainX} y={btnY} w={mainW} h={32} label={b.chosen.length ? 'Save and print the receipt' : 'Tick the months paid'}
            onClick={() => void b.save()} disabled={b.saving || b.isLoading || b.isError || b.chosen.length === 0} className="wg-main">
            <span className="absolute inset-0 flex items-center justify-center gap-[10px] pointer-events-none" style={{ fontSize: 10.66, fontWeight: 600, color: '#e0f1ff' }}>
              {b.saving ? <Loader2 className="animate-spin" style={{ width: 15, height: 15, color: '#d7eeff' }} /> : <Printer aria-hidden="true" strokeWidth={2} style={{ width: 15.3, height: 15.3, color: '#d7eeff' }} />}
              {b.chosen.length ? 'Save & print' : 'Tick the months paid'}
            </span>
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

/* ───────────────────────── Defaulters ─────────────────────────
   Card corner in the picture: (101, 411), 384 x 163. */

function DefaultersCard({ box, home, onOpen }: { box: Box; home: AccountantHomeData; onOpen: (st: InvoiceStudent) => void }) {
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
  const rx = (x: number) => box.w - (384 - x);
  const by = (y: number) => box.h - (163 - y);
  const listW = rx(381) - 11;

  return (
    <section aria-label="Defaulters" style={place(box)}>
      <Ic icon={Users} x={14.9} y={16.8} size={26.4} color="#24294d" />
      <h2><Txt x={51.4} y={19.8} size={14.64} weight={700} color="#090e33">Defaulters</Txt></h2>
      <Txt x={52} y={38} size={9.69} color="#515065" max={rx(250) - 52}>
        {chosen.length ? `${plural(new Set(chosen.map((r) => r.familyKey)).size, 'family', 'families')} ticked, ${inr(chosen.reduce((sum, r) => sum + r.amount, 0))}`
          : `${plural(families, 'family', 'families')}, 2 months or more`}
      </Txt>
      <Switch box={{ x: rx(255), y: 16, w: 116, h: 27 }} value={tab} onChange={setTab} tone="rose" radius={13.5}
        options={[{ value: 'list', label: 'List', size: 10.35, color: '#1f2443', grow: 47 }, { value: 'message', label: 'Message', size: 10.06, color: '#292d43', grow: 69 }]} />

      {rows.length === 0 ? (
        <Txt x={box.w / 2} y={(55 + box.h) / 2 - 5} size={11} color="#515065" center>No family owes two months or more.</Txt>
      ) : tab === 'list' ? (
        <ul className="wh-scroll absolute" style={{ left: 11, top: 55, width: listW, height: by(153) - 55, paddingTop: 8 }}>
          {rows.map((r, i) => (
            <li key={r.studentId} className="relative" style={{ height: 29, borderTop: i ? '1px solid rgba(178,150,166,.32)' : undefined, marginRight: 13 }}>
              <Check checked={ticked.has(r.studentId) && r.hasPhone} disabled={!r.hasPhone} label={`Choose ${r.studentName}`}
                onChange={(on) => toggle(r.studentId, on)} style={{ position: 'absolute', left: 10, top: 6.5 }} />
              <span className="absolute flex items-center justify-center font-bold"
                style={{ left: 34, top: 5, minWidth: 37, height: 19, padding: '0 4px', borderRadius: 9, background: '#fdfdff', boxShadow: '0 1px 3px rgba(150,120,140,.18)', fontSize: 10, color: '#161d38' }}>
                {r.classLabel}
              </span>
              <button type="button" title="Show this student's bill" onClick={() => onOpen({ studentId: r.studentId, name: r.studentName, classLabel: r.classLabel })}
                className="absolute truncate text-left cursor-pointer hover:underline" style={{ left: 80.5, top: 8.6, width: Math.max(80, listW - 13 - 80.5 - 125), fontSize: 10.8, lineHeight: 1, fontWeight: 500, color: '#303554' }}>
                {r.studentName}
              </button>
              <span className="absolute whitespace-nowrap" style={{ right: 91, top: 8.8, fontSize: 10.9, lineHeight: 1, color: '#656169' }}>{r.hasPhone ? `${r.months} months` : 'No phone'}</span>
              <span className="absolute whitespace-nowrap tabular-nums" style={{ right: 12, top: 7.8, fontSize: 12.5, lineHeight: 1, fontWeight: 700, color: '#0f1231' }}>{inr(r.amount)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="absolute overflow-y-auto wh-scroll" style={{ left: 17, top: 57, width: rx(373) - 17, height: by(151) - 57 }}>
          <p style={{ fontSize: 9.6, color: '#515065' }}>Each parent gets this with their own child&apos;s name and amount.</p>
          <p className="mt-1 rounded-[10px] rounded-tl-[3px] bg-white/80" style={{ padding: '6px 9px', fontSize: 10.4, lineHeight: 1.45, color: '#161d38' }}>
            Dear Parent, this is a reminder that school fees of <b>{sample ? inr(sample.amount) : 'the amount'}</b> for{' '}
            <b>{sample?.studentName ?? 'your child'}</b> are pending. The due date is <b>{sample ? dayLabel(sample.oldestDue) : 'the due date'}</b>. Please pay at the school office. If you have already paid, please ignore this message.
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
          className="wg-green absolute flex items-center justify-center gap-1.5 font-semibold cursor-pointer"
          style={{ left: rx(229), top: by(125), width: 140, height: 25, borderRadius: 13, fontSize: 10.2, color: '#e8fff2' }}>
          {isPending ? 'Sending…' : armed ? `Tap again to send ${chosen.length}` : `Send ${chosen.length} on WhatsApp`}
        </button>
      )}
    </section>
  );
}

/* ───────────────────────── Money today ─────────────────────────
   Card corner in the picture: (493, 411), 330 x 163. */

function MoneyCard({ box, home }: { box: Box; home: AccountantHomeData }) {
  const navigate = useNavigate();
  const { money } = home;
  const [tab, setTab] = useState<'in' | 'out'>('in');
  const rx = (x: number) => box.w - (330 - x);
  const by = (y: number) => box.h - (163 - y);
  const area = { x: 12, y: 59, w: rx(318) - 12, h: by(141) - 59 };
  const tiles: { icon: LucideIcon | null; is: number; ic: string; label: string; lc: string; ls: number; value: number }[] = [
    { icon: Laptop, is: 25.4, ic: '#252e49', label: 'Online', lc: '#2d4060', ls: 10.9, value: money.online },
    { icon: Users, is: 20.4, ic: '#1a2848', label: 'At counter', lc: '#36564c', ls: 10.6, value: money.counter },
    { icon: ArrowDown, is: 27, ic: '#5a191b', label: 'Paid out', lc: '#6e3636', ls: 11, value: money.paidOut },
    { icon: null, is: 21.6, ic: '#1d3336', label: 'Cash box', lc: '#36594c', ls: 10.7, value: money.cashBox },
  ];
  const pad = Math.max(0, (area.h - 82) / 2);
  const tileW = (area.w - 24) / 4;

  return (
    <section aria-label="Money today" style={place(box)}>
      <Ic icon={Database} x={16.8} y={16.9} size={26.2} color="#0e273c" />
      <h2><Txt x={52.4} y={20.5} size={14.76} weight={700} color="#04132e">Money today</Txt></h2>
      <Switch box={{ x: rx(182), y: 17, w: 135, h: 27 }} value={tab} onChange={setTab} tone="mint" radius={13.5}
        options={[{ value: 'in', label: 'Came in', size: 11.64, color: '#1d2831', grow: 64 }, { value: 'out', label: 'Went out', size: 9.96, color: '#1d4737', grow: 71 }]} />

      {tab === 'in' ? (
        <div className="absolute flex" style={{ ...place(area), gap: 8 }}>
          {tiles.map((t) => {
            const v = inr(t.value);
            const size = Math.min(15, ((tileW - 16) / Math.max(4, v.length)) * 1.75);
            return (
              <button key={t.label} type="button" aria-label={`${t.label}: ${v}. Open receipts`} title="Open receipts" onClick={() => navigate('/accountant/receipts')}
                className="wg-tile relative flex-1 min-w-0 cursor-pointer" style={{ borderRadius: 12 }}>
                <span className="absolute left-1/2 -translate-x-1/2 pointer-events-none" style={{ top: pad + 7 + (27 - t.is) / 2, width: t.is, height: t.is, color: t.ic }}>
                  {t.icon ? <t.icon aria-hidden="true" strokeWidth={2} className="w-full h-full" /> : <CashBox />}
                </span>
                <Txt x={tileW / 2} y={pad + 39.2} size={t.ls} color={t.lc} center>{t.label}</Txt>
                <Txt x={tileW / 2} y={pad + 56.5} size={size} weight={700} color="#0b1336" center>{v}</Txt>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="wg-tile absolute" style={{ ...place(area), borderRadius: 12 }}>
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

const CashBox = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="w-full h-full" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="12" cy="12" r="2.2" /><path d="M7 7h.01M17 7h.01M7 17h.01M17 17h.01" />
  </svg>
);

/* ───────────────────────── Receipts to give / calendar ─────────────────────────
   Card corner in the picture: (831, 411), 272 x 163. */

function ReceiptsCard({ box, home, receipts }: { box: Box; home: AccountantHomeData; receipts: ReturnType<typeof usePrintReceipts> }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'receipts' | 'calendar'>('receipts');
  const rows = home.receiptsToGive;
  const { print, printing } = receipts;
  const rx = (x: number) => box.w - (272 - x);
  const by = (y: number) => box.h - (163 - y);
  const cx = box.w / 2;
  const listTop = 67;
  const listH = by(rows.length > 1 ? 129 : 152) - listTop;
  const midY = (box.h - 163) / 2;

  return (
    <section aria-label="Receipts to give" style={place(box)}>
      <Switch box={{ x: 14, y: 14, w: rx(259) - 14, h: 30 }} value={tab} onChange={setTab} tone="sky"
        options={[
          { value: 'receipts', label: 'Receipts to give', icon: ScrollText, size: 11.17, color: '#081839', grow: 141 },
          { value: 'calendar', label: 'Calendar', icon: CalendarDays, size: 10.51, color: '#202b4b', grow: 104 },
        ]} />

      {tab === 'receipts' ? (
        rows.length === 0 ? (
          <>
            <ScrollText aria-hidden="true" strokeWidth={1.5} className="absolute pointer-events-none" style={{ left: cx - 22, top: midY + 61, width: 44, height: 44, color: '#2f63b0' }} />
            <Txt x={cx} y={midY + 108.9} size={11.02} color="#2d3d59" center>No receipts left to give. Online</Txt>
            <Txt x={cx} y={midY + 124.9} size={11.16} color="#273855" center>payments from the last 7 days.</Txt>
          </>
        ) : (
          <>
            <Txt x={21} y={53} size={9.8} color="#16384a" max={box.w - 36}>{rows.length} paid online. Give each a printed receipt.</Txt>
            <ul className="wh-scroll absolute" style={{ left: 15, top: listTop, width: box.w - 26, height: listH }}>
              {rows.map((r) => {
                const key = r.paymentIds[0];
                return (
                  <li key={key} className="relative" style={{ height: 31, borderTop: '1px solid rgba(120,160,210,.3)', marginRight: 8 }}>
                    <span className="absolute truncate" style={{ left: 4, right: 60, top: 5, fontSize: 10.6, lineHeight: 1.1, fontWeight: 500, color: NAVY }}>{r.studentName}</span>
                    <span className="absolute truncate" style={{ left: 4, right: 60, top: 18, fontSize: 9, lineHeight: 1, color: '#16384a' }}>Class {r.classLabel}, {whenPaid(r.at, home.today)}</span>
                    <button type="button" onClick={() => void print(key, r.paymentIds, { toGive: true })} disabled={!!printing} aria-label={`Print receipt for ${r.studentName}`}
                      className="wg-main absolute flex items-center justify-center rounded-full text-white font-semibold cursor-pointer disabled:cursor-wait"
                      style={{ right: 2, top: 5, width: 50, height: 21, fontSize: 9.8 }}>
                      {printing === key ? <Loader2 className="animate-spin" style={{ width: 11, height: 11 }} /> : 'Print'}
                    </button>
                  </li>
                );
              })}
            </ul>
            {rows.length > 1 && (
              <button type="button" disabled={!!printing} onClick={() => void print('all', rows.flatMap((r) => r.paymentIds).slice(0, 200), { toGive: true })}
                className="wg-main absolute flex items-center justify-center gap-1.5 rounded-full text-white font-semibold cursor-pointer disabled:opacity-60"
                style={{ left: 15, top: by(132), width: box.w - 30, height: 22, fontSize: 10 }}>
                {printing === 'all' ? <Loader2 className="animate-spin" style={{ width: 11, height: 11 }} /> : <Printer style={{ width: 11, height: 11 }} />} Print all {rows.length}
              </button>
            )}
          </>
        )
      ) : <Coming box={box} today={home.today} onOpen={(path) => navigate(path)} />}
    </section>
  );
}

function Coming({ box, today, onOpen }: { box: Box; today: string; onOpen: (path: string) => void }) {
  const { data, isLoading, isError } = useUpcomingEvents({ limit: 12, days: 60 });
  const day = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' });
  if (isLoading) return <Loader2 className="absolute animate-spin text-[#1a477a]" style={{ left: box.w / 2 - 9, top: box.h / 2, width: 18, height: 18 }} />;
  if (isError || !data?.length) {
    return <Txt x={box.w / 2} y={box.h / 2 + 4} size={10.8} color="#2d3d59" center>{isError ? 'Could not load the calendar.' : 'Nothing on the calendar for 60 days.'}</Txt>;
  }
  return (
    <ul className="wh-scroll absolute" style={{ left: 15, top: 53, width: box.w - 26, height: box.h - 64 }}>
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
