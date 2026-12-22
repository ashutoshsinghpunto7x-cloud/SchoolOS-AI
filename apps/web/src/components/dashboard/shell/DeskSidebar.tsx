import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Home } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { MenuItem, RailMenu } from '@/features/accountant-workspace/components/shell/AccountantRail';
import fnicLogo from '@/assets/illustrations/fnic-logo.jpg';
import { activeLinkPath } from './activeLink';

export interface DeskLink {
  label: string;
  icon: (props: { className?: string; strokeWidth?: number }) => ReactNode;
  path?: string;
  /** Does something in place of opening a page (see `onAction` and `flyouts`). */
  action?: string;
  badge?: number;
}
export interface DeskLinkGroup { title?: string; links: DeskLink[] }

const row = 'w-full shrink basis-9 min-h-[29px] px-3 flex items-center gap-3 rounded-[10px] text-left text-[14.5px] font-medium text-[#1B2A4E] cursor-pointer transition-colors';

/** Left menu with names beside the icons, grouped by kind of work. Standard (non-winter) laptop look. */
export function DeskSidebar({ label, home, groups, more, onAction, flyouts = {} }: {
  label: string;
  home: string;
  groups: DeskLinkGroup[];
  /** Everything used less often, behind "More". */
  more: DeskLink[];
  onAction?: (action: string) => void;
  /** Actions that open a small menu beside the sidebar. */
  flyouts?: Record<string, (close: () => void) => ReactNode>;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { data: settings } = useSchoolSettings();
  const [open, setOpen] = useState<string | null>(null);
  const close = () => setOpen(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!(e.target as Element).closest('[data-desk-sidebar]')) setOpen(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const all: DeskLink[] = [{ label: 'Home', icon: Home, path: home }, ...groups.flatMap((g) => g.links), ...more];
  const activePath = activeLinkPath(all.flatMap((l) => (l.path ? [l.path] : [])), location, home);
  // Two names can open the same page (Salaries and Payslips); only the first is marked.
  const active = activePath ? all.find((l) => l.path === activePath)?.label : undefined;

  const run = (link: DeskLink) => {
    if (link.action && flyouts[link.action]) { setOpen((v) => (v === link.action ? null : link.action!)); return; }
    close();
    if (link.action) onAction?.(link.action);
    else if (link.path) navigate(link.path);
  };

  const item = (link: DeskLink) => {
    const on = active === link.label || (!!link.action && open === link.action);
    return (
      <button key={link.label} type="button" onClick={() => run(link)}
        aria-current={active === link.label ? 'page' : undefined}
        aria-expanded={link.action && flyouts[link.action] ? open === link.action : undefined}
        className={cn(row, on ? 'bg-[#ECE9F8] font-bold' : 'hover:bg-[#F5F3FC]')}>
        <link.icon className="w-[18px] h-[18px] shrink-0 text-[#4A5878]" strokeWidth={2} />
        <span className="flex-1 min-w-0 truncate">{link.label}</span>
        {!!link.badge && (
          <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#B4470B] text-white text-[12px] font-bold flex items-center justify-center tabular-nums">
            {link.badge > 99 ? '99+' : link.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside data-desk-sidebar className="hidden lg:flex print:hidden relative w-[176px] min-[1400px]:w-[196px] shrink-0 flex-col bg-white border-r border-[#ECEAF5] z-50 px-2 min-[1400px]:px-3 pb-3 font-['DM_Sans',sans-serif]">
      <button type="button" onClick={() => { close(); navigate(home); }} aria-label="Home" className="mt-3 mb-2 ml-1.5 w-[52px] shrink-0 cursor-pointer">
        <img src={settings?.logoUrl || fnicLogo} alt="School logo" className="w-[52px] h-[52px] object-contain" />
      </button>
      <nav aria-label={label} className="min-h-0 flex flex-col overflow-y-auto overflow-x-hidden [scrollbar-width:thin]">
        {item(all[0])}
        {groups.map((g, i) => (
          <div key={g.title ?? i} className="contents">
            {g.title && <h2 className="m-0 px-3 pt-2.5 pb-1 shrink-0 text-[13px] leading-[17px] font-medium text-[#5F6880]">{g.title}</h2>}
            {g.links.map(item)}
          </div>
        ))}
      </nav>
      <button type="button" onClick={() => setOpen((v) => (v === 'more' ? null : 'more'))} aria-expanded={open === 'more'}
        className={cn(row, 'shrink-0 h-9', open === 'more' ? 'bg-[#ECE9F8] font-bold' : 'hover:bg-[#F5F3FC]')}>
        <ChevronDown className={cn('w-[18px] h-[18px] shrink-0 text-[#4A5878] transition-transform', open === 'more' && '-rotate-90')} />
        More
      </button>
      {open === 'more' && (
        <RailMenu>
          {more.map((l) => (
            <MenuItem key={l.label} on={active === l.label} onClick={() => run(l)}>
              <l.icon className="w-[18px] h-[18px] text-[#4A5878]" /> {l.label}
            </MenuItem>
          ))}
        </RailMenu>
      )}
      {open && open !== 'more' && flyouts[open]?.(close)}
    </aside>
  );
}
