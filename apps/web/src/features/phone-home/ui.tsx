import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import './phoneHome.css';

/** Surface for the cards that sit below the pictured part of each phone home. */
export const PHONE_CARD = 'ph-card';

export const openPhoneMenu = (mode: 'menu' | 'search' = 'menu') =>
  window.dispatchEvent(new CustomEvent('schoolos:phone-menu', { detail: mode }));

export function phoneGreeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening';
}
/** "Saturday, 26 December 2026" */
export function phoneDate(d = new Date()): string {
  return `${d.toLocaleDateString('en-GB', { weekday: 'long' })}, ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
}

export const CardTitle = ({ children, className }: { children: ReactNode; className?: string }) => (
  <h2 className={cn('text-[14px] leading-[18px] font-bold tracking-[-0.1px]', className)}>{children}</h2>
);

export const ViewAll = ({ label = 'View All', onClick, blue, expanded }: { label?: string; onClick: () => void; blue?: boolean; expanded?: boolean }) => (
  <button type="button" onClick={onClick} aria-expanded={expanded}
    className="relative shrink-0 inline-flex items-center gap-[5px] text-[11px] leading-[18px] font-medium after:absolute after:-inset-x-3 after:-inset-y-3">
    {label} <ArrowRight className={cn('w-3 h-3', blue && 'text-[#1f6fe0]')} strokeWidth={2.2} />
  </button>
);

/** Two-way switch: white pill on a pale track. */
export function PhoneSwitch<T extends string>({ label, options, value, onChange }: {
  label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="h-[26px] shrink-0 flex rounded-full bg-[#e9f2fe] shadow-[0_1px_3px_rgba(80,140,215,.2)]">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cn('relative px-[13px] rounded-full text-[11px] font-semibold whitespace-nowrap after:absolute after:inset-x-0 after:-inset-y-2.5',
            value === o.value && 'bg-white font-bold shadow-[0_1px_4px_rgba(80,140,215,.35)]')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PhoneError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-[14px] border border-red-200 bg-red-50 px-4 py-3 flex items-center justify-between gap-3">
      <p className="text-[13px] font-medium text-red-700">{message}</p>
      <button type="button" onClick={onRetry} className="h-9 px-4 shrink-0 rounded-[10px] bg-red-600 text-white text-[13px] font-semibold">Try again</button>
    </div>
  );
}

const outline = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
export const WhatsAppIcon = ({ className }: { className?: string }) => (
  <svg {...outline} className={className} strokeWidth={1.9}>
    <path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21" />
    <path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
  </svg>
);
/** Four rising bars; the icon set only has three. */
export const BarsIcon = ({ className, strokeWidth = 2 }: { className?: string; strokeWidth?: number }) => (
  <svg {...outline} className={className} strokeWidth={strokeWidth}><path d="M3 20v-3M9 20v-7M15 20V9M21 20V4" /></svg>
);
