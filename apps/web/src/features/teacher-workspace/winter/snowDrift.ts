/**
 * Interactive snow for the teacher dashboard's winter theme.
 *
 * - Flakes fall and pile up on the top edge of dashboard cards and along the
 *   bottom of the scroll area (which sits on the mobile dock).
 * - Shaking the phone, wiggling the mouse fast or dragging the browser window
 *   knocks the snow off; fast swipes through a pile brush it away.
 * - Press and hold on snow (long-press on touch) to pack a snowball, flick to
 *   throw it; a quick tap throws one at the screen. Splats melt after a few seconds.
 * - A little snowplow comes by on its own when the snow gets deep and clears it.
 * - Still honours the old snowBus events (`tw-burst` sparkles, `tw-storm`).
 *
 * Everything is drawn on one pointer-transparent canvas; nothing here changes
 * the page's DOM except a cursor class on <html> and a short wobble animation.
 * Design prototype: docs/winter-update/schoolos-winter-snow.html
 */

export interface SnowDriftOptions {
  canvas: HTMLCanvasElement;
  /** Dashboard root — snow-holding surfaces are found inside it. */
  root: HTMLElement;
  /** The scroll container: piles are only shown inside it, and its bottom edge is the "ground". */
  viewport: HTMLElement;
}

/** Elements that collect snow. Nested matches are skipped (only the outermost holds snow). */
const SURFACES = '[data-snow], .tw-hero, .tw-frost, .tw-card';
const BUCKET = 3;          // px per height sample
const GRAVITY = 1500;
const MAX_BALL = 900;      // snowball volume cap
const HOLD_MS = 260;       // long-press before a touch grabs snow (so normal scrolling still works)

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

interface Flake { x: number; y: number; z: number; r: number; vy: number; ph: number; ps: number; amp: number; a: number; storm: boolean }
interface Chunk { x: number; y: number; vx: number; vy: number; vol: number; r: number; melt: boolean; life: number; from: Pile | null }
interface Spark { x: number; y: number; vx: number; vy: number; life: number; ch: string; sz: number; rot: number }
interface Decal {
  x: number; y: number; R: number; t: number;
  lobes: { x: number; y: number; r: number }[];
  drips: { dx: number; w: number; len: number; max: number; sp: number }[];
}
interface Ball {
  x: number; y: number; vx: number; vy: number; vol: number; r: number;
  held: boolean; spin: number; z: number; glass: boolean; t: number;
}
interface Hop { x0: number; y0: number; s0: number; s1: number; t: number; dur: number; arc: number; target: Pile | null; exit: { x: number; y: number } | null }

/** A pile of snow resting on an element's top edge (or on the ground). */
class Pile {
  h = new Float32Array(0);
  cap = new Float32Array(0);
  capSum = 1;
  left = 0;
  right = 0;
  top = 0;
  visible = false;
  private flip = false;

  constructor(readonly el: Element | null, readonly max: number, readonly ground = false) {}

  measure(W: number, groundY: number, clipTop: number, clipBottom: number) {
    if (this.ground || !this.el) {
      this.left = 0; this.right = W; this.top = groundY; this.visible = true;
    } else {
      const b = this.el.getBoundingClientRect();
      this.left = b.left; this.right = b.right; this.top = b.top;
      this.visible = b.width > 8 && b.top > clipTop + 2 && b.top < clipBottom - 4;
    }
    const n = Math.max(2, Math.ceil((this.right - this.left) / BUCKET) + 1);
    if (n !== this.h.length) this.resample(n);
  }

  private resample(n: number) {
    const old = this.h, m = old.length, nh = new Float32Array(n);
    if (m > 1) {
      for (let i = 0; i < n; i++) {
        const f = (i / (n - 1)) * (m - 1), a = Math.floor(f), b = Math.min(m - 1, a + 1);
        nh[i] = old[a] + (old[b] - old[a]) * (f - a);
      }
    }
    const cap = new Float32Array(n), ramp = this.max * 1.2 + 4;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const d = Math.min(i, n - 1 - i) * BUCKET;
      cap[i] = this.ground ? this.max : this.max * Math.min(1, 0.1 + d / ramp); // rounded ends
      if (nh[i] > cap[i]) nh[i] = cap[i];
      sum += cap[i];
    }
    this.h = nh; this.cap = cap; this.capSum = sum || 1;
  }

  seed(f: number) {
    const p1 = rand(0, 6), p2 = rand(0, 6);
    for (let i = 0; i < this.h.length; i++) {
      this.h[i] = this.cap[i] * f * (0.85 + 0.22 * Math.sin(i * 0.21 + p1) + 0.12 * Math.sin(i * 0.07 + p2));
    }
  }

  heightAt(x: number) {
    const i = Math.round((x - this.left) / BUCKET);
    return i < 0 || i >= this.h.length ? 0 : this.h[i];
  }

  add(x: number, vol: number, spread: number) {
    const h = this.h, cap = this.cap, n = h.length;
    if (n < 2 || vol <= 0) return;
    const c = (x - this.left) / BUCKET, s = Math.max(1, spread / BUCKET);
    const i0 = Math.max(0, Math.floor(c - 2 * s)), i1 = Math.min(n - 1, Math.ceil(c + 2 * s));
    let ws = 0;
    for (let i = i0; i <= i1; i++) ws += Math.exp(-((i - c) * (i - c)) / (2 * s * s));
    if (ws <= 0) return;
    for (let i = i0; i <= i1; i++) {
      const w = Math.exp(-((i - c) * (i - c)) / (2 * s * s)) / ws;
      h[i] = Math.min(cap[i], h[i] + vol * w);
    }
  }

  remove(x: number, rad: number, frac: number) {
    const h = this.h, n = h.length;
    const c = (x - this.left) / BUCKET, rb = rad / BUCKET;
    const i0 = Math.max(0, Math.floor(c - rb)), i1 = Math.min(n - 1, Math.ceil(c + rb));
    let got = 0;
    for (let i = i0; i <= i1; i++) {
      const w = 1 - Math.abs(i - c) / (rb + 1);
      if (w <= 0) continue;
      const t = h[i] * Math.min(1, frac * w);
      h[i] -= t; got += t;
    }
    return got;
  }

  total() { let s = 0; for (let i = 0; i < this.h.length; i++) s += this.h[i]; return s; }

  /** Angle of repose: steep steps slide sideways. */
  settle() {
    const h = this.h, cap = this.cap, n = h.length, R = 1.4, k = 0.3;
    this.flip = !this.flip;
    for (let j = 0; j < n - 1; j++) {
      const i = this.flip ? j : n - 2 - j;
      const d = h[i] - h[i + 1];
      if (d > R) { const t = (d - R) * k; h[i] -= t; h[i + 1] += t; }
      else if (d < -R) { const t = (-d - R) * k; h[i + 1] -= t; h[i] += t; }
    }
    for (let i = 0; i < n; i++) if (h[i] > cap[i]) h[i] = cap[i];
  }

  draw(ctx: CanvasRenderingContext2D) {
    const h = this.h, n = h.length;
    if (n < 2) return;
    let any = false;
    for (let i = 0; i < n; i += 3) if (h[i] > 0.6) { any = true; break; }
    if (!any) return;
    const L = this.left, T = this.top + (this.ground ? 0 : 1.5);
    ctx.beginPath();
    ctx.moveTo(L, T);
    let px = L, py = T - h[0];
    ctx.lineTo(px, py);
    for (let i = 1; i < n; i++) {
      const x = Math.min(this.right, L + i * BUCKET), y = T - h[i];
      ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
      px = x; py = y;
    }
    ctx.lineTo(px, py); ctx.lineTo(this.right, T); ctx.closePath();
    const g = ctx.createLinearGradient(0, T - this.max, 0, T);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, this.ground ? '#d5e3f3' : '#e2ecf8');
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(35,65,115,.22)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 1.5;
    ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(125,155,198,.5)'; ctx.lineWidth = 1; ctx.stroke();
  }
}

function makeSprite() {
  const SPR = 64, R = 22;
  const c = document.createElement('canvas');
  c.width = c.height = SPR;
  const s = c.getContext('2d');
  if (s) {
    const m = SPR / 2;
    const sh = s.createRadialGradient(m, m + 3, R * 0.6, m, m + 3, R + 9);
    sh.addColorStop(0, 'rgba(40,70,120,.30)'); sh.addColorStop(1, 'rgba(40,70,120,0)');
    s.fillStyle = sh; s.beginPath(); s.arc(m, m + 3, R + 9, 0, Math.PI * 2); s.fill();
    const g = s.createRadialGradient(m - 7, m - 8, 2, m, m, R);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.65, '#f7fbff'); g.addColorStop(1, '#d9e6f5');
    s.fillStyle = g; s.beginPath(); s.arc(m, m, R, 0, Math.PI * 2); s.fill();
    s.strokeStyle = 'rgba(120,150,195,.55)'; s.lineWidth = 1.6; s.stroke();
  }
  return { img: c, size: SPR, r: R };
}

function rrPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const CLEANER_LINES = ['Lots of snow! On it.', 'Snow cleaner coming through!', 'Let me tidy up.'];
const BONK_LINES = ['Hey!', 'Oof!', 'Not the cleaner!', 'I’m working here!'];

export class SnowDrift {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly root: HTMLElement;
  private readonly viewport: HTMLElement;
  private readonly sprite = makeSprite();
  private readonly coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  private readonly FLAKES: number;

  private W = 0;
  private H = 0;
  private clipTop = 0;
  private clipBottom = 0;
  private time = 0;
  private last = 0;
  private raf = 0;
  private autoCheck = 0;
  private startedAt = performance.now();
  private lastCleanAt = performance.now();
  private dirty = true;
  private observer: MutationObserver | null = null;

  private readonly piles = new Map<Element, Pile>();
  private readonly ground: Pile;
  private live: Pile[] = [];
  private flakes: Flake[] = [];
  private chunks: Chunk[] = [];
  private sparks: Spark[] = [];
  private decals: Decal[] = [];
  private ball: Ball | null = null;

  private wind = 0;
  private windKick = 0;
  private tilt = 0;
  private lastShake = 0;
  private wsx = window.screenX;
  private wsy = window.screenY;
  private lastAcc: { x: number; y: number; z: number } | null = null;
  private motionAsked = false;

  private readonly ptr = {
    x: -1, y: -1, hist: [] as { x: number; y: number; t: number }[], lastDir: 0, rev: [] as number[],
    downT: 0, downX: 0, downY: 0,
  };
  private pending: { x: number; y: number; t: number; timer: ReturnType<typeof setTimeout> } | null = null;
  private suppressClickUntil = 0;

  private readonly cleaner = {
    state: 'idle' as 'idle' | 'hop' | 'drive',
    x: 0, y: 0, s: 1, face: 1, route: [] as Pile[], pile: null as Pile | null,
    lx: 0, load: 0, hop: null as Hop | null, wheel: 0, bonk: 0, pause: 0, say: '', sayT: 0,
  };

  constructor(opts: SnowDriftOptions) {
    const ctx = opts.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas not available');
    this.canvas = opts.canvas;
    this.ctx = ctx;
    this.root = opts.root;
    this.viewport = opts.viewport;
    this.FLAKES = this.coarse ? 80 : 170;
    this.ground = new Pile(null, this.coarse ? 22 : 28, true);
  }

  start() {
    this.resize();
    this.measureClip();
    this.refreshPiles(true);
    this.ground.measure(this.W, this.clipBottom, this.clipTop, this.clipBottom);
    this.ground.seed(0.35);
    for (let i = 0; i < this.FLAKES; i++) this.flakes.push(this.makeFlake(true));

    window.addEventListener('resize', this.resize);
    window.addEventListener('pointerdown', this.onPointerDown, { passive: false });
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerCancel);
    window.addEventListener('touchmove', this.onTouchMove, { passive: false });
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('click', this.onClickCapture, true);
    window.addEventListener('devicemotion', this.onMotion);
    window.addEventListener('deviceorientation', this.onOrient);
    window.addEventListener('tw-burst', this.onBurst);
    window.addEventListener('tw-storm', this.onStorm);
    this.observer = new MutationObserver(() => { this.dirty = true; });
    this.observer.observe(this.root, { childList: true, subtree: true });

    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    if (this.pending) clearTimeout(this.pending.timer);
    this.observer?.disconnect();
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerCancel);
    window.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('click', this.onClickCapture, true);
    window.removeEventListener('devicemotion', this.onMotion);
    window.removeEventListener('deviceorientation', this.onOrient);
    window.removeEventListener('tw-burst', this.onBurst);
    window.removeEventListener('tw-storm', this.onStorm);
    document.documentElement.classList.remove('tw-snow-grab', 'tw-snow-grabbing');
  }

  // ── setup ────────────────────────────────────────────────────────────────

  private resize = () => {
    const dpr = Math.min(this.coarse ? 1.5 : 2, window.devicePixelRatio || 1);
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.canvas.style.width = `${this.W}px`;
    this.canvas.style.height = `${this.H}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  private measureClip() {
    const r = this.viewport.getBoundingClientRect();
    this.clipTop = Math.max(0, r.top);
    this.clipBottom = Math.min(this.H, r.bottom);
  }

  private refreshPiles(initial: boolean) {
    this.dirty = false;
    const els = Array.from(this.root.querySelectorAll(SURFACES)).filter((el) => {
      const outer = el.parentElement?.closest(SURFACES);
      return !outer || !this.root.contains(outer);
    });
    const seen = new Set<Element>(els);
    // Cards that render during the first few seconds (data loading) start already snowy.
    const seedNew = initial || performance.now() - this.startedAt < 4000;
    for (const el of els) {
      if (this.piles.has(el)) continue;
      const w = el.getBoundingClientRect().width;
      if (w < 40) continue;
      const p = new Pile(el, clamp(w / 18, 8, 18));
      p.measure(this.W, this.clipBottom, this.clipTop, this.clipBottom);
      if (seedNew) p.seed(0.55);
      this.piles.set(el, p);
    }
    for (const [el, p] of this.piles) {
      if (!seen.has(el) || !el.isConnected) {
        if (p.visible) this.knock(p, 1, 0.45, 0); // its snow tumbles down
        this.piles.delete(el);
      }
    }
  }

  private makeFlake(initial: boolean, storm = false): Flake {
    const z = Math.random();
    return {
      x: rand(-40, this.W + 40), y: initial ? rand(-this.H, this.H) : rand(-60, -8), z,
      r: 0.9 + z * z * 3, vy: storm ? rand(160, 260) : 35 + z * 75 + rand(0, 25),
      ph: rand(0, 6.28), ps: rand(0.6, 1.6), amp: 10 + z * 22, a: 0.55 + z * 0.45, storm,
    };
  }

  private spawnChunk(x: number, y: number, vx: number, vy: number, vol: number, melt: boolean, from: Pile | null = null) {
    if (this.chunks.length > 1200) return;
    this.chunks.push({ x, y, vx, vy, vol, r: Math.min(6.5, 1.3 + Math.sqrt(vol) * 0.55), melt, life: 1, from });
  }

  // ── shaking ──────────────────────────────────────────────────────────────

  private knock(p: Pile, frac: number, power: number, dir: number) {
    const h = p.h, n = h.length;
    let acc = 0, ax = 0, cnt = 0;
    for (let i = 0; i < n; i++) {
      const take = Math.min(h[i], h[i] * frac * rand(0.8, 1.2));
      h[i] -= take; acc += take; ax += i; cnt++;
      if (acc >= 14 || (i === n - 1 && acc > 2)) {
        const x = p.left + (ax / cnt) * BUCKET;
        const d = dir || (Math.random() < 0.5 ? -1 : 1);
        this.spawnChunk(x, p.top - h[i] - 3, d * rand(80, 420) * power + rand(-80, 80), -rand(60, 360) * power, acc, false, p.ground ? null : p);
        acc = 0; ax = 0; cnt = 0;
      }
    }
  }

  private shake(power = 1, dir = 0) {
    const t = performance.now();
    if (t - this.lastShake < 220) return;
    this.lastShake = t;
    const frac = Math.min(0.95, 0.35 + power * 0.45);
    for (const p of this.live) this.knock(p, frac, power, dir);
    this.knock(this.ground, Math.min(0.25, 0.1 * power), power * 0.55, dir);
    const a = Math.min(8, 3 + power * 4);
    this.root.animate?.([
      { transform: 'translate(0,0)' },
      { transform: `translate(${-a}px,0) rotate(-.2deg)` },
      { transform: `translate(${a * 0.8}px,0) rotate(.2deg)` },
      { transform: `translate(${-a * 0.4}px,0)` },
      { transform: 'translate(0,0)' },
    ], { duration: 420, easing: 'ease-out' });
    try { navigator.vibrate?.(Math.round(18 + power * 22)); } catch { /* unsupported */ }
  }

  private onMotion = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    if (this.lastAcc) {
      const d = Math.abs(a.x - this.lastAcc.x) + Math.abs(a.y - this.lastAcc.y) + Math.abs(a.z - this.lastAcc.z);
      if (d > 20) this.shake(Math.min(1.5, d / 28), a.x - this.lastAcc.x > 0 ? -1 : 1);
    }
    this.lastAcc = { x: a.x, y: a.y, z: a.z };
  };

  private onOrient = (e: DeviceOrientationEvent) => {
    if (e.gamma != null) this.tilt = clamp(e.gamma * 3, -140, 140);
  };

  /** iOS only delivers motion after the user allows it; ask once, on a snow gesture. */
  private askMotionPermission() {
    if (this.motionAsked) return;
    this.motionAsked = true;
    const DM = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
    const DO = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    DM?.requestPermission?.().catch(() => undefined);
    DO?.requestPermission?.().catch(() => undefined);
  }

  /** Moving the browser window counts as shaking it; the snow lags behind. */
  private pollWindow(dt: number) {
    const sx = window.screenX, sy = window.screenY;
    const dx = sx - this.wsx, dy = sy - this.wsy;
    this.wsx = sx; this.wsy = sy;
    if ((!dx && !dy) || Math.abs(dx) > 300 || Math.abs(dy) > 300) return;
    for (const f of this.flakes) { f.x -= dx * 0.7; f.y -= dy * 0.5; }
    for (const c of this.chunks) { c.x -= dx * 0.7; c.y -= dy * 0.5; }
    this.windKick -= dx * 6;
    const sp = Math.hypot(dx, dy) / Math.max(dt, 0.008);
    if (sp > 900) this.shake(Math.min(1.3, sp / 2200), -Math.sign(dx));
  }

  // ── pointer: brushing, mouse-wiggle shake, snowballs ─────────────────────

  private velocity() {
    const t = performance.now(), h = this.ptr.hist;
    while (h.length > 1 && t - h[0].t > 110) h.shift();
    if (h.length < 2 || t - h[h.length - 1].t > 110) return { x: 0, y: 0 };
    const a = h[0], b = h[h.length - 1], dt = (b.t - a.t) / 1000;
    return dt < 0.01 ? { x: 0, y: 0 } : { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
  }

  private snowUnder(x: number, y: number): Pile | null {
    if (y < this.clipTop) return null;
    const test = (p: Pile) => {
      if (x < p.left - 2 || x > p.right + 2) return false;
      const hh = p.heightAt(clamp(x, p.left, p.right));
      return hh > 3 && y >= p.top - hh - 6 && y <= p.top + 4;
    };
    for (const p of this.live) if (test(p)) return p;
    return test(this.ground) ? this.ground : null;
  }

  /** Don't steal presses meant for a button/link that sits just above a pile. */
  private blockedTarget(target: EventTarget | null) {
    if (!(target instanceof Element)) return false;
    const hit = target.closest('button, a, input, select, textarea, [role="button"], [role="tab"]');
    if (!hit) return false;
    return !hit.matches(SURFACES) && !this.piles.has(hit);
  }

  private brush(x: number, y: number, vx: number, vy: number) {
    if (Math.hypot(vx, vy) < 450) return;
    for (const p of [...this.live, this.ground]) {
      if (x < p.left || x > p.right) continue;
      const hh = p.heightAt(x);
      if (hh < 2) continue;
      const sy = p.top - hh;
      if (y < sy - 6 || y > p.top + 4) continue;
      let rem = p.remove(x, 12, 0.7);
      while (rem > 3) {
        const v = Math.min(rem, 10); rem -= v;
        this.spawnChunk(x + rand(-7, 7), sy + Math.random() * hh * 0.5, vx * 0.35 + rand(-60, 60), vy * 0.35 - rand(80, 240), v, false, p.ground ? null : p);
      }
    }
  }

  private grab(p: Pile, x: number, y: number) {
    const got = p.remove(x, 16, 0.65);
    this.ball = { x, y, vx: 0, vy: 0, vol: Math.max(got, 12), r: 6, held: true, spin: 0, z: 1, glass: false, t: 0 };
    document.documentElement.classList.add('tw-snow-grabbing');
    this.suppressClickUntil = Infinity;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || this.ball?.held) return;
    const x = e.clientX, y = e.clientY;
    const p = this.snowUnder(x, y);
    if (!p || this.blockedTarget(e.target)) return;
    const t = performance.now();
    Object.assign(this.ptr, { x, y, downT: t, downX: x, downY: y, hist: [{ x, y, t }] });
    if (e.pointerType === 'touch') {
      // Long-press grabs; a normal swipe stays a scroll.
      if (this.pending) clearTimeout(this.pending.timer);
      this.pending = {
        x, y, t,
        timer: setTimeout(() => {
          if (!this.pending) return;
          this.pending = null;
          const q = this.snowUnder(this.ptr.x, this.ptr.y) ?? p;
          this.grab(q, this.ptr.x, this.ptr.y);
          try { navigator.vibrate?.(12); } catch { /* unsupported */ }
        }, HOLD_MS),
      };
      return;
    }
    e.preventDefault();
    this.grab(p, x, y);
  };

  private onPointerMove = (e: PointerEvent) => {
    const t = performance.now(), x = e.clientX, y = e.clientY;
    const dx = this.ptr.x < 0 ? 0 : x - this.ptr.x;
    this.ptr.x = x; this.ptr.y = y;
    this.ptr.hist.push({ x, y, t });
    if (this.ptr.hist.length > 30) this.ptr.hist.shift();
    if (this.pending && Math.hypot(x - this.pending.x, y - this.pending.y) > 10) {
      clearTimeout(this.pending.timer); this.pending = null;          // it's a scroll
    }
    if (this.ball?.held) return;
    const v = this.velocity();
    if (e.pointerType === 'mouse') {
      this.brush(x, y, v.x, v.y);
      if (Math.abs(dx) > 5) {                                         // fast left-right wiggle = shake
        const sgn = Math.sign(dx);
        if (this.ptr.lastDir && sgn !== this.ptr.lastDir) this.ptr.rev.push(t);
        this.ptr.lastDir = sgn;
        this.ptr.rev = this.ptr.rev.filter((r) => t - r < 650);
        if (this.ptr.rev.length >= 4) { this.ptr.rev.length = 0; this.shake(1, sgn); }
      }
      document.documentElement.classList.toggle('tw-snow-grab', !!this.snowUnder(x, y) && !this.blockedTarget(e.target));
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.pending) {
      // Quick tap on snow: throw a snowball at the screen.
      const p = this.snowUnder(this.pending.x, this.pending.y);
      clearTimeout(this.pending.timer);
      const { x, y } = this.pending;
      this.pending = null;
      if (p && performance.now() - this.ptr.downT < 220) {
        this.grab(p, x, y);
        this.release(true);
      }
      return;
    }
    if (e.pointerType === 'touch') this.askMotionPermission();
    this.release(false);
  };

  private onPointerCancel = () => {
    if (this.pending) { clearTimeout(this.pending.timer); this.pending = null; }
    this.release(false);
  };

  private onTouchMove = (e: TouchEvent) => {
    if (this.ball?.held && e.cancelable) e.preventDefault();          // hold the page still while packing
  };

  private onContextMenu = (e: Event) => { if (this.ball?.held || this.pending) e.preventDefault(); };

  private onClickCapture = (e: MouseEvent) => {
    if (performance.now() < this.suppressClickUntil) { e.stopPropagation(); e.preventDefault(); }
  };

  private release(forceGlass: boolean) {
    const b = this.ball;
    if (!b || !b.held) return;
    document.documentElement.classList.remove('tw-snow-grabbing');
    const t = performance.now(), v = this.velocity();
    const quick = forceGlass || (t - this.ptr.downT < 220 && Math.hypot(this.ptr.x - this.ptr.downX, this.ptr.y - this.ptr.downY) < 8);
    b.held = false;
    if (quick) {
      b.glass = true; b.t = 0; b.vol = Math.max(b.vol, 160);
    } else if (b.vol < 10) {
      for (let i = 0; i < 5; i++) this.spawnChunk(b.x, b.y, rand(-80, 80), rand(-120, 0), 2, false);
      this.ball = null;
    } else {
      const sp = Math.hypot(v.x, v.y), m = sp > 2600 ? 2600 / sp : 1;
      b.vx = v.x * m; b.vy = v.y * m;
    }
    this.suppressClickUntil = t + 350;
  }

  // ── snowBus compatibility ────────────────────────────────────────────────

  private onBurst = (e: Event) => {
    const d = (e as CustomEvent<{ x: number; y: number; ch: string; n: number }>).detail;
    if (!d) return;
    for (let i = 0; i < d.n; i++) {
      const a = Math.random() * 6.28, sp = rand(120, 360);
      this.sparks.push({ x: d.x, y: d.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, life: 1, ch: d.ch, sz: rand(12, 24), rot: rand(0, 6) });
    }
  };

  private onStorm = () => {
    for (let i = 0; i < 110; i++) this.flakes.push({ ...this.makeFlake(false, true), y: -Math.random() * this.H });
  };

  // ── splats ───────────────────────────────────────────────────────────────

  private splat(x: number, y: number, R: number) {
    const lobes: Decal['lobes'] = [], n = 9 + ((Math.random() * 4) | 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3), d = R * rand(0.42, 0.78);
      lobes.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: R * rand(0.16, 0.34) });
    }
    for (let i = 0; i < 6; i++) {
      const a = rand(0, 6.28), d = R * rand(1, 1.5);
      lobes.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: R * rand(0.05, 0.1) });
    }
    const drips: Decal['drips'] = [], nd = 2 + ((Math.random() * 3) | 0);
    for (let i = 0; i < nd; i++) drips.push({ dx: rand(-0.45, 0.45) * R, w: R * rand(0.1, 0.17), len: 0, max: R * rand(0.5, 1.4), sp: rand(5, 16) });
    this.decals.push({ x, y, R, lobes, drips, t: 0 });
    for (let i = 0; i < 12; i++) this.spawnChunk(x, y, rand(-260, 260), rand(-320, 40), 3, true);
  }

  // ── the snow cleaner ─────────────────────────────────────────────────────

  private scaleFor(p: Pile) { return p.ground ? (this.coarse ? 0.9 : 1.05) : clamp((p.right - p.left) / 260, 0.55, 0.9); }

  private callCleaner() {
    const c = this.cleaner;
    if (c.state !== 'idle') return;
    const route = this.live
      .filter((p) => p.top > this.clipTop + 30 && p.total() > 30)
      .sort((a, b) => (Math.abs(a.top - b.top) < 8 ? a.left - b.left : a.top - b.top));
    if (this.ground.total() > 40) route.push(this.ground);
    if (!route.length) return;
    c.route = route;
    c.s = this.scaleFor(route[0]);
    this.startHop(-60, route[0].top - 160, route[0], null);
    c.say = CLEANER_LINES[(Math.random() * CLEANER_LINES.length) | 0]; c.sayT = 2.2;
    this.lastCleanAt = performance.now();
  }

  private startHop(x0: number, y0: number, target: Pile | null, exit: { x: number; y: number } | null) {
    const c = this.cleaner;
    const s1 = target ? this.scaleFor(target) : c.s;
    const tx = exit ? exit.x : (target as Pile).left + 21 * s1, ty = exit ? exit.y : (target as Pile).top;
    const dist = Math.hypot(tx - x0, ty - y0);
    c.state = 'hop';
    c.hop = { x0, y0, s0: c.s, s1, t: 0, dur: clamp(dist / 650, 0.45, 1.0), arc: 40 + dist * 0.16, target, exit };
    c.face = tx < x0 ? -1 : 1;
  }

  private nextStop() {
    const c = this.cleaner;
    c.route.shift();
    while (c.route.length && !(c.route[0].ground || (c.route[0].el?.isConnected && c.route[0].visible))) c.route.shift();
    if (c.route.length) this.startHop(c.x, c.y, c.route[0], null);
    else this.startHop(c.x, c.y, null, { x: this.W + 70, y: c.y - 90 });
  }

  private updateCleaner(dt: number) {
    const c = this.cleaner;
    if (c.state === 'idle') return;
    c.bonk = Math.max(0, c.bonk - dt * 1.6);
    c.sayT = Math.max(0, c.sayT - dt);
    if (c.state === 'hop' && c.hop) {
      const h = c.hop;
      h.t = Math.min(1, h.t + dt / h.dur);
      const k = h.t < 0.5 ? 2 * h.t * h.t : 1 - Math.pow(-2 * h.t + 2, 2) / 2;
      const tx = h.exit ? h.exit.x : (h.target as Pile).left + 21 * h.s1;
      const ty = h.exit ? h.exit.y : (h.target as Pile).top;
      c.x = h.x0 + (tx - h.x0) * k;
      c.y = h.y0 + (ty - h.y0) * k - Math.sin(Math.PI * h.t) * h.arc;
      c.s = h.s0 + (h.s1 - h.s0) * k;
      if (h.t >= 1) {
        if (h.exit || !h.target) { c.state = 'idle'; c.load = 0; return; }
        if (!h.target.ground && !h.target.el?.isConnected) { this.nextStop(); return; }
        c.state = 'drive'; c.pile = h.target; c.lx = 21 * h.s1; c.face = 1;
      }
      return;
    }
    const p = c.pile;
    if (!p) { c.state = 'idle'; return; }
    if (!p.ground && (!p.el?.isConnected || !p.visible)) { this.nextStop(); return; }
    const speed = p.ground ? 340 : 200;
    if (c.pause > 0) c.pause -= dt;
    else { c.lx += speed * dt; c.wheel += (speed * dt) / (5.5 * c.s); }
    const s = c.s, width = p.right - p.left;
    const back = c.lx - 21 * s, front = c.lx + 26 * s;
    const i0 = Math.max(0, Math.floor(back / BUCKET)), i1 = Math.min(p.h.length - 1, Math.floor(front / BUCKET));
    let gain = 0;
    for (let i = i0; i <= i1; i++) { gain += p.h[i]; p.h[i] = 0; }
    c.load += gain;
    if (gain > 4 && Math.random() < 0.5) this.spawnChunk(p.left + front, p.top - 4, rand(40, 160), rand(-220, -80), 2, true);
    c.x = p.left + c.lx; c.y = p.top - (p.ground ? 1 : 0);
    if (front >= width - 1) {
      if (p.ground) {
        c.load = 0;
        if (c.x - 30 > this.W) { c.state = 'idle'; }
      } else {
        const count = Math.min(30, Math.ceil(c.load / 12));
        for (let i = 0; i < count; i++) this.spawnChunk(p.right + rand(0, 6), p.top - rand(2, 12), rand(60, 240), rand(-240, -40), 3, true);
        c.load = 0;
        this.nextStop();
      }
    }
  }

  private drawCleaner() {
    const c = this.cleaner, ctx = this.ctx;
    if (c.state === 'idle') return;
    const s = c.s;
    ctx.save();
    ctx.translate(c.x, c.y);
    if (c.bonk > 0) ctx.rotate(Math.sin(this.time * 45) * 0.18 * c.bonk);
    ctx.scale(s * c.face, s);
    ctx.fillStyle = 'rgba(20,40,80,.18)';
    ctx.beginPath(); ctx.ellipse(1, 0, 25, 3, 0, 0, Math.PI * 2); ctx.fill();
    if (c.load > 1) {                                   // snow being pushed
      const m = Math.min(15, 3 + Math.sqrt(c.load) * 0.42);
      this.dot(26 + m * 0.55, -m * 0.75, m);
      this.dot(24 + m * 0.2, -m * 0.35, m * 0.6);
      this.dot(28 + m * 0.9, -m * 0.3, m * 0.5);
    }
    ctx.fillStyle = '#f59e0b'; ctx.beginPath(); rrPath(ctx, -21, -19, 36, 12, 4); ctx.fill();
    ctx.fillStyle = '#d97706'; ctx.fillRect(-21, -11, 36, 2.5);
    ctx.fillStyle = '#fbbf24'; ctx.beginPath(); rrPath(ctx, -16, -33, 17, 15, 4); ctx.fill();
    ctx.fillStyle = '#cfe8ff'; ctx.beginPath(); rrPath(ctx, -13, -30, 11, 8, 2.5); ctx.fill();
    ctx.fillStyle = '#0f1d33';
    const eye = Math.sin(this.time * 1.3) > 0.97 ? 0.35 : 1.5;
    ctx.beginPath(); ctx.ellipse(-10, -26, 1.1, eye, 0, 0, Math.PI * 2); ctx.ellipse(-5.5, -26, 1.1, eye, 0, 0, Math.PI * 2); ctx.fill();
    const on = Math.sin(this.time * 10) > 0;
    if (on) { ctx.fillStyle = 'rgba(239,68,68,.22)'; ctx.beginPath(); ctx.arc(-7, -35, 7, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = on ? '#ef4444' : '#b91c1c'; ctx.beginPath(); rrPath(ctx, -10, -37, 6, 4, 1.5); ctx.fill();
    ctx.fillStyle = '#475569'; ctx.fillRect(13, -15, 6, 3);
    ctx.fillStyle = '#94a3b8'; ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(18, -23); ctx.quadraticCurveTo(27, -14, 24, -1); ctx.lineTo(19, -1); ctx.quadraticCurveTo(21, -12, 16, -22); ctx.closePath();
    ctx.fill(); ctx.stroke();
    for (const wx of [-13, 7]) {
      ctx.fillStyle = '#1f2937'; ctx.beginPath(); ctx.arc(wx, -5.5, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#9ca3af'; ctx.beginPath(); ctx.arc(wx, -5.5, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#4b5563'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(wx + Math.cos(c.wheel) * 4.5, -5.5 + Math.sin(c.wheel) * 4.5);
      ctx.lineTo(wx - Math.cos(c.wheel) * 4.5, -5.5 - Math.sin(c.wheel) * 4.5);
      ctx.stroke();
    }
    ctx.restore();
    if (c.sayT > 0 && c.say) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, c.sayT * 3);
      ctx.font = "600 13px 'DM Sans', system-ui, sans-serif";
      const bw = ctx.measureText(c.say).width + 20;
      const bx = clamp(c.x - bw / 2, 6, this.W - bw - 6), by = c.y - 40 * s - 34;
      const tail = clamp(c.x, bx + 12, bx + bw - 12);
      ctx.fillStyle = '#1B2A4E';
      ctx.beginPath(); rrPath(ctx, bx, by, bw, 26, 10); ctx.fill();
      ctx.beginPath(); ctx.moveTo(tail - 5, by + 25); ctx.lineTo(tail, by + 32); ctx.lineTo(tail + 5, by + 25); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(c.say, bx + 10, by + 13.5);
      ctx.restore();
    }
  }

  // ── snowball ─────────────────────────────────────────────────────────────

  private updateBall(dt: number) {
    const b = this.ball;
    if (!b) return;
    b.r = Math.min(30, 4 + Math.sqrt(b.vol) * 0.9);
    if (b.held) {
      const k = Math.min(1, dt * 22);
      b.x += (this.ptr.x - b.x) * k; b.y += (this.ptr.y - b.y) * k;
      const p = this.snowUnder(this.ptr.x, this.ptr.y);
      if (p && b.vol < MAX_BALL) b.vol = Math.min(MAX_BALL, b.vol + p.remove(this.ptr.x, b.r + 8, Math.min(1, dt * 2.2)));
      b.spin += this.velocity().x * dt * 0.01;
      return;
    }
    if (b.glass) {
      b.t += dt; b.z = 1 + b.t * 9;
      if (b.t > 0.2) { this.splat(b.x, b.y, b.r * 3.2); this.ball = null; }
      return;
    }
    const py = b.y;
    b.vy += 1250 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.spin += b.vx * dt * 0.02;
    const sp = Math.hypot(b.vx, b.vy), c = this.cleaner;
    if (c.state !== 'idle' && Math.hypot(b.x - c.x, b.y - (c.y - 16 * c.s)) < b.r + 22 * c.s) {
      c.bonk = 1; c.pause = 0.7; c.say = BONK_LINES[(Math.random() * BONK_LINES.length) | 0]; c.sayT = 1.4;
      for (let i = 0; i < 14; i++) this.spawnChunk(b.x, b.y, rand(-240, 240), rand(-300, 0), 3, true);
      this.ball = null; return;
    }
    if (b.x - b.r < 0 || b.x + b.r > this.W || b.y - b.r < 0) {
      if (sp > 420) { this.splat(clamp(b.x, b.r * 0.6, this.W - b.r * 0.6), clamp(b.y, b.r * 0.6, this.H), b.r * 2.1); this.ball = null; return; }
      if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.35; }
      if (b.x + b.r > this.W) { b.x = this.W - b.r; b.vx = -Math.abs(b.vx) * 0.35; }
      if (b.y - b.r < 0) { b.y = b.r; b.vy = Math.abs(b.vy) * 0.3; }
    }
    if (b.vy > 0) {
      const land = (p: Pile) => {
        p.add(b.x, b.vol * 0.8, b.r);
        for (let i = 0; i < 8; i++) this.spawnChunk(b.x + rand(-b.r, b.r), b.y, rand(-160, 160), rand(-260, -60), 2, true);
        this.ball = null;
      };
      for (const p of this.live) {
        if (b.x < p.left || b.x > p.right) continue;
        const sy = p.top - p.heightAt(b.x);
        if (py + b.r * 0.4 < sy && b.y + b.r * 0.4 >= sy) { land(p); return; }
      }
      if (b.y + b.r * 0.5 >= this.ground.top - this.ground.heightAt(b.x)) { land(this.ground); return; }
    }
    if (b.y > this.H + 80) this.ball = null;
  }

  private drawBall() {
    const b = this.ball, ctx = this.ctx;
    if (!b) return;
    const r = b.r * b.z;
    ctx.save();
    ctx.translate(b.x, b.y);
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#eef4fb'); g.addColorStop(1, '#c9d9ec');
    ctx.shadowColor = 'rgba(30,60,110,.3)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.rotate(b.spin);
    ctx.fillStyle = 'rgba(140,170,210,.45)';
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, d = r * (0.25 + 0.6 * (((i * 37) % 10) / 10));
      ctx.beginPath(); ctx.arc(Math.cos(a) * d, Math.sin(a) * d, Math.max(0.8, r * 0.07), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if (b.held) {                                   // how packed the snowball is
      ctx.strokeStyle = 'rgba(37,99,235,.45)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(b.x, b.y, r + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (b.vol / MAX_BALL)); ctx.stroke();
    }
  }

  // ── main loop ────────────────────────────────────────────────────────────

  private frame = (t: number) => {
    // Keep real-time speed on slow devices: split long frames into small steps.
    const real = Math.min(0.12, Math.max(0, (t - this.last) / 1000));
    this.last = t;
    if (!document.hidden) {
      this.measureClip();
      if (this.dirty) this.refreshPiles(false);
      this.ground.measure(this.W, this.clipBottom, this.clipTop, this.clipBottom);
      this.live = [];
      for (const p of this.piles.values()) {
        p.measure(this.W, this.clipBottom, this.clipTop, this.clipBottom);
        if (p.visible) this.live.push(p);
      }
      this.pollWindow(Math.max(real, 0.008));
      const steps = Math.max(1, Math.ceil(real / 0.034));
      for (let i = 0; i < steps; i++) this.simulate(real / steps);
      this.draw();
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  private simulate(dt: number) {
    this.time += dt;
    this.windKick *= Math.exp(-dt * 1.5);
    const targetWind = Math.sin(this.time * 0.13) * 18 + Math.sin(this.time * 0.37) * 8 + this.tilt + this.windKick;
    this.wind += (targetWind - this.wind) * Math.min(1, dt * 2);
    const { W, live, ground } = this;

    // flakes
    const flakes = this.flakes;
    for (let k = flakes.length - 1; k >= 0; k--) {
      const f = flakes[k], py = f.y;
      f.ph += f.ps * dt;
      f.x += (this.wind * (0.35 + f.z * 0.9) + (f.storm ? 90 : 0) + Math.cos(f.ph) * f.amp) * dt;
      f.y += f.vy * dt;
      let done = false;
      for (const p of live) {
        if (f.x < p.left || f.x > p.right) continue;
        const sy = p.top - p.heightAt(f.x);
        if (py < sy && f.y >= sy && Math.random() < 0.5) { p.add(f.x, 4 + f.r * 4.5, 5); done = true; break; }
      }
      if (!done && f.y >= ground.top - ground.heightAt(f.x)) { if (f.x >= 0 && f.x <= W) ground.add(f.x, 3 + f.r * 3, 6); done = true; }
      if (done || f.x < -80 || f.x > W + 80) {
        if (!f.storm) flakes[k] = this.makeFlake(false);
        else { flakes[k] = flakes[flakes.length - 1]; flakes.pop(); }
      }
    }

    // chunks
    const chunks = this.chunks;
    for (let k = chunks.length - 1; k >= 0; k--) {
      const c = chunks[k], py = c.y;
      c.vy += GRAVITY * dt; c.vx *= 1 - 0.6 * dt;
      c.x += c.vx * dt; c.y += c.vy * dt;
      let gone = false;
      if (c.melt) {
        c.life -= dt * 1.1;
        gone = c.life <= 0 || c.y > this.H + 20;
      } else {
        if (c.vy > 0) {
          for (const p of live) {
            if (p === c.from || c.x < p.left || c.x > p.right) continue;
            const sy = p.top - p.heightAt(c.x);
            if (py < sy && c.y >= sy) { if (Math.random() < 0.72) { p.add(c.x, c.vol * 0.9, 5); gone = true; } break; }
          }
        }
        if (!gone && c.y >= ground.top - ground.heightAt(c.x)) { if (c.x >= 0 && c.x <= W) ground.add(c.x, c.vol, 6); gone = true; }
        if (c.x < -60 || c.x > W + 60 || c.y > this.H + 60) gone = true;
      }
      if (gone) { chunks[k] = chunks[chunks.length - 1]; chunks.pop(); }
    }

    // sparkles from the old snowBus
    for (const s of this.sparks) { s.vy += 420 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; s.rot += dt * 6; }
    if (this.sparks.length) this.sparks = this.sparks.filter((s) => s.life > 0);

    this.updateBall(dt);
    this.updateCleaner(dt);
    for (let k = this.decals.length - 1; k >= 0; k--) {
      const d = this.decals[k];
      d.t += dt;
      for (const dr of d.drips) dr.len = Math.min(dr.max, dr.len + dr.sp * dt);
      if (d.t > 6.5) this.decals.splice(k, 1);
    }

    for (const p of live) p.settle();
    ground.settle();

    // the cleaner comes by itself when the snow gets deep
    this.autoCheck += dt;
    if (this.autoCheck > 1) {
      this.autoCheck = 0;
      if (this.cleaner.state === 'idle' && !this.ball && performance.now() - this.lastCleanAt > 30000) {
        let tot = 0, cap = 0;
        for (const p of live) { tot += p.total(); cap += p.capSum; }
        if (ground.total() / ground.capSum > 0.7 || (cap > 0 && tot / cap > 0.72)) this.callCleaner();
      }
    }
  }

  private dot(x: number, y: number, r: number) {
    const sz = this.sprite.size * (r / this.sprite.r);
    this.ctx.drawImage(this.sprite.img, x - sz / 2, y - sz / 2, sz, sz);
  }

  private draw() {
    const ctx = this.ctx, W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, this.clipTop, W, Math.max(0, this.clipBottom - this.clipTop)); ctx.clip(); // stay inside the scroll area
    for (const p of this.live) p.draw(ctx);
    ctx.restore();
    this.ground.draw(ctx);
    this.drawCleaner();

    for (const c of this.chunks) {
      if (c.melt) ctx.globalAlpha = Math.max(0, c.life);
      this.dot(c.x, c.y, c.r);
      ctx.globalAlpha = 1;
    }
    for (const f of this.flakes) { ctx.globalAlpha = f.a; this.dot(f.x, f.y, f.r); }
    ctx.globalAlpha = 1;

    if (this.sparks.length) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#7db4f5';
      for (const s of this.sparks) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, s.life);
        ctx.translate(s.x, s.y); ctx.rotate(s.rot);
        ctx.font = `${s.sz}px sans-serif`;
        ctx.fillText(s.ch, 0, 0);
        ctx.restore();
      }
    }

    for (const d of this.decals) {
      const fade = d.t < 4.5 ? 1 : Math.max(0, 1 - (d.t - 4.5) / 2);
      const k = 1 - Math.max(0, d.t - 4.5) * 0.08, R = d.R * k;
      ctx.save();
      ctx.globalAlpha = fade * 0.96;
      ctx.translate(d.x, d.y);
      ctx.fillStyle = '#fbfdff';
      ctx.shadowColor = 'rgba(30,60,110,.28)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
      ctx.beginPath();
      ctx.moveTo(R * 0.55, 0); ctx.arc(0, 0, R * 0.55, 0, Math.PI * 2);
      for (const l of d.lobes) { ctx.moveTo(l.x * k + l.r * k, l.y * k); ctx.arc(l.x * k, l.y * k, l.r * k, 0, Math.PI * 2); }
      for (const dr of d.drips) {
        const w = dr.w * k, len = R * 0.3 + dr.len;
        ctx.rect(dr.dx * k - w / 2, 0, w, len);
        ctx.moveTo(dr.dx * k + w / 2, len); ctx.arc(dr.dx * k, len, w / 2, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.restore();
    }

    this.drawBall();
  }
}
