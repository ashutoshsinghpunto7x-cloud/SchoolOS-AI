import { useLocation, useNavigate } from 'react-router-dom';
import { Award, Home, IndianRupee, MessageCircle, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useParentLang } from '../lib/ParentLangContext';
import { useSheet } from '../hooks/useSheet';

export function ParentBottomNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const sheet = useSheet();
  const { t } = useParentLang();

  const items: { label: string; icon: LucideIcon; active: boolean; onClick: () => void }[] = [
    { label: t('होम', 'Home'), icon: Home, active: pathname === '/parent', onClick: () => navigate('/parent') },
    { label: t('फ़ीस', 'Fees'), icon: IndianRupee, active: /^\/parent\/(fees|receipts)/.test(pathname), onClick: () => navigate('/parent/fees') },
    { label: t('रिज़ल्ट', 'Results'), icon: Award, active: /^\/parent\/(results|academics)/.test(pathname), onClick: () => navigate('/parent/results') },
    { label: t('संपर्क', 'Contact'), icon: MessageCircle, active: false, onClick: () => sheet.open('contact') },
  ];

  return (
    <nav
      aria-label={t('मुख्य मेन्यू', 'Main menu')}
      className="print:hidden fixed bottom-0 inset-x-0 z-30 px-3 pb-[calc(12px+env(safe-area-inset-bottom))] pointer-events-none"
    >
      <div className="pointer-events-auto max-w-[496px] mx-auto grid grid-cols-4 gap-1 p-1.5 rounded-[26px] bg-[#1B2A4E] shadow-[0_8px_24px_rgba(27,42,78,0.28)]">
        {items.map(({ label, icon: Icon, active, onClick }) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            aria-current={active ? 'page' : undefined}
            className={cn('h-14 rounded-[20px] flex flex-col items-center justify-center gap-0.5 text-sm font-medium text-white transition-colors', active ? 'bg-[#2F4A8A]' : 'hover:bg-white/10')}
          >
            <Icon className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </nav>
  );
}
