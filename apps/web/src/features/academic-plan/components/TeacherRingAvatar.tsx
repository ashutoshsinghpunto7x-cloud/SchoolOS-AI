import { useEffect, useState } from 'react';

interface TeacherRingAvatarProps {
  name: string;
  /** Teacher photo — uploaded later; initials are shown until then. */
  photoUrl?: string;
  /** Plan completion 0–100, or null when the teacher has no plan yet. */
  percent: number | null;
  /** Classes this teacher is class teacher of, e.g. ["5-A"]. */
  classTeacherOf?: string[];
  onClick?: () => void;
}

const BOX = 176;       // outer footprint (px)
const RING_STROKE = 8;
const RING_R = BOX / 2 - RING_STROKE / 2 - 8; // arc sits inside the white band
const CIRC = 2 * Math.PI * RING_R;

const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';

/**
 * Round photo inside a white ring; the ring's orange arc is the plan-completion
 * progress. On hover the whole thing morphs into a card — the circle squares
 * off, the photo turns colour and lifts, and the name + class-teacher badge
 * fade in beneath it (same motion as the reference "Planner sample" video).
 */
export function TeacherRingAvatar({ name, photoUrl, percent, classTeacherOf = [], onClick }: TeacherRingAvatarProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const pct = percent ?? 0;
  const offset = CIRC * (1 - (mounted ? pct : 0) / 100);
  const ctLabel = classTeacherOf.length ? `CT · Class ${classTeacherOf.join(', ')}` : null;
  // Radii are 50% (not rounded-full's 9999px) so the circle → square morph interpolates evenly.
  const ease = 'duration-500 ease-[cubic-bezier(0.4,0,0.2,1)]';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${name}${percent === null ? ', no plan yet' : `, ${percent}% complete`}${ctLabel ? `, ${ctLabel}` : ''}`}
      className="group relative shrink-0 rounded-[28px] focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
      style={{ width: BOX, height: BOX }}
    >
      {/* white ring body → card */}
      <span
        className={`absolute inset-0 bg-white dark:bg-[#1c1c1e] rounded-[50%] shadow-[0_6px_24px_rgba(0,0,0,0.10)]
          transition-[border-radius,box-shadow] ${ease} group-hover:rounded-[22px] group-hover:shadow-[0_14px_34px_rgba(0,0,0,0.16)] group-focus-visible:rounded-[22px]`}
      />

      {/* progress arc — fades away as the card opens */}
      <svg
        width={BOX} height={BOX} aria-hidden
        className={`absolute inset-0 -rotate-90 transition-[opacity,transform] ${ease} group-hover:opacity-0 group-hover:scale-90 group-focus-visible:opacity-0`}
      >
        <circle cx={BOX / 2} cy={BOX / 2} r={RING_R} fill="none" stroke="currentColor" strokeWidth={RING_STROKE}
          className="text-[#EDE8E3] dark:text-white/10" />
        {pct > 0 && (
          <circle cx={BOX / 2} cy={BOX / 2} r={RING_R} fill="none" stroke="#F97316" strokeWidth={RING_STROKE} strokeLinecap="round"
            strokeDasharray={CIRC} strokeDashoffset={offset} style={{ transition: 'stroke-dashoffset 1.1s cubic-bezier(0.22,1,0.36,1)' }} />
        )}
      </svg>

      {/* photo: circle (grey) → rounded square (colour), lifts to the top of the card */}
      <span
        className={`absolute overflow-hidden bg-[#F1EBE4] dark:bg-white/10 transition-all ${ease}
          left-[32px] top-[32px] w-[112px] h-[112px] rounded-[50%]
          group-hover:left-[36px] group-hover:top-[12px] group-hover:w-[104px] group-hover:h-[104px] group-hover:rounded-[16px]
          group-focus-visible:left-[36px] group-focus-visible:top-[12px] group-focus-visible:w-[104px] group-focus-visible:h-[104px] group-focus-visible:rounded-[16px]`}
      >
        {photoUrl ? (
          <img
            src={photoUrl} alt="" loading="lazy" decoding="async"
            className="w-full h-full object-cover grayscale transition-[filter] duration-500 group-hover:grayscale-0 group-focus-visible:grayscale-0"
          />
        ) : (
          <span className="w-full h-full flex items-center justify-center text-[34px] font-bold text-gray-400 dark:text-white/40 select-none">
            {initialsOf(name)}
          </span>
        )}
      </span>

      {/* name + badge — only on hover/focus; the arc alone carries progress at rest */}
      <span
        className={`absolute inset-x-2 bottom-2 flex flex-col items-center text-center opacity-0 translate-y-2
          transition-[opacity,transform] ${ease} group-hover:opacity-100 group-hover:translate-y-0 group-hover:delay-100
          group-focus-visible:opacity-100 group-focus-visible:translate-y-0`}
      >
        <span className="max-w-full truncate text-[13px] font-bold tracking-wide text-gray-900 dark:text-white">{name}</span>
        <span className="max-w-full truncate text-[10.5px] font-semibold tracking-[0.12em] uppercase text-gray-500 dark:text-white/50">
          {ctLabel ?? (percent === null ? 'No plan yet' : `${percent}% done`)}
        </span>
        {ctLabel && percent !== null && (
          <span className="text-[10px] font-semibold text-orange-500">{percent}% done</span>
        )}
      </span>
    </button>
  );
}
