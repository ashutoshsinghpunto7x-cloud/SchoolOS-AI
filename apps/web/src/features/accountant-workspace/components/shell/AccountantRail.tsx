import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { localDateString } from '@/lib/date';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import fnicLogo from '@/assets/illustrations/fnic-logo.jpg';
import { receiptsCenterApi, saveBlob, type PackParts } from '../../api/receipts-center.api';
import { ConcessionDialog } from './ConcessionDialog';
import { MORE_LINKS, RAIL_LINKS, activePath, type AccountantLink } from './accountantNav';

const ROW_HEIGHT = 67;

/** Left icon rail on every accountant page (laptop and desktop only). */
export function AccountantRail() {
  const navigate = useNavigate();
  const location = useLocation();
  const { data: settings } = useSchoolSettings();
  const listRef = useRef<HTMLElement>(null);
  const [fits, setFits] = useState(RAIL_LINKS.length);
  const [open, setOpen] = useState<'more' | 'download' | null>(null);
  const [concession, setConcession] = useState(false);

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
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!(e.target as Element).closest('[data-rail-menu]')) setOpen(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const active = activePath([...RAIL_LINKS, ...MORE_LINKS], location);
  const shown = RAIL_LINKS.slice(0, fits);
  const hidden = [...RAIL_LINKS.slice(fits), ...MORE_LINKS];

  const run = (link: AccountantLink) => {
    if (link.action === 'download') { setOpen((v) => (v === 'download' ? null : 'download')); return; }
    setOpen(null);
    if (link.action === 'concession') setConcession(true);
    else if (link.path) navigate(link.path);
  };

  const tile = (link: AccountantLink, on: boolean, icon?: ReactNode) => (
    <button
      type="button"
      onClick={() => run(link)}
      aria-current={on && link.path ? 'page' : undefined}
      aria-haspopup={link.action === 'download' ? 'menu' : link.action ? 'dialog' : undefined}
      style={{ height: ROW_HEIGHT }}
      className={cn(
        'w-full shrink-0 flex flex-col items-center justify-center gap-1.5 rounded-2xl cursor-pointer transition-colors',
        on ? 'bg-[#E9E4FB]' : 'hover:bg-[#F3F1FC]',
      )}
    >
      {icon ?? <link.icon className="w-[22px] h-[22px] text-[#24479B]" strokeWidth={2} />}
      <span className="text-center text-[13px] leading-[15px] font-medium text-[#1B2A4E]">{link.label}</span>
    </button>
  );

  return (
    <aside className="hidden lg:flex print:hidden w-[108px] shrink-0 flex-col items-center bg-white z-50 font-['DM_Sans',sans-serif]">
      <button type="button" onClick={() => { setOpen(null); navigate('/accountant'); }} aria-label="Home" className="mt-4 mb-1 shrink-0 cursor-pointer">
        <img src={settings?.logoUrl || fnicLogo} alt="School logo" className="w-[60px] h-[60px] object-contain" />
      </button>
      <nav ref={listRef} aria-label="Accounts" className="w-full flex-1 min-h-0 px-1.5 flex flex-col">
        {shown.map((l) => (
          <div key={l.label} className="relative w-full shrink-0" data-rail-menu={l.action === 'download' || undefined}>
            {tile(l, l.path ? active === l.path : l.action === 'download' && open === 'download')}
            {l.action === 'download' && open === 'download' && <DownloadMenu onDone={() => setOpen(null)} />}
          </div>
        ))}
        <div className="relative w-full shrink-0" data-rail-menu>
          <button
            type="button"
            onClick={() => setOpen((v) => (v === 'more' ? null : 'more'))}
            aria-expanded={open === 'more'}
            style={{ height: ROW_HEIGHT }}
            className={cn(
              'w-full flex flex-col items-center justify-center gap-1.5 rounded-2xl cursor-pointer transition-colors',
              open === 'more' ? 'bg-[#E9E4FB]' : 'hover:bg-[#F3F1FC]',
            )}
          >
            <ChevronDown className={cn('w-[22px] h-[22px] text-[#24479B] transition-transform', open === 'more' && '-rotate-90')} />
            <span className="text-[13px] leading-[15px] font-medium text-[#1B2A4E]">More</span>
          </button>
          {open === 'more' && (
            <RailMenu>
              {hidden.map((l) => (
                <MenuItem key={l.label} on={!!l.path && active === l.path} onClick={() => run(l)}>
                  <l.icon className="w-[18px] h-[18px] text-[#24479B]" /> {l.label}
                </MenuItem>
              ))}
            </RailMenu>
          )}
          {open === 'download' && fits < RAIL_LINKS.length && <DownloadMenu onDone={() => setOpen(null)} />}
        </div>
      </nav>
      {concession && <ConcessionDialog onClose={() => setConcession(false)} />}
    </aside>
  );
}

export const RailMenu = ({ children }: { children: ReactNode }) => (
  <div className="absolute left-[calc(100%+10px)] bottom-0 w-[248px] max-h-[70vh] overflow-y-auto rounded-[22px] bg-white p-2 shadow-[0_18px_50px_-12px_rgba(27,42,78,0.35)] ring-1 ring-[#E9E4FB]">
    {children}
  </div>
);

export const MenuItem = ({ on, onClick, disabled, children }: { on?: boolean; onClick: () => void; disabled?: boolean; children: ReactNode }) => (
  <button type="button" onClick={onClick} disabled={disabled}
    className={cn(
      'w-full h-11 px-3 flex items-center gap-3 rounded-[14px] text-left text-[14px] font-medium text-[#1B2A4E] cursor-pointer disabled:opacity-60',
      on ? 'bg-[#E9E4FB]' : 'hover:bg-[#F3F1FC]',
    )}>
    {children}
  </button>
);

const DOWNLOADS: { label: string; range: 'today' | 'month'; parts: PackParts; file: string }[] = [
  { label: "Today's report",        range: 'today', parts: 'report',   file: 'Report' },
  { label: "Today's receipts",      range: 'today', parts: 'receipts', file: 'Receipts' },
  { label: "This month's report",   range: 'month', parts: 'report',   file: 'Report' },
  { label: "This month's receipts", range: 'month', parts: 'receipts', file: 'Receipts' },
];

export function DownloadMenu({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const download = async (d: (typeof DOWNLOADS)[number]) => {
    const to = localDateString();
    const from = d.range === 'today' ? to : `${to.slice(0, 8)}01`;
    setBusy(d.label);
    try {
      saveBlob(await receiptsCenterApi.packBlob(from, to, d.parts), `${d.file}-${from === to ? to : `${from}-to-${to}`}.pdf`);
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not make the PDF');
    } finally { setBusy(null); }
  };
  return (
    <RailMenu>
      {DOWNLOADS.map((d) => (
        <MenuItem key={d.label} disabled={!!busy} onClick={() => void download(d)}>
          {busy === d.label
            ? <Loader2 className="w-[18px] h-[18px] text-[#24479B] animate-spin" />
            : <Download className="w-[18px] h-[18px] text-[#24479B]" />}
          {d.label}
        </MenuItem>
      ))}
    </RailMenu>
  );
}

