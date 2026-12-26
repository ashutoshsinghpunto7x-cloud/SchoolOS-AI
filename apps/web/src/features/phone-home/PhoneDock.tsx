import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Calendar, Database, FileText, Grip, Home, IndianRupee, LayoutGrid, LogIn, ShoppingCart, CheckSquare,
} from 'lucide-react';
import type { UserRole } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useChatUnread } from '@/features/internal-messages/components/StaffChatPanel';
import { BarsIcon, openPhoneMenu } from './ui';
import './phoneHome.css';

interface Item { label: string; path: string; icon: ReactNode; also?: string[] }
const I = 'w-[18px] h-[18px]';
const S = 1.9;

const PRINCIPAL: Item[] = [
  { label: 'Home', path: '/principal', icon: <Home className={I} strokeWidth={S} /> },
  { label: 'Attendance', path: '/attendance', icon: <CheckSquare className={I} strokeWidth={S} /> },
  { label: 'Leave', path: '/principal/leave-approvals', icon: <LogIn className={I} strokeWidth={S} /> },
  { label: 'Calendar', path: '/calendar', icon: <Calendar className={I} strokeWidth={S} /> },
];
const ITEMS: Partial<Record<UserRole, Item[]>> = {
  principal: PRINCIPAL,
  incharge: PRINCIPAL,
  accountant: [
    { label: 'Home', path: '/accountant', icon: <Home className={I} strokeWidth={S} /> },
    { label: 'Fees', path: '/accountant/pending-fees', also: ['/accountant/collect-fee', '/accountant/fee-records'], icon: <IndianRupee className={I} strokeWidth={S} /> },
    { label: 'Invoices', path: '/accountant?tab=invoice', icon: <FileText className={I} strokeWidth={S} /> },
    { label: 'Reports', path: '/accountant/reports', also: ['/accountant/financial-reports'], icon: <BarsIcon className={I} strokeWidth={S} /> },
  ],
  admin: [
    { label: 'Home', path: '/administration', icon: <Home className={I} strokeWidth={S} /> },
    { label: 'Orders', path: '/operations/purchase-orders', icon: <ShoppingCart className={I} strokeWidth={S} /> },
    { label: 'Finance', path: '/fees', icon: <Database className={I} strokeWidth={S} /> },
    { label: 'Reports', path: '/reports', icon: <BarsIcon className={I} strokeWidth={S} /> },
  ],
};
const HOMES = new Set(['/principal', '/accountant', '/administration']);

export function PhoneDock({ role, overHome }: { role: UserRole; overHome: boolean }) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const unread = useChatUnread(true).data ?? 0;
  const tab = new URLSearchParams(search).get('tab');

  const isActive = (it: Item) => {
    if (it.path.includes('?')) return pathname === '/accountant' && tab === 'invoice';
    if (HOMES.has(it.path)) return pathname === it.path && !tab;
    return [it.path, ...(it.also ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));
  };
  const cell = 'relative w-[62px] h-[47px] rounded-[13px] flex flex-col items-center justify-center gap-[3px] text-[11px] leading-[13px] font-medium active:scale-95 transition-transform';

  return (
    <footer className={cn('ph shrink-0 px-[7px] pt-2', !overHome && 'ph-bg')} style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }}>
      <nav aria-label="Main" className="ph-card !rounded-[18px] h-[61px] px-[9px] flex items-center justify-between">
        {(ITEMS[role] ?? []).map((it) => {
          const on = isActive(it);
          return (
            <button key={it.label} type="button" onClick={() => navigate(it.path)} aria-current={on ? 'page' : undefined} className={cn(cell, on && 'ph-navy')}>
              {it.icon}{it.label}
            </button>
          );
        })}
        <button type="button" onClick={() => openPhoneMenu()} aria-haspopup="dialog" aria-label={unread ? `More, ${unread} unread chat messages` : 'More'} className={cell}>
          {role === 'admin' ? <LayoutGrid className={I} strokeWidth={S} /> : <Grip className={I} strokeWidth={2.6} />}
          More
          {unread > 0 && <span className="absolute top-0.5 right-3 w-2 h-2 rounded-full bg-[#ff7a1a]" />}
        </button>
      </nav>
    </footer>
  );
}
