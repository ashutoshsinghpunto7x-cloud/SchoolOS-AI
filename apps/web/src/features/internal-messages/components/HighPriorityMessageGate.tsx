import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, Loader2, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { usePendingAcknowledgment, useAcknowledgeMessage } from '../hooks/useInternalMessages';
import { staffChatApi } from '../api/staff-chat.api';
import { CHAT_ROLE_SET } from './StaffChatPanel';
import { staffChatPath } from './StaffChatButton';

export const urgentChatKey = ['staff-chat', 'urgent-pending'] as const;

interface GateItem {
  id: string;
  source: 'inbox' | 'chat';
  senderName: string;
  subject: string;
  body: string;
  actionPath?: string;
  roomKey?: string;
}

// Full-screen blocking popup whenever the signed-in user has an unacknowledged
// HIGH priority message from the principal: either an inbox message or a
// high-priority chat (e.g. the principal's "Remind all" for attendance).
// Nothing else is clickable until "Acknowledged" is pressed — intentionally
// modal, not a toast.
export function HighPriorityMessageGate() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const chatEnabled = isAuthenticated && !!user?.role && CHAT_ROLE_SET.has(user.role);

  const { data: inbox } = usePendingAcknowledgment();
  const { data: chat } = useQuery({
    queryKey: urgentChatKey,
    queryFn: staffChatApi.pendingUrgent,
    enabled: chatEnabled,
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
  });
  const ackInbox = useAcknowledgeMessage();
  const ackChat = useMutation({
    mutationFn: (id: string) => staffChatApi.acknowledgeStrict(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: urgentChatKey });
      qc.invalidateQueries({ queryKey: ['staff-chat'] });
    },
  });
  const [busy, setBusy] = useState(false);

  const items: GateItem[] = [
    ...(chat ?? []).map((m): GateItem => ({
      id: m._id, source: 'chat', senderName: m.senderName, subject: 'Message in your chat',
      body: m.body, actionPath: m.actionPath, roomKey: m.roomKey,
    })),
    ...(inbox ?? []).map((m): GateItem => ({
      id: m._id, source: 'inbox', senderName: m.senderName, subject: m.subject, body: m.body,
    })),
  ];
  if (items.length === 0) return null;
  const item = items[0];

  const acknowledge = async (then?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      if (item.source === 'chat') await ackChat.mutateAsync(item.id);
      else await ackInbox.mutateAsync(item.id);
      if (then) navigate(then);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not acknowledge — please try again');
    } finally {
      setBusy(false);
    }
  };

  const chatPath = item.roomKey ? `${staffChatPath(user?.role)}?room=${encodeURIComponent(item.roomKey)}` : undefined;

  return (
    <div className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center px-4" role="alertdialog" aria-modal="true" aria-labelledby="hp-gate-title">
      <div className="bg-white rounded-2xl max-w-lg w-full p-7 shadow-2xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-2xl bg-red-50 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-6 h-6 text-red-600" />
          </div>
          <div>
            <p className="text-xs font-bold text-red-600 uppercase tracking-wide">High priority</p>
            <p className="text-xs text-gray-500">From {item.senderName}</p>
          </div>
        </div>

        <h2 id="hp-gate-title" className="text-xl font-bold text-gray-900 mb-2">{item.subject}</h2>
        <p className="text-[15px] text-gray-700 whitespace-pre-wrap leading-relaxed mb-6">{item.body}</p>

        {items.length > 1 && (
          <p className="text-xs text-gray-400 mb-4">
            {items.length - 1} more high-priority message{items.length - 1 !== 1 ? 's' : ''} waiting after this one.
          </p>
        )}

        <div className="flex flex-col gap-2">
          {item.actionPath && (
            <button
              type="button"
              onClick={() => void acknowledge(item.actionPath)}
              disabled={busy}
              className="w-full h-12 rounded-xl bg-[#1B2A4E] hover:bg-[#152240] text-base font-bold text-white flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
              Do it now
            </button>
          )}
          <div className="flex gap-2">
            {chatPath && (
              <button
                type="button"
                onClick={() => void acknowledge(chatPath)}
                disabled={busy}
                className="flex-1 h-12 rounded-xl border border-gray-200 hover:bg-gray-50 text-sm font-semibold text-gray-700 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <MessageCircle className="w-4 h-4" /> Open chat
              </button>
            )}
            <button
              type="button"
              onClick={() => void acknowledge()}
              disabled={busy}
              className="flex-1 h-12 rounded-xl bg-red-600 hover:bg-red-700 active:bg-red-800 text-base font-bold text-white flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {busy && !item.actionPath ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Acknowledged
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
