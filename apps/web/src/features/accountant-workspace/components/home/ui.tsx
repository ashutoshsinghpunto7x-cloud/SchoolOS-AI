import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export const HEADING = "font-['Baloo_2','DM_Sans',sans-serif] font-bold text-[#1B2A4E]";

/** Slim scrollbar without arrows. The list is pulled out a little so the bar sits in the card's margin. */
export const SCROLL = 'overflow-y-auto overflow-x-hidden -mr-3 pr-3 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#1B2A4E]/25 hover:[&::-webkit-scrollbar-thumb]:bg-[#1B2A4E]/45';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const inr = (n: number) => money.format(n);
/** YYYY-MM-DD → "20 Dec 2026", as the WhatsApp fee reminder writes it. */
export const dayLabel = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const istDate = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).replace(/\s?([ap])m/i, (_, x: string) => ` ${x.toLowerCase()}m`);

/** "today, 10:42 am", "last night", "yesterday, 3:10 pm" or "14 Dec". */
export function whenPaid(iso: string, today: string): string {
  const at = new Date(iso);
  const day = istDate(at);
  if (day === today) return `today, ${clock(iso)}`;
  if (day === istDate(new Date(new Date(`${today}T00:00:00+05:30`).getTime() - 1))) {
    const hour = Number(at.toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }));
    return hour >= 18 ? 'last night' : `yesterday, ${clock(iso)}`;
  }
  return at.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
}

export function Segmented<T extends string>({
  options, value, onChange, track, label, stretch, ink = '#1B2A4E',
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  track: string;
  label: string;
  stretch?: boolean;
  ink?: string;
}) {
  return (
    <div role="tablist" aria-label={label} style={{ backgroundColor: track }}
      className={cn('h-[43px] p-[3px] rounded-[15px] flex shrink-0', stretch && 'w-full')}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          style={value === o.value ? undefined : { color: ink }}
          className={cn(
            'h-full px-3.5 rounded-[12px] text-[14.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors',
            stretch && 'flex-1 px-1.5',
            value === o.value ? 'bg-white text-[#1B2A4E]' : 'hover:bg-white/30',
          )}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="flex-1 min-h-0 flex items-center justify-center px-6 text-center text-[15px] leading-snug text-[#3B4660]">{children}</div>
);

/** Square tick box in the card's own colour. */
export function Tick({ checked, onChange, label, color, disabled }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; color: string; disabled?: boolean;
}) {
  return (
    <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={label}
      style={{ accentColor: color }} className="w-[19px] h-[19px] shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40" />
  );
}

/** Zig-zag bottom edge of a white bill. */
export const TornEdge = () => (
  <div aria-hidden="true" className="h-[7px] shrink-0 -mt-px"
    style={{
      backgroundImage: 'linear-gradient(to bottom right, #fff 50%, transparent 51%), linear-gradient(to bottom left, #fff 50%, transparent 51%)',
      backgroundSize: '14px 7px',
      backgroundRepeat: 'round no-repeat',
    }} />
);

export const WhatsAppMark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 21l1.700-4.800A9 9 0 1 1 8 19.500L3 21z" /><path d="M8.500 10.500h7M8.500 13.500h4.500" />
  </svg>
);
