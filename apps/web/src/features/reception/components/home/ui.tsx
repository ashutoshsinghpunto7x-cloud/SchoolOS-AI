import { useEffect, useId, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCalmDashboardUi } from '@/hooks/useCalmDashboardUi';
import { HEADING_FONT } from '../../lib';

/** The softer card and switch colours of the standard (non-winter) look, by the colour they replace. */
const CALM_COLOR: Record<string, string> = {
  '#FBCDCD': '#FEE2DF', '#D3F0DC': '#DFF3E5', '#FEE9A8': '#FFF1CB', '#FFDFC0': '#FFEAD8', '#BAE5F5': '#D9EEF8',
  '#A6D7BA': '#B5DDC3', '#F3BE92': '#F5CFAE', '#8CCDE3': '#A9D8EB',
};

/** One flat colour block of the reception dashboard. */
export function Panel({ color, className, children, label }: { color: string; className?: string; children: ReactNode; label: string }) {
  const calm = useCalmDashboardUi();
  return (
    <section aria-label={label} style={{ backgroundColor: (calm && CALM_COLOR[color]) || color }} className={cn('min-w-0 min-h-0 flex flex-col overflow-hidden', calm ? 'rounded-[20px]' : 'rounded-[24px]', className)}>
      {children}
    </section>
  );
}

export const PanelTitle = ({ children }: { children: ReactNode }) => (
  <h2 className={cn('m-0 text-[20px] leading-[26px] font-bold text-[#1B2A4E]', HEADING_FONT)}>{children}</h2>
);

export const Note = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={cn('m-0 py-6 text-center text-[14px] text-[#3F4B68]', className)}>{children}</p>
);

/** Two-way switch that sits on a coloured panel. */
export function Segmented<T extends string>({
  options, value, onChange, trackColor, label, className,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  trackColor: string;
  label: string;
  className?: string;
}) {
  const calm = useCalmDashboardUi();
  return (
    <div role="group" aria-label={label} style={{ backgroundColor: (calm && CALM_COLOR[trackColor]) || trackColor }} className={cn('flex rounded-[14px] p-[3px]', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex-1 h-[38px] px-3 rounded-[12px] text-[14px] font-semibold whitespace-nowrap cursor-pointer transition-colors',
            value === o.value ? 'bg-white text-[#1B2A4E]' : 'text-[#2F3E60] hover:bg-white/35',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Dialog({ title, onClose, children, wide, actions }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean; actions?: ReactNode;
}) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1B2A4E]/45 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}
        className={cn("w-full max-h-[90vh] flex flex-col rounded-[24px] bg-white font-['DM_Sans',sans-serif]", wide ? 'max-w-[680px]' : 'max-w-[440px]')}>
        <div className="flex items-center gap-3 px-6 pt-5 pb-3">
          <h2 id={titleId} className={cn('m-0 flex-1 text-[22px] font-bold text-[#1B2A4E]', HEADING_FONT)}>{title}</h2>
          {actions}
          <button type="button" onClick={onClose} aria-label="Close"
            className="w-10 h-10 rounded-full bg-[#ECECF8] hover:bg-[#DFDFF3] text-[#1B2A4E] flex items-center justify-center cursor-pointer">
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>
        <div className="px-6 pb-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export const inputClass =
  'w-full h-11 px-3.5 rounded-[14px] border border-[#D5D3E6] bg-white text-[15px] text-[#1B2A4E] placeholder:text-[#6B7590] outline-none focus:border-[#7C5FD0] focus:ring-2 focus:ring-[#7C5FD0]/25';

export function Field({ label, optional, children }: { label: string; optional?: boolean; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block mb-1.5 text-[14px] font-semibold text-[#1B2A4E]">
        {label}{optional && <span className="font-normal text-[#55607A]"> (optional)</span>}
      </span>
      {children}
    </label>
  );
}

export const primaryButton =
  'h-11 px-5 rounded-full bg-[#1B2A4E] hover:bg-[#2A3D6E] text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors';

export function useDebounced<T>(value: T, ms = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}
