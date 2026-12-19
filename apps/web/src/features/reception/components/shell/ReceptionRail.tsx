import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import fnicLogo from '@/assets/illustrations/fnic-logo.jpg';
import { MORE_LINKS, RAIL_LINKS, activePath, type ReceptionLink } from './receptionNav';

const ROW_HEIGHT = 67;

/** Left icon rail on every receptionist page (laptop and desktop only). */
export function ReceptionRail() {
  const navigate = useNavigate();
  const location = useLocation();
  const { data: settings } = useSchoolSettings();
  const listRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(RAIL_LINKS.length);
  const [moreOpen, setMoreOpen] = useState(false);

  // Short laptop screens cannot hold every shortcut, so the tail moves into "More".
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      setFits(Math.max(1, Math.min(RAIL_LINKS.length, Math.floor(el.clientHeight / ROW_HEIGHT) - 1)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!moreOpen) return;
    const onDown = (e: PointerEvent) => { if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMoreOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreOpen]);

  const hidden = [...RAIL_LINKS.slice(fits), ...MORE_LINKS];
  const active = activePath([...RAIL_LINKS, ...MORE_LINKS].map((l) => l.path), location);
  const go = (path: string) => { setMoreOpen(false); navigate(path); };

  const railButton = (link: ReceptionLink) => (
    <button
      key={link.path}
      type="button"
      onClick={() => go(link.path)}
      aria-current={active === link.path ? 'page' : undefined}
      style={{ height: ROW_HEIGHT }}
      className={cn(
        'w-full shrink-0 flex flex-col items-center justify-center gap-1.5 rounded-2xl cursor-pointer transition-colors',
        active === link.path ? 'bg-[#E9E4FB]' : 'hover:bg-[#F3F1FC]',
      )}
    >
      <link.icon className="w-[22px] h-[22px] text-[#24479B]" strokeWidth={2} />
      <span className="px-1 text-center text-[13px] leading-[15px] font-medium text-[#1B2A4E]">{link.label}</span>
    </button>
  );

  return (
    <aside className="hidden lg:flex print:hidden w-[108px] shrink-0 flex-col items-center bg-white z-30 font-['DM_Sans',sans-serif]">
      <button type="button" onClick={() => go('/reception')} aria-label="Home" className="mt-4 mb-1.5 shrink-0 cursor-pointer">
        <img src={settings?.logoUrl || fnicLogo} alt="School logo" className="w-[60px] h-[60px] object-contain" />
      </button>
      <nav ref={listRef} aria-label="Front desk" className="w-full flex-1 min-h-0 px-2 flex flex-col">
        {RAIL_LINKS.slice(0, fits).map(railButton)}
        <div ref={moreRef} className="relative w-full">
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            style={{ height: ROW_HEIGHT }}
            className={cn(
              'w-full flex flex-col items-center justify-center gap-1.5 rounded-2xl cursor-pointer transition-colors',
              moreOpen ? 'bg-[#E9E4FB]' : 'hover:bg-[#F3F1FC]',
            )}
          >
            <ChevronDown className={cn('w-[22px] h-[22px] text-[#24479B] transition-transform', moreOpen && '-rotate-90')} />
            <span className="text-[13px] leading-[15px] font-medium text-[#1B2A4E]">More</span>
          </button>
          {moreOpen && (
            <div className="absolute left-[calc(100%+10px)] bottom-0 w-[232px] max-h-[70vh] overflow-y-auto rounded-[22px] bg-white p-2 shadow-[0_18px_50px_-12px_rgba(27,42,78,0.35)] ring-1 ring-[#E9E4FB]">
              {hidden.map((l) => (
                <button key={l.path} type="button" onClick={() => go(l.path)}
                  className={cn(
                    'w-full h-11 px-3 flex items-center gap-3 rounded-[14px] text-left text-[14px] font-medium text-[#1B2A4E] cursor-pointer',
                    active === l.path ? 'bg-[#E9E4FB]' : 'hover:bg-[#F3F1FC]',
                  )}>
                  <l.icon className="w-[18px] h-[18px] text-[#24479B]" /> {l.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </nav>
    </aside>
  );
}
