import { useEffect, useRef, useState, FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Send, Users, User as UserIcon } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { staffChatApi, type ChatRoom } from '../api/staff-chat.api';

const roomsKey = ['staff-chat', 'rooms'] as const;
const messagesKey = (roomKey: string) => ['staff-chat', 'messages', roomKey] as const;

const fmtTime = (iso: string) => {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`;
};

/** Unread chat count, for the Chat tab badge. */
export function useChatUnread(enabled: boolean) {
  return useQuery({ queryKey: roomsKey, queryFn: staffChatApi.rooms, enabled, refetchInterval: 30_000, select: (d) => d.totalUnread });
}

export function StaffChatPanel() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const isTeacher = user?.role === 'teacher';

  const rooms = useQuery({ queryKey: roomsKey, queryFn: staffChatApi.rooms, refetchInterval: 15_000 });
  const active: ChatRoom | undefined = rooms.data?.rooms.find((r) => r.roomKey === activeKey);

  const messages = useQuery({
    queryKey: messagesKey(activeKey ?? ''),
    queryFn: () => staffChatApi.messages(activeKey as string),
    enabled: !!activeKey,
    refetchInterval: 8_000,
  });
  const messageCount = messages.data?.messages.length;

  // Fetching a room marks it read on the server, so refresh the unread counts.
  useEffect(() => {
    if (messages.data) qc.invalidateQueries({ queryKey: roomsKey });
  }, [messageCount, activeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { bottomRef.current?.scrollIntoView({ block: 'end' }); }, [messageCount, activeKey]);

  const send = useMutation({
    mutationFn: (body: string) => staffChatApi.send(activeKey as string, body),
    onSuccess: () => {
      setDraft('');
      qc.invalidateQueries({ queryKey: messagesKey(activeKey as string) });
      qc.invalidateQueries({ queryKey: roomsKey });
    },
  });
  const submit = () => {
    const body = draft.trim();
    if (body && !send.isPending) send.mutate(body);
  };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); submit(); };

  if (rooms.isLoading) return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 text-blue-500 animate-spin" /></div>;
  if (rooms.isError) return <div className="bg-white rounded-2xl border border-gray-200 py-12 text-center text-sm text-red-600">Could not load chats.</div>;

  const list = (rooms.data?.rooms ?? []).filter((r) => r.title.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="h-full min-h-0 flex-1 bg-white rounded-none sm:rounded-2xl border-y sm:border border-gray-200 overflow-hidden grid grid-cols-1 md:grid-cols-[280px_1fr]">
      {/* Room list: hidden on mobile while a conversation is open */}
      <div className={`min-h-0 flex-col border-r border-gray-100 ${activeKey ? 'hidden md:flex' : 'flex'}`}>
        {!isTeacher && (
          <div className="p-3 border-b border-gray-100 shrink-0">
            <input
              value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search teachers"
              className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-200"
            />
          </div>
        )}
        <ul className="flex-1 min-h-0 overflow-y-auto">
          {list.map((r) => (
            <li key={r.roomKey}>
              <button
                type="button" onClick={() => setActiveKey(r.roomKey)}
                className={`w-full text-left px-4 py-3 flex items-start gap-3 border-b border-gray-50 hover:bg-gray-50 ${r.roomKey === activeKey ? 'bg-blue-50/60' : ''}`}
              >
                <span className="mt-0.5 w-9 h-9 rounded-full bg-[#1B2A4E]/10 text-[#1B2A4E] flex items-center justify-center shrink-0">
                  {r.type === 'group' ? <Users className="w-4 h-4" /> : <UserIcon className="w-4 h-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-gray-900 truncate">{r.title}</span>
                    {r.unreadCount > 0 && (
                      <span className="text-[11px] font-bold bg-red-500 text-white rounded-full px-1.5 min-w-[18px] text-center">{r.unreadCount}</span>
                    )}
                  </span>
                  <span className="block text-xs text-gray-500 truncate">
                    {r.lastMessage ? `${r.lastMessage.senderName.split(' ')[0]}: ${r.lastMessage.body}` : 'No messages yet'}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="p-6 text-center text-sm text-gray-400">No chats found.</li>}
        </ul>
      </div>

      {/* Conversation */}
      <div className={`min-h-0 flex-col ${activeKey ? 'flex' : 'hidden md:flex'}`}>
        {!active ? (
          <div className="flex-1 flex items-center justify-center text-sm text-gray-400 p-8">Select a chat to start talking.</div>
        ) : (
          <>
            <div className="px-4 py-2.5 border-b border-gray-100 flex items-center gap-2 shrink-0 bg-white">
              <button type="button" onClick={() => setActiveKey(null)} className="md:hidden p-1 -ml-1 text-gray-500" aria-label="Back to chats">
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <div className="text-sm font-bold text-gray-900 truncate">{active.title}</div>
                <div className="text-xs text-gray-400 truncate">
                  {active.type === 'group'
                    ? 'Everyone: principal, admin and all teachers'
                    : isTeacher ? 'Private with school administration' : 'Private thread with this teacher'}
                </div>
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2 bg-gray-50/50 flex flex-col">
              <div className="mt-auto" />
              {messages.isLoading && <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 text-blue-500 animate-spin" /></div>}
              {messageCount === 0 && <p className="text-center text-sm text-gray-400 py-8">No messages yet. Say hello.</p>}
              {messages.data?.messages.map((m) => {
                const mine = m.senderUserId === user?.userId;
                return (
                  <div key={m._id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm ${mine ? 'bg-[#1B2A4E] text-white rounded-br-sm' : 'bg-white border border-gray-200 text-gray-900 rounded-bl-sm'}`}>
                      {!mine && <div className="text-[11px] font-semibold text-blue-700 mb-0.5">{m.senderName}</div>}
                      <div className="whitespace-pre-wrap break-words">{m.body}</div>
                      <div className={`text-[10px] mt-1 text-right ${mine ? 'text-white/60' : 'text-gray-400'}`}>{fmtTime(m.createdAt)}</div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>
            <form onSubmit={onSubmit} className="shrink-0 p-2.5 sm:p-3 border-t border-gray-100 bg-white flex items-end gap-2">
              <textarea
                value={draft} onChange={(e) => setDraft(e.target.value)} rows={1} maxLength={2000} placeholder="Type a message"
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
                className="flex-1 min-w-0 resize-none px-3 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#1B2A4E]/20"
              />
              <button
                type="submit" disabled={!draft.trim() || send.isPending}
                className="h-10 px-4 rounded-xl bg-[#1B2A4E] text-white text-sm font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                {send.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send
              </button>
            </form>
            {send.isError && <p className="px-4 pb-2 text-xs text-red-600">{(send.error as Error).message}</p>}
          </>
        )}
      </div>
    </div>
  );
}
