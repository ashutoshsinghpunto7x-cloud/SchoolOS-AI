import { useGreetingBannerShown } from '@/components/dashboard/DesktopBentoBlocks';
import heroTop from './art/hero-top.webp';
import heroForest from './art/hero-forest.webp';
import calFlakes from './art/cal-flakes.webp';
import attScene from './art/att-scene.webp';
import pineBranches from './art/pine-branches.webp';
import pineForestBig from './art/pine-forest-big.webp';
import pineForestA from './art/pine-forest-a.webp';
import pineForestB from './art/pine-forest-b.webp';
import pineAttBig from './art/pine-att-big.webp';
import pineAttSmall from './art/pine-att-small.webp';
import pineAttRight from './art/pine-att-right.webp';
import './principalWinter.css';

// Winter scene for the principal's laptop home: painted snow art in the cards,
// gusty live snowfall, and trees that bend with each gust. Same switch as the
// other winter dashboards (Ops Centre flag `winter-theme-dashboards`), never in dark mode.

/** True when the principal home should be drawn as the winter scene. */
export const useWinterScene = useGreetingBannerShown;

/** One tree that sways. Box is a % of its parent art piece, so it lines up with the static picture underneath. */
function Sway({ src, left, top, width, height, k = 1, phase = 0 }: {
  src: string; left: number; top: number; width: number; height: number; k?: number; phase?: number;
}) {
  return (
    <span className="pw-sway" data-pw-sway={k} data-pw-phase={phase} style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }}>
      <img src={src} alt="" draggable={false} />
    </span>
  );
}

export function HeroWinterArt() {
  return (
    <>
      <span className="pw-art pw-hero-top" aria-hidden="true"><img src={heroTop} alt="" draggable={false} /></span>
      <span className="pw-art pw-hero-forest" aria-hidden="true">
        <img src={heroForest} alt="" draggable={false} />
        <Sway src={pineForestA} left={53.412} top={31.373} width={10.118} height={58.824} k={0.9} phase={1.3} />
        <Sway src={pineForestB} left={63.059} top={37.255} width={10.353} height={49.02} k={0.8} phase={2.6} />
        <Sway src={pineForestBig} left={85.647} top={0} width={14.353} height={92.157} k={1.15} phase={0.4} />
      </span>
    </>
  );
}

export function CalendarWinterArt() {
  return <span className="pw-art pw-cal-flakes" aria-hidden="true"><img src={calFlakes} alt="" draggable={false} /></span>;
}

export function AttendanceWinterArt() {
  return (
    <span className="pw-art pw-att-scene" aria-hidden="true">
      <img src={attScene} alt="" draggable={false} />
      <Sway src={pineAttBig} left={0} top={12.5} width={21.646} height={75} k={1.1} phase={0.9} />
      <Sway src={pineAttSmall} left={21.037} top={46.429} width={10.366} height={44.643} k={0.8} phase={2.1} />
      <Sway src={pineAttRight} left={88.72} top={39.286} width={11.28} height={57.143} k={0.9} phase={3.4} />
    </span>
  );
}

/** Snow-laden pine branches hanging into the top-left corner of the page. */
export function CornerPineBranches() {
  return (
    <span className="pw-branches" aria-hidden="true" data-pw-branch>
      <img src={pineBranches} alt="" draggable={false} />
    </span>
  );
}

export { WindySnow } from './WindySnow';
