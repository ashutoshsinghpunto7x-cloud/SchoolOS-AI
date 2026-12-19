import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { SiriMiniOrb } from '@/features/companion/CompanionBuddy';
import { StaffChatButton } from '@/features/internal-messages/components/StaffChatButton';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import { TOP_LINKS, activePath } from './receptionNav';

/** Text menu across the top of every receptionist page (laptop and desktop only). */
export function ReceptionTopNav({ account }: { account: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const active = activePath(TOP_LINKS.map((l) => l.path), location);

  return (
    <header className="hidden lg:flex print:hidden h-[76px] shrink-0 items-center justify-between gap-4 bg-[#FAF9FE] pl-[18px] pr-6 relative z-40 font-['DM_Sans',sans-serif]">
      <nav aria-label="Main" className="flex items-center min-w-0">
        {TOP_LINKS.map((l) => (
          <button
            key={l.path}
            type="button"
            onClick={() => navigate(l.path)}
            aria-current={active === l.path ? 'page' : undefined}
            className={cn(
              'h-11 px-3 xl:px-[18px] rounded-full text-[14px] xl:text-[15px] font-semibold whitespace-nowrap cursor-pointer transition-colors',
              active === l.path ? 'bg-[#1B2A4E] text-white' : 'text-[#1B2A4E] hover:bg-[#ECECF8]',
            )}
          >
            {l.label}
          </button>
        ))}
      </nav>
      <div className="flex items-center gap-2.5 shrink-0">
        <StaffChatButton size="lg" className="!w-11 !h-11 !bg-[#ECECF8] hover:!bg-[#DFDFF3] !text-[#1B2A4E] !shadow-none" />
        {/* The bell brings its own small square button; make it match its round neighbours. */}
        <div className="[&_button[aria-label=Notifications]]:!w-11 [&_button[aria-label=Notifications]]:!h-11 [&_button[aria-label=Notifications]]:!rounded-full [&_button[aria-label=Notifications]]:!bg-[#ECECF8] [&_button[aria-label=Notifications]]:!text-[#1B2A4E] [&_button[aria-label=Notifications]]:!border-0 [&_button[aria-label=Notifications]]:!shadow-none [&_button[aria-label=Notifications]]:flex [&_button[aria-label=Notifications]]:items-center [&_button[aria-label=Notifications]]:justify-center">
          <NotificationBell />
        </div>
        <button
          type="button"
          data-siri-orb="true"
          onClick={() => window.dispatchEvent(new CustomEvent('schoolos:toggle-assistant'))}
          aria-label="Open assistant"
          title="Assistant"
          className="flex w-11 h-11 rounded-full cursor-pointer"
        >
          <SiriMiniOrb className="!w-11 !h-11" />
        </button>
        {account}
      </div>
    </header>
  );
}
