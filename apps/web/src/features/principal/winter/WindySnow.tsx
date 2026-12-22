import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/features/teacher-workspace/winter/snowBus';
import './windySnow.css';

interface Flake { x: number; y: number; r: number; v: number; s: number; ss: number; a: number; blur: boolean }

/**
 * Full-screen snowfall pushed around by the wind. Every few seconds a gust
 * blows through: the snow streams sideways and every tree marked `data-pw-sway`
 * (and the corner branches) bends with it, then settles back. Pauses while the
 * tab is hidden; does nothing for people who ask for reduced motion.
 */
export function WindySnow({ density = 1, windScale = 1 }: {
  /** Fewer (below 1) or more flakes than the principal's page. */
  density?: number;
  /** Softer (below 1) or stronger wind, for the snow and the trees alike. */
  windScale?: number;
} = {}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || prefersReducedMotion()) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let W = 0;
    let H = 0;
    const size = () => {
      W = canvas.width = window.innerWidth;
      H = canvas.height = window.innerHeight;
    };
    size();

    const count = Math.round(Math.min(150, Math.max(70, (W * H) / 11000)) * density);
    const mk = (fresh = false): Flake => {
      const blur = Math.random() < 0.06; // a few big soft flakes close to the "camera"
      const r = blur ? 3.5 + Math.random() * 2.5 : 0.7 + Math.random() ** 1.6 * 2.6;
      return {
        x: Math.random() * (W + 200) - 100,
        y: fresh ? -10 - Math.random() * 40 : Math.random() * H,
        r,
        v: 0.35 + r * 0.32 + Math.random() * 0.3,
        s: Math.random() * 6.28,
        ss: 0.008 + Math.random() * 0.02,
        a: blur ? 0.35 + Math.random() * 0.2 : 0.55 + Math.random() * 0.45,
        blur,
      };
    };
    const flakes = Array.from({ length: count }, () => mk());

    // Wind: a slow breeze plus gusts every 5–11 s that build up, peak and die away.
    let gust = 0;
    let gustTarget = 0;
    let nextGust = performance.now() + 2500;
    let gustEnd = 0;

    let trees: HTMLElement[] = [];
    let branches: HTMLElement[] = [];
    const findTrees = () => {
      trees = Array.from(document.querySelectorAll<HTMLElement>('[data-pw-sway]'));
      branches = Array.from(document.querySelectorAll<HTMLElement>('[data-pw-branch]'));
    };
    findTrees();
    const finder = window.setInterval(findTrees, 1500);

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(3, (now - last) / 16.7);
      last = now;
      if (document.hidden) return;

      if (now > nextGust) {
        gustTarget = 1.6 + Math.random() * 1.6;
        gustEnd = now + 1800 + Math.random() * 1800;
        nextGust = now + 5000 + Math.random() * 6000;
      }
      if (now > gustEnd) gustTarget = 0;
      gust += (gustTarget - gust) * (gustTarget > gust ? 0.025 : 0.012) * dt;
      const breeze = 0.45 + Math.sin(now * 0.00027) * 0.25 + Math.sin(now * 0.0011) * 0.08;
      const wind = (breeze + gust) * windScale;

      // Trees: lean with the wind, plus a little flutter of their own.
      for (const el of trees) {
        const k = Number(el.dataset.pwSway) || 1;
        const ph = Number(el.dataset.pwPhase) || 0;
        const flutter = (Math.sin(now * 0.0021 + ph) * 0.45 + Math.sin(now * 0.0047 + ph * 2) * 0.2 * (0.4 + gust)) * windScale;
        el.style.transform = `skewX(${(-(wind * 1.15 + flutter) * k).toFixed(2)}deg)`;
      }
      for (const el of branches) {
        const swing = wind * 1.3 + Math.sin(now * 0.0017) * 0.7 * windScale;
        el.style.transform = `rotate(${(-swing).toFixed(2)}deg)`;
      }

      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.s += f.ss * dt;
        f.y += f.v * dt * (1 + gust * 0.15);
        f.x += (Math.sin(f.s) * 0.45 + wind * (0.35 + f.r * 0.42)) * dt;
        if (f.y > H + 8 || f.x > W + 110) Object.assign(f, mk(true), f.x > W + 110 ? { x: -60 - Math.random() * 40, y: Math.random() * H * 0.7 } : {});
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, 6.283);
        if (f.blur) {
          const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
          g.addColorStop(0, `rgba(255,255,255,${f.a})`);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = `rgba(255,255,255,${f.a})`;
        }
        ctx.fill();
        if (!f.blur && f.r > 1.4) {
          // faint blue rim so flakes still show up over the white cards
          ctx.strokeStyle = 'rgba(120,150,200,0.25)';
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener('resize', size);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(finder);
      window.removeEventListener('resize', size);
      trees.forEach((el) => { el.style.transform = ''; });
      branches.forEach((el) => { el.style.transform = ''; });
    };
  }, [density, windScale]);

  return <canvas ref={ref} className="pw-snow" aria-hidden="true" />;
}
