import { useNavigate, useLocation } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { cn } from '@/lib/utils';
import { CHAT_ROLE_SET, useChatUnread } from './StaffChatPanel';

export const staffChatPath = (role?: string) => (role === 'teacher' ? '/teacher/chat' : '/chat');

/** Chat icon with a WhatsApp-style unread-count badge. Renders nothing for roles without staff chat. */
export function StaffChatButton({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const enabled = !!user?.role && CHAT_ROLE_SET.has(user.role);
  const unread = useChatUnread(enabled).data ?? 0;
  if (!enabled) return null;
  const path = staffChatPath(user?.role);
  const active = location.pathname === path;
  const dim = size === 'lg' ? 'w-[46px] h-[46px]' : size === 'md' ? 'w-10 h-10' : 'w-8 h-8';
  const icon = size === 'lg' ? 'w-[22px] h-[22px]' : size === 'md' ? 'w-5 h-5' : 'w-[18px] h-[18px]';
  return (
    <button
      type="button"
      onClick={() => navigate(path)}
      aria-label={unread ? `Staff chat, ${unread} unread messages` : 'Staff chat'}
      title="Staff Chat"
      className={cn(
        'relative rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-all active:scale-95 shadow-xs',
        active ? 'bg-[#1B2A4E] text-white' : 'bg-[#E8EDF8] hover:bg-[#DCE4F5] text-[#1B2A4E]',
        dim, className,
      )}
    >
      <MessageCircle className={icon} strokeWidth={2} />
      {unread > 0 && (
        <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E53935] text-white text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-white tabular-nums">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </button>
  );
}
