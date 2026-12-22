import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Search, X } from 'lucide-react';
import { goBackOrFallback } from '@/lib/navigation';
import { SiriMiniOrb } from '@/features/companion/CompanionBuddy';
import { StaffChatButton } from '@/features/internal-messages/components/StaffChatButton';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import { PrincipalSearchBar } from '@/features/principal/components/PrincipalSearchBar';

const round = 'w-11 h-11 shrink-0 rounded-full bg-[#ECE9F8] hover:bg-[#DFDFF3] text-[#1B2A4E] flex items-center justify-center cursor-pointer transition-colors';

/** Header of the standard (non-winter) laptop look: today's date, then chat, alerts, assistant and account. */
export function DeskHeader({ home, monthFirst, search, account }: {
  home: string;
  /** Accounts work by the month, so theirs leads with it. */
  monthFirst?: boolean;
  /** Whole-school search, opened from a button or with Ctrl+K. */
  search?: boolean;
  account: ReactNode;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searching, setSearching] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const today = new Date();
  const part = (options: Intl.DateTimeFormatOptions) => today.toLocaleDateString('en-GB', { ...options, timeZone: 'Asia/Kolkata' });
  const day = part({ weekday: 'long', day: 'numeric', month: 'long' }).replace(/^(\w+),? /, '$1, ');

  useEffect(() => { setSearching(false); }, [location.pathname]);
  useEffect(() => { if (searching) searchRef.current?.querySelector('input')?.focus(); }, [searching]);
  useEffect(() => {
    if (!search) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearching(true); }
      if (e.key === 'Escape') setSearching(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [search]);

  return (
    <header className="hidden lg:flex print:hidden h-[76px] shrink-0 items-center gap-4 bg-[#FAF9FE] px-6 relative z-40 font-['DM_Sans',sans-serif]">
      {location.pathname !== home && (
        <button type="button" onClick={() => goBackOrFallback(navigate, home)} aria-label="Go back" title="Back" className={round}>
          <ArrowLeft className="w-5 h-5" />
        </button>
      )}
      <p className="m-0 min-w-0 truncate text-[#1B2A4E]">
        <span className="text-[25px] leading-[34px] font-bold font-['Baloo_2','DM_Sans',sans-serif]">
          {monthFirst ? part({ month: 'long', year: 'numeric' }) : day}
        </span>
        <span className="ml-3 text-[15px] text-[#55607A]">{monthFirst ? day : part({ year: 'numeric' })}</span>
      </p>
      {searching && <div ref={searchRef} className="flex-1 min-w-0"><PrincipalSearchBar /></div>}
      <div className="ml-auto flex items-center gap-2.5 shrink-0">
        {search && (
          <button type="button" onClick={() => setSearching((v) => !v)} aria-label={searching ? 'Close search' : 'Search the school'} title={searching ? 'Close search' : 'Search (Ctrl+K)'} className={round}>
            {searching ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
          </button>
        )}
        <StaffChatButton size="lg" className="!w-11 !h-11 !bg-[#ECE9F8] hover:!bg-[#DFDFF3] !text-[#1B2A4E] !shadow-none" />
        {/* The bell brings its own small square button; make it match its round neighbours. */}
        <div className="[&_button[aria-label=Notifications]]:!w-11 [&_button[aria-label=Notifications]]:!h-11 [&_button[aria-label=Notifications]]:!rounded-full [&_button[aria-label=Notifications]]:!bg-[#ECE9F8] [&_button[aria-label=Notifications]]:!text-[#1B2A4E] [&_button[aria-label=Notifications]]:!border-0 [&_button[aria-label=Notifications]]:!shadow-none [&_button[aria-label=Notifications]]:flex [&_button[aria-label=Notifications]]:items-center [&_button[aria-label=Notifications]]:justify-center">
          <NotificationBell />
        </div>
        <button type="button" data-siri-orb="true" onClick={() => window.dispatchEvent(new CustomEvent('schoolos:toggle-assistant'))}
          aria-label="Open assistant" title="Assistant" className="flex w-11 h-11 rounded-full cursor-pointer">
          <SiriMiniOrb className="!w-11 !h-11" />
        </button>
        {account}
      </div>
    </header>
  );
}
