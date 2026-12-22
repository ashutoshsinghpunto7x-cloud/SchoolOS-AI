import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, HelpCircle, Eye, EyeOff, GraduationCap, Loader2, Lock, ShieldCheck, User } from 'lucide-react';
import { SUPPORT_PHONE } from '@/lib/support';
import { WindySnow } from '@/features/principal/winter/WindySnow';
import scene from './winter-art/login-scene-full.webp';
import branchArt from './winter-art/login-branch.webp';
import treeLeftArt from './winter-art/login-tree-left.webp';
import treeMidArt from './winter-art/login-tree-mid.webp';
import pinesRightArt from './winter-art/login-pines-right.webp';

/**
 * Winter "My Campus" sign-in for laptops and desktops (Ops Centre flag `winter-login-page`).
 *
 * Positions below are in the design picture's own pixels (it is 1108 x 620). The picture fills the
 * whole window like a cover photo (a little of its edges is cut off on wide or tall windows, never
 * the sign-in card or the welcome text). The snowy scene and the frosted card come from the picture;
 * all text, icons and controls are drawn here. Light snow falls, and the pine branch and a few trees
 * sway in the breeze (WindySnow moves anything marked data-pw-sway / data-pw-branch).
 */
const W = 1108;
const H = 620;
const NAVY = '#0b1a36';

export interface WinterLoginProps {
  email: string;
  password: string;
  showPassword: boolean;
  rememberMe: boolean;
  error: string;
  isLoading: boolean;
  slowLoading: boolean;
  onEmail: (v: string) => void;
  onPassword: (v: string) => void;
  onToggleShow: () => void;
  onRemember: (v: boolean) => void;
  onSubmit: (e: FormEvent) => void;
}

/** Cover the window, but never so much that the card or the welcome text is cut off. */
function useStageScale() {
  const get = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    return Math.min(Math.max(w / W, h / H), w / 900, h / 480);
  };
  const [scale, setScale] = useState(get);
  useEffect(() => {
    const on = () => setScale(get());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return scale;
}

/** Text placed at a point on the stage. */
const Txt = ({ x, y, size, weight = 400, color = NAVY, ls, children, style }: {
  x: number; y: number; size: number; weight?: number; color?: string; ls?: number; children: ReactNode; style?: CSSProperties;
}) => (
  <span aria-hidden="true" className="absolute leading-none whitespace-nowrap pointer-events-none"
    style={{ left: x, top: y, fontSize: size, fontWeight: weight, color, letterSpacing: ls, ...style }}>
    {children}
  </span>
);

const iconAt = (x: number, y: number, size: number): CSSProperties => ({ position: 'absolute', left: x, top: y, width: size, height: size, color: NAVY });

/** Open book logo, as in the design. */
const BookMark = () => (
  <svg aria-hidden="true" viewBox="0 4 40 32" style={{ position: 'absolute', left: 159, top: 106, height: 30.7, width: 38.4, color: NAVY }}
    fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 9C15 6.2 8.5 6 3 7v24c5.5-1 12-.8 17 2 5-2.8 11.5-3 17-2V7c-5.5-1-12-.8-17 2z" />
    <path d="M20 9v24" /><path d="M1 10v24h16M39 10v24H23" />
    <path d="M8 13.5h7M8 18h7M8 22.5h7M25 13.5h7M25 18h7M25 22.5h7" />
  </svg>
);

export function WinterLogin(p: WinterLoginProps) {
  const scale = useStageScale();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const field = 'absolute h-[30px] bg-transparent border-0 outline-none p-0 font-[inherit] font-medium text-[12px] text-[#0b1a36] placeholder:text-[#5e7283] placeholder:opacity-100';

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#cfe0f5] font-['Google_Sans','DM_Sans',system-ui,sans-serif] [-webkit-font-smoothing:antialiased]">
      {/* Only seen on very wide or very tall windows, past the picture's edges: the same scene, blurred. */}
      <div aria-hidden="true" className="absolute inset-0 bg-cover bg-center blur-2xl scale-110 opacity-90" style={{ backgroundImage: `url(${scene})` }} />
      <h1 className="sr-only">MY CAMPUS — Sign In</h1>

      <form onSubmit={p.onSubmit} noValidate
        className="absolute left-1/2 top-1/2"
        style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${scale})`, backgroundImage: `url(${scene})`, backgroundSize: `${W}px ${H}px` }}>

        {/* On tall windows: the picture's own sky and snow, reflected, above and below it. */}
        <div aria-hidden="true" className="absolute left-0 pointer-events-none" style={{ top: -H, width: W, height: H, transform: 'scaleY(-1)', filter: 'blur(1.5px)', backgroundImage: `url(${scene})`, backgroundSize: `${W}px ${H}px` }} />
        <div aria-hidden="true" className="absolute left-0 pointer-events-none" style={{ top: H, width: W, height: H, transform: 'scaleY(-1)', filter: 'blur(1.5px)', backgroundImage: `url(${scene})`, backgroundSize: `${W}px ${H}px` }} />

        {/* Pieces of the picture that sway in the breeze; they pivot at their base, so only their tops move. */}
        <span aria-hidden="true" data-pw-branch className="absolute pointer-events-none" style={{ left: 0, top: 0, width: 372, height: 205, transformOrigin: '0 0', willChange: 'transform' }}>
          <img src={branchArt} alt="" draggable={false} className="block w-full h-full" />
        </span>
        <span aria-hidden="true" data-pw-sway="0.35" data-pw-phase="0.8" className="absolute pointer-events-none" style={{ left: 0, top: 196, width: 168, height: 316, transformOrigin: '50% 100%', willChange: 'transform' }}>
          <img src={treeLeftArt} alt="" draggable={false} className="block w-full h-full" />
        </span>
        <span aria-hidden="true" data-pw-sway="0.4" data-pw-phase="2.1" className="absolute pointer-events-none" style={{ left: 376, top: 352, width: 152, height: 176, transformOrigin: '50% 100%', willChange: 'transform' }}>
          <img src={treeMidArt} alt="" draggable={false} className="block w-full h-full" />
        </span>
        <span aria-hidden="true" data-pw-sway="0.45" data-pw-phase="3.4" className="absolute pointer-events-none" style={{ left: 1012, top: 232, width: 96, height: 284, transformOrigin: '60% 100%', willChange: 'transform' }}>
          <img src={pinesRightArt} alt="" draggable={false} className="block w-full h-full" />
        </span>

        {/* Left: school name and welcome */}
        <BookMark />
        <div aria-hidden="true" className="absolute" style={{ left: 207.5, top: 107, width: 1.6, height: 28, background: '#7d8aa0', borderRadius: 1 }} />
        <Txt x={217} y={110} size={21.3} weight={700} color="#0a112a">FNIC SCHOOL</Txt>
        <Txt x={150} y={169} size={53.8} weight={700} ls={-2} color="#061231">Welcome to</Txt>
        <Txt x={149} y={219} size={54.8} weight={700} ls={-2}
          style={{ background: 'linear-gradient(90deg,#2466c0,#3a83d8)', WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          My Campus
        </Txt>
        <Txt x={151} y={285} size={17.9} color="#3e5169">Your school community, all in one place.</Txt>
        <div aria-hidden="true" className="absolute" style={{ left: 152, top: 317, width: 43, height: 5, background: '#2a6fd0', borderRadius: 3 }} />

        {/* Card */}
        <GraduationCap aria-hidden="true" strokeWidth={1.9} style={iconAt(660, 105, 39.6)} />
        <Txt x={713} y={112} size={30.2} weight={700} ls={-1.7} color="#07122c">My Campus</Txt>
        <Txt x={641} y={155} size={15.4} color="#445775">Sign in to access your school portal</Txt>

        <label htmlFor="email" className="absolute leading-none whitespace-nowrap font-bold" style={{ left: 573, top: 211, fontSize: 13.3, color: '#1b233b' }}>Email or Username</label>
        <User aria-hidden="true" strokeWidth={1.9} style={iconAt(584, 241, 21.7)} />
        <input id="email" type="text" autoComplete="username" required value={p.email} onChange={(e) => p.onEmail(e.target.value)}
          placeholder="Enter your email or username" className={field} style={{ left: 614, top: 237, width: 330 }} />

        <label htmlFor="password" className="absolute leading-none whitespace-nowrap font-bold" style={{ left: 572, top: 288, fontSize: 13.4, color: '#1b1c3a' }}>Password</label>
        <Lock aria-hidden="true" strokeWidth={2} style={iconAt(585, 318, 20)} />
        <input id="password" type={p.showPassword ? 'text' : 'password'} autoComplete="current-password" required value={p.password}
          onChange={(e) => p.onPassword(e.target.value)} placeholder="Enter your password" className={field} style={{ left: 614, top: 314, width: 290 }} />
        <button type="button" onClick={p.onToggleShow} aria-label={p.showPassword ? 'Hide password' : 'Show password'}
          className="absolute flex items-center justify-center cursor-pointer rounded-md text-[#0b1a36] focus-visible:outline-2 focus-visible:outline-[#2a6fd0]"
          style={{ left: 913, top: 314, width: 30, height: 30 }}>
          {p.showPassword ? <Eye className="w-[17px] h-[17px]" strokeWidth={2} /> : <EyeOff className="w-[17px] h-[17px]" strokeWidth={2} />}
        </button>

        <label className="absolute flex items-center gap-[9px] cursor-pointer select-none font-semibold leading-none" style={{ left: 574, top: 374, fontSize: 12.3, color: '#0d2a38' }}>
          <input type="checkbox" checked={p.rememberMe} onChange={(e) => p.onRemember(e.target.checked)} className="peer sr-only" />
          <span aria-hidden="true" className="w-[17px] h-[17px] rounded-[3.5px] border-2 border-[#14305a] flex items-center justify-center peer-checked:bg-[#14305a] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#2a6fd0]">
            {p.rememberMe && <svg viewBox="0 0 24 24" className="w-[12px] h-[12px]" fill="none" stroke="white" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
          </span>
          Remember me
        </label>
        <Link to="/recover-account" className="absolute leading-none whitespace-nowrap font-semibold hover:underline" style={{ left: 838, top: 374, fontSize: 12.7, color: '#2160c4' }}>
          Forgot password?
        </Link>

        <button type="submit" disabled={p.isLoading} aria-label="Sign In"
          className="absolute rounded-[22px] flex items-center justify-center gap-[7px] font-semibold text-[#f4f9ff] cursor-pointer hover:bg-white/[.07] disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2a6fd0]"
          style={{ left: 567, top: 425, width: 390, height: 43, fontSize: 16.1, letterSpacing: 0.6 }}>
          {p.isLoading
            ? <><Loader2 className="w-4 h-4 animate-spin" />{p.slowLoading ? 'Waking up server…' : 'Signing in…'}</>
            : <>Sign In <ArrowRight className="w-[16px] h-[16px]" strokeWidth={2.4} /></>}
        </button>

        {/* One line under the button: the error, or the cold-start notice. */}
        {(p.error || p.slowLoading) && (
          <p role="alert" className="absolute text-center leading-tight font-medium" style={{ left: 567, top: 476, width: 390, fontSize: 11.5, color: p.error ? '#c62828' : '#8a5a00' }}>
            {p.error || 'Waking up server — this can take up to a minute on first connection today.'}
          </p>
        )}

        <a href={`tel:${SUPPORT_PHONE}`} className="absolute flex items-center gap-[6px] leading-none font-semibold hover:underline" style={{ left: 650, top: 511, fontSize: 11.1, color: '#14203b' }}>
          <HelpCircle aria-hidden="true" className="w-[17px] h-[17px] text-[#0b1a36]" strokeWidth={2} /> Help &amp; Support
        </a>
        <div aria-hidden="true" className="absolute" style={{ left: 776.5, top: 512, width: 1.4, height: 15, background: '#aebfd6' }} />
        <button type="button" onClick={() => setPrivacyOpen((v) => !v)} aria-expanded={privacyOpen}
          className="absolute flex items-center gap-[8px] leading-none font-semibold cursor-pointer hover:underline" style={{ left: 802, top: 511, fontSize: 11, color: '#1e3342' }}>
          <ShieldCheck aria-hidden="true" className="w-[17px] h-[17px] text-[#0b1a36]" strokeWidth={2} /> Privacy
        </button>
        {privacyOpen && (
          <div role="dialog" aria-label="Privacy" className="absolute rounded-[14px] bg-white/95 shadow-[0_10px_30px_rgba(27,42,78,.18)] p-3 leading-snug" style={{ left: 700, top: 440, width: 250, fontSize: 11.5, color: '#1b2a4e' }}>
            Your sign-in details are only used to open your school account. For questions about your data, contact the school office or support at {SUPPORT_PHONE}.
          </div>
        )}
      </form>
      <WindySnow density={0.4} windScale={0.5} />
    </div>
  );
}
