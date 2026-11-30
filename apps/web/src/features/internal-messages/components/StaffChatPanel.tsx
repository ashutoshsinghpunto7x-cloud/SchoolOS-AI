import { useEffect, useMemo, useRef, useState, FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, CheckCheck, FileText, Loader2, MessageSquarePlus, Paperclip, Search, Send, Users, X } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { staffChatApi, type ChatAttachment, type ChatContact, type ChatMessageItem, type ChatRoom } from '../api/staff-chat.api';
import { ChatMediaView, formatBytes } from './ChatMedia';

const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
const BLOCKED_EXT = /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|js|jar|sh|apk|dll|html?|svg)$/i;
const kindOf = (mime: string): ChatAttachment['kind'] =>
  mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'file';

const roomsKey = ['staff-chat', 'rooms'] as const;
const unreadKey = ['staff-chat', 'unread'] as const;
const messagesKey = (roomKey: string) => ['staff-chat', 'messages', roomKey] as const;

export const CHAT_ROLE_SET = new Set([
  'admin', 'principal', 'incharge', 'academic_coordinator', 'teacher',
  'reception', 'accountant', 'operations_manager', 'driver',
]);

const ROLE_LABEL: Record<string, string> = {
  admin: 'Admin', principal: 'Principal', incharge: 'Incharge', academic_coordinator: 'Coordinator',
  teacher: 'Teacher', reception: 'Front Desk', accountant: 'Accountant', operations_manager: 'Operations', driver: 'Driver',
};
const ROLE_ORDER = ['principal', 'incharge', 'admin', 'academic_coordinator', 'accountant', 'reception', 'operations_manager', 'teacher', 'driver'];

const AVATAR_COLORS = ['#25D366', '#128C7E', '#34B7F1', '#7C3AED', '#E11D48', '#F59E0B', '#0EA5E9', '#16A34A', '#DB2777', '#4F46E5'];
const colorFor = (seed: string) => {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
};
const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayLabel = (d: Date) => {
  const today = new Date();
  const yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'long', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
};
/** List-row timestamp: time today, "Yesterday", weekday this week, else date. */
const listStamp = (iso: string) => {
  const d = new Date(iso);
  const label = dayLabel(d);
  if (label === 'Today') return timeOf(iso);
  if (label === 'Yesterday') return label;
  if (Date.now() - d.getTime() < 6 * 86_400_000) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: '2-digit' });
};

/** Total unread chat messages, for topbar / tab badges. */
export function useChatUnread(enabled: boolean) {
  return useQuery({
    queryKey: unreadKey, queryFn: staffChatApi.unread, enabled,
    refetchInterval: 45_000, refetchOnWindowFocus: true, select: (d) => d.totalUnread,
  });
}

function Avatar({ name, group, size = 44 }: { name: string; group?: boolean; size?: number }) {
  return (
    <span
      className="rounded-full flex items-center justify-center shrink-0 text-white font-semibold select-none"
      style={{ width: size, height: size, background: group ? '#1B2A4E' : colorFor(name), fontSize: size * 0.36 }}
    >
      {group ? <Users style={{ width: size * 0.45, height: size * 0.45 }} /> : initialsOf(name)}
    </span>
  );
}

function UnreadPill({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#25D366] text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
      {count > 99 ? '99+' : count}
    </span>
  );
}

export function StaffChatPanel({ initialRoomKey }: { initialRoomKey?: string | null }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const me = user?.userId ?? '';
  const [activeKey, setActiveKey] = useState<string | null>(initialRoomKey ?? null);
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [picking, setPicking] = useState(false);
  const [pickSearch, setPickSearch] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // A file picked (or pasted) but not yet sent, shown above the message box like WhatsApp's preview.
  const [staged, setStaged] = useState<{ file: File; url?: string } | null>(null);
  // Media uploads in flight, kept outside the query cache so the 5s poll can't wipe them.
  const [uploads, setUploads] = useState<ChatMessageItem[]>([]);
  const [mediaError, setMediaError] = useState<string | null>(null);

  useEffect(() => { if (initialRoomKey) setActiveKey(initialRoomKey); }, [initialRoomKey]);

  const rooms = useQuery({ queryKey: roomsKey, queryFn: staffChatApi.rooms, refetchInterval: 30_000, refetchOnWindowFocus: true });
  const contacts = rooms.data?.contacts ?? [];
  const contactByKey = useMemo(() => new Map(contacts.map((c) => [c.roomKey, c])), [contacts]);

  // The open chat may be a staff member you have never messaged — synthesize its header from the contact list.
  const active: ChatRoom | undefined = useMemo(() => {
    if (!activeKey) return undefined;
    const existing = rooms.data?.rooms.find((r) => r.roomKey === activeKey);
    if (existing) return existing;
    const c = contactByKey.get(activeKey);
    return c ? { roomKey: c.roomKey, type: 'direct', title: c.name, peerUserId: c.userId, peerRole: c.role, unreadCount: 0 } : undefined;
  }, [activeKey, rooms.data, contactByKey]);

  const messages = useQuery({
    queryKey: messagesKey(activeKey ?? ''),
    queryFn: () => staffChatApi.messages(activeKey as string),
    enabled: !!activeKey,
    refetchInterval: 8_000,
    refetchOnWindowFocus: true,
  });
  const lastId = messages.data?.messages[messages.data.messages.length - 1]?._id;

  // Fetching a room marks it read on the server, so refresh the list + badge counts.
  useEffect(() => {
    if (!messages.data) return;
    qc.invalidateQueries({ queryKey: roomsKey });
    qc.invalidateQueries({ queryKey: unreadKey });
  }, [lastId, activeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId, activeKey]);
  useEffect(() => { if (activeKey) inputRef.current?.focus(); }, [activeKey]);

  const send = useMutation({
    mutationFn: ({ roomKey, body }: { roomKey: string; body: string }) => staffChatApi.send(roomKey, body),
    onMutate: async ({ roomKey, body }) => {
      // Optimistic bubble so sending feels instant.
      await qc.cancelQueries({ queryKey: messagesKey(roomKey) });
      const temp: ChatMessageItem = {
        _id: `temp-${Date.now()}`, roomKey, senderUserId: me, senderName: 'You', senderRole: user?.role ?? '',
        body, createdAt: new Date().toISOString(),
      };
      qc.setQueryData(messagesKey(roomKey), (old: { messages: ChatMessageItem[]; hasMore: boolean; peerLastReadAt?: string } | undefined) =>
        ({ ...(old ?? { hasMore: false }), messages: [...(old?.messages ?? []), temp] }));
      setDraft('');
    },
    onError: (_e, { body }) => setDraft(body),
    onSettled: (_d, _e, { roomKey }) => {
      qc.invalidateQueries({ queryKey: messagesKey(roomKey) });
      qc.invalidateQueries({ queryKey: roomsKey });
    },
  });
  const stageFile = (file: File | undefined | null) => {
    setMediaError(null);
    if (!file) return;
    if (file.size > MAX_MEDIA_BYTES) { setMediaError(`"${file.name}" is too large. Files up to 25 MB can be sent.`); return; }
    if (BLOCKED_EXT.test(file.name)) { setMediaError('This file type cannot be sent in chat.'); return; }
    setStaged((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      const k = kindOf(file.type);
      return { file, url: k === 'image' || k === 'video' ? URL.createObjectURL(file) : undefined };
    });
    inputRef.current?.focus();
  };
  const clearStaged = () => {
    setStaged((prev) => { if (prev?.url) URL.revokeObjectURL(prev.url); return null; });
    if (fileRef.current) fileRef.current.value = '';
  };
  useEffect(() => { clearStaged(); setMediaError(null); }, [activeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const sendMedia = async (roomKey: string, file: File, caption: string) => {
    const id = `temp-${Date.now()}`;
    const localUrl = URL.createObjectURL(file);
    const mimeType = file.type || 'application/octet-stream';
    setUploads((u) => [...u, {
      _id: id, roomKey, senderUserId: me, senderName: 'You', senderRole: user?.role ?? '', body: caption,
      createdAt: new Date().toISOString(), localUrl, progress: 0,
      attachment: { fileId: '', name: file.name, mimeType, size: file.size, kind: kindOf(mimeType) },
    }]);
    try {
      const saved = await staffChatApi.sendMedia(roomKey, file, caption, (pct) =>
        setUploads((u) => u.map((m) => (m._id === id ? { ...m, progress: Math.min(pct, 99) } : m))));
      // Seed the media cache with the local file so the sent photo doesn't download again.
      if (saved?.attachment) qc.setQueryData(['staff-chat', 'media', roomKey, saved.attachment.fileId], file);
      await qc.invalidateQueries({ queryKey: messagesKey(roomKey) });
      qc.invalidateQueries({ queryKey: roomsKey });
    } catch (err) {
      setMediaError(`Could not send "${file.name}": ${(err as Error).message}`);
    } finally {
      setUploads((u) => u.filter((m) => m._id !== id));
      setTimeout(() => URL.revokeObjectURL(localUrl), 5_000);
    }
  };

  const submit = () => {
    const body = draft.trim();
    if (!activeKey) return;
    if (staged) {
      const { file } = staged;
      clearStaged();
      setDraft('');
      void sendMedia(activeKey, file, body);
      return;
    }
    if (body && !send.isPending) send.mutate({ roomKey: activeKey, body });
  };
  const onSubmit = (e: FormEvent) => { e.preventDefault(); submit(); };

  const openChat = (roomKey: string) => {
    setActiveKey(roomKey);
    setPicking(false);
    setPickSearch('');
    setDraft('');
  };

  if (rooms.isLoading) return <div className="flex flex-1 justify-center py-16"><Loader2 className="w-6 h-6 text-[#128C7E] animate-spin" /></div>;
  if (rooms.isError) return <div className="bg-white rounded-2xl border border-gray-200 py-12 text-center text-sm text-red-600">Could not load chats. {(rooms.error as Error).message}</div>;

  const q = search.trim().toLowerCase();
  const allRooms = rooms.data?.rooms ?? [];
  const list = allRooms
    .filter((r) => (filter === 'unread' ? r.unreadCount > 0 : true))
    .filter((r) => !q || r.title.toLowerCase().includes(q));
  const roomKeys = new Set(allRooms.map((r) => r.roomKey));
  const otherStaff = q ? contacts.filter((c) => !roomKeys.has(c.roomKey) && c.name.toLowerCase().includes(q)) : [];
  const totalUnread = rooms.data?.totalUnread ?? 0;

  const pq = pickSearch.trim().toLowerCase();
  const pickList = contacts.filter((c) => !pq || c.name.toLowerCase().includes(pq) || (ROLE_LABEL[c.role] ?? '').toLowerCase().includes(pq));
  const grouped = ROLE_ORDER.map((role) => ({ role, people: pickList.filter((c) => c.role === role) })).filter((g) => g.people.length);

  const msgs = [...(messages.data?.messages ?? []), ...uploads.filter((u) => u.roomKey === activeKey)];
  const peerReadAt = messages.data?.peerLastReadAt;
  const isGroup = active?.type === 'group';

  const ContactRow = ({ c }: { c: ChatContact }) => (
    <button type="button" onClick={() => openChat(c.roomKey)} className="w-full text-left px-4 py-2.5 flex items-center gap-3 hover:bg-[#F5F6F6]">
      <Avatar name={c.name} size={40} />
      <span className="min-w-0 flex-1 border-b border-gray-100 pb-2.5 -mb-2.5">
        <span className="block text-[15px] text-gray-900 truncate">{c.name}</span>
        <span className="block text-xs text-gray-500">{ROLE_LABEL[c.role] ?? 'Staff'}</span>
      </span>
    </button>
  );

  return (
    <div className="h-full min-h-0 flex-1 bg-white rounded-none sm:rounded-2xl border-y sm:border border-gray-200 overflow-hidden grid grid-cols-1 md:grid-cols-[340px_1fr]">
      {/* ── Left pane: chat list / new-chat picker (hidden on mobile while a chat is open) ── */}
      <div className={`min-h-0 flex-col border-r border-gray-200 ${activeKey ? 'hidden md:flex' : 'flex'}`}>
        {picking ? (
          <>
            <div className="h-14 px-3 flex items-center gap-3 bg-[#008069] text-white shrink-0">
              <button type="button" onClick={() => { setPicking(false); setPickSearch(''); }} aria-label="Back to chats" className="p-1.5 rounded-full hover:bg-white/10">
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <div className="text-[15px] font-semibold leading-tight">New chat</div>
                <div className="text-[11px] text-white/80">{contacts.length} staff members</div>
              </div>
            </div>
            <div className="p-2 shrink-0 border-b border-gray-100">
              <div className="flex items-center gap-2 px-3 h-9 rounded-lg bg-[#F0F2F5]">
                <Search className="w-4 h-4 text-gray-500" />
                <input autoFocus value={pickSearch} onChange={(e) => setPickSearch(e.target.value)} placeholder="Search name or role"
                  className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none" />
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto">
              {!pq && (
                <button type="button" onClick={() => openChat('group')} className="w-full text-left px-4 py-2.5 flex items-center gap-3 hover:bg-[#F5F6F6]">
                  <Avatar name="All Staff" group size={40} />
                  <span className="text-[15px] text-gray-900">All Staff group</span>
                </button>
              )}
              {grouped.map((g) => (
                <div key={g.role}>
                  <div className="px-4 pt-4 pb-1 text-xs font-semibold text-[#008069] uppercase tracking-wide">{ROLE_LABEL[g.role] ?? g.role}</div>
                  {g.people.map((c) => <ContactRow key={c.userId} c={c} />)}
                </div>
              ))}
              {grouped.length === 0 && <p className="p-6 text-center text-sm text-gray-400">No staff found.</p>}
            </div>
          </>
        ) : (
          <>
            <div className="h-14 px-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-xl font-bold text-gray-900">Chats</span>
                {totalUnread > 0 && <UnreadPill count={totalUnread} />}
              </div>
              <button type="button" onClick={() => setPicking(true)} title="New chat" aria-label="Start a new chat"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#008069] hover:bg-[#F0F2F5]">
                <MessageSquarePlus className="w-5 h-5" />
              </button>
            </div>
            <div className="px-3 pb-2 shrink-0 space-y-2">
              <div className="flex items-center gap-2 px-3 h-9 rounded-lg bg-[#F0F2F5]">
                <Search className="w-4 h-4 text-gray-500" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search or start a new chat"
                  className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none" />
                {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><X className="w-4 h-4 text-gray-500" /></button>}
              </div>
              <div className="flex gap-1.5">
                {(['all', 'unread'] as const).map((f) => (
                  <button key={f} type="button" onClick={() => setFilter(f)}
                    className={`px-3 py-1 rounded-full text-xs font-medium ${filter === f ? 'bg-[#D9FDD3] text-[#008069]' : 'bg-[#F0F2F5] text-gray-600 hover:bg-gray-200'}`}>
                    {f === 'all' ? 'All' : `Unread${totalUnread ? ` (${allRooms.filter((r) => r.unreadCount > 0).length})` : ''}`}
                  </button>
                ))}
              </div>
            </div>
            <ul className="flex-1 min-h-0 overflow-y-auto">
              {list.map((r) => {
                const lm = r.lastMessage;
                const mine = lm?.senderUserId === me;
                const preview = lm ? `${mine ? 'You: ' : r.type === 'group' ? `${lm.senderName.split(' ')[0]}: ` : ''}${lm.body}` : r.type === 'group' ? 'Everyone in school staff' : 'Tap to chat';
                return (
                  <li key={r.roomKey}>
                    <button type="button" onClick={() => openChat(r.roomKey)}
                      className={`w-full text-left pl-3 pr-4 py-2.5 flex items-center gap-3 hover:bg-[#F5F6F6] ${r.roomKey === activeKey ? 'bg-[#F0F2F5]' : ''}`}>
                      <Avatar name={r.title} group={r.type === 'group'} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="text-[15px] text-gray-900 truncate">{r.title}</span>
                          {lm && <span className={`text-[11px] shrink-0 ${r.unreadCount ? 'text-[#25D366] font-semibold' : 'text-gray-500'}`}>{listStamp(lm.createdAt)}</span>}
                        </span>
                        <span className="flex items-center justify-between gap-2 mt-0.5">
                          <span className={`text-[13px] truncate ${r.unreadCount ? 'text-gray-900 font-medium' : 'text-gray-500'}`}>{preview}</span>
                          <UnreadPill count={r.unreadCount} />
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {otherStaff.length > 0 && (
                <>
                  <li className="px-4 pt-4 pb-1 text-xs font-semibold text-[#008069] uppercase tracking-wide">Other staff</li>
                  {otherStaff.map((c) => <li key={c.userId}><ContactRow c={c} /></li>)}
                </>
              )}
              {list.length === 0 && otherStaff.length === 0 && (
                <li className="p-6 text-center text-sm text-gray-400">{filter === 'unread' ? 'No unread chats.' : 'No chats found.'}</li>
              )}
              {!q && filter === 'all' && allRooms.length <= 1 && (
                <li className="p-6 text-center">
                  <button type="button" onClick={() => setPicking(true)} className="text-sm font-semibold text-[#008069] hover:underline">
                    Start chatting with any staff member
                  </button>
                </li>
              )}
            </ul>
          </>
        )}
      </div>

      {/* ── Right pane: conversation ── */}
      <div className={`min-h-0 flex-col ${activeKey ? 'flex' : 'hidden md:flex'}`}>
        {!active ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8 bg-[#F8F9FA]">
            <span className="w-16 h-16 rounded-full bg-[#D9FDD3] flex items-center justify-center"><MessageSquarePlus className="w-7 h-7 text-[#008069]" /></span>
            <div className="text-lg font-semibold text-gray-800">Staff Chat</div>
            <p className="text-sm text-gray-500 max-w-xs">Message any staff member privately, or post to the All Staff group. Pick a chat on the left.</p>
          </div>
        ) : (
          <>
            <div className="h-14 px-3 border-b border-gray-200 flex items-center gap-3 shrink-0 bg-[#F0F2F5]">
              <button type="button" onClick={() => setActiveKey(null)} className="md:hidden p-1.5 -ml-1 rounded-full text-gray-600 hover:bg-black/5" aria-label="Back to chats">
                <ArrowLeft className="w-5 h-5" />
              </button>
              <Avatar name={active.title} group={isGroup} size={38} />
              <div className="min-w-0">
                <div className="text-[15px] font-semibold text-gray-900 truncate">{active.title}</div>
                <div className="text-xs text-gray-500 truncate">
                  {isGroup ? `${contacts.length + 1} members · all school staff` : ROLE_LABEL[active.peerRole ?? ''] ?? 'Staff'}
                </div>
              </div>
            </div>
            <div
              ref={scrollRef}
              className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-[6%] py-3 flex flex-col gap-1"
              style={{ background: '#EFEAE2', backgroundImage: 'radial-gradient(rgba(0,0,0,0.035) 1px, transparent 1px)', backgroundSize: '18px 18px' }}
            >
              <div className="mt-auto" />
              {messages.isLoading && <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 text-[#128C7E] animate-spin" /></div>}
              {!messages.isLoading && msgs.length === 0 && (
                <div className="self-center my-6 px-3 py-2 rounded-lg bg-[#FFEECD] text-[12px] text-gray-700 text-center max-w-xs shadow-sm">
                  {isGroup ? 'Messages here go to every staff member.' : `This is the start of your private chat with ${active.title}. Say hello 👋`}
                </div>
              )}
              {msgs.map((m, i) => {
                const mine = m.senderUserId === me;
                const prev = msgs[i - 1];
                const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
                const firstOfRun = newDay || prev.senderUserId !== m.senderUserId;
                const pending = m._id.startsWith('temp-');
                const read = !!peerReadAt && m.createdAt <= peerReadAt;
                return (
                  <div key={m._id} className="flex flex-col">
                    {newDay && (
                      <div className="self-center my-2 px-3 py-1 rounded-lg bg-white/90 text-[11.5px] text-gray-600 shadow-sm">{dayLabel(new Date(m.createdAt))}</div>
                    )}
                    <div className={`flex ${mine ? 'justify-end' : 'justify-start'} ${firstOfRun ? 'mt-1.5' : ''}`}>
                      <div className={`relative max-w-[80%] sm:max-w-[65%] rounded-lg px-2.5 pt-1.5 pb-1 text-[14.2px] leading-[19px] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] ${
                        mine ? 'bg-[#D9FDD3] text-gray-900' : 'bg-white text-gray-900'} ${firstOfRun ? (mine ? 'rounded-tr-none' : 'rounded-tl-none') : ''}`}>
                        {!mine && isGroup && firstOfRun && (
                          <div className="text-[12.5px] font-semibold mb-0.5" style={{ color: colorFor(m.senderName) }}>
                            {m.senderName} <span className="font-normal text-gray-400">· {ROLE_LABEL[m.senderRole] ?? 'Staff'}</span>
                          </div>
                        )}
                        {m.attachment && (
                          <ChatMediaView roomKey={m.roomKey} attachment={m.attachment} localUrl={m.localUrl} progress={m.progress} mine={mine} />
                        )}
                        {m.body && <span className="whitespace-pre-wrap break-words">{m.body}</span>}
                        <span className="inline-flex items-center gap-0.5 float-right ml-2 mt-1.5 -mb-0.5 text-[11px] text-gray-500 select-none">
                          {timeOf(m.createdAt)}
                          {mine && (pending
                            ? <Loader2 className="w-3 h-3 animate-spin" />
                            : !isGroup && read
                              ? <CheckCheck className="w-4 h-4 text-[#53BDEB]" aria-label="Read" />
                              : !isGroup ? <Check className="w-3.5 h-3.5" aria-label="Sent" /> : <CheckCheck className="w-4 h-4" aria-label="Sent" />)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {staged && (
              <div className="shrink-0 px-3 pt-2 bg-[#F0F2F5] flex items-center gap-3 border-t border-gray-200">
                {staged.url && staged.file.type.startsWith('image/') ? (
                  <img src={staged.url} alt="" className="w-14 h-14 rounded-md object-cover" />
                ) : staged.url ? (
                  <video src={staged.url} className="w-14 h-14 rounded-md object-cover bg-black" muted />
                ) : (
                  <span className="w-14 h-14 rounded-md bg-white flex items-center justify-center"><FileText className="w-6 h-6 text-[#E53935]" /></span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-gray-900 truncate">{staged.file.name}</span>
                  <span className="block text-xs text-gray-500">{formatBytes(staged.file.size)} · add a caption below (optional)</span>
                </span>
                <button type="button" onClick={clearStaged} aria-label="Remove attachment" className="p-1.5 rounded-full text-gray-500 hover:bg-black/5"><X className="w-4 h-4" /></button>
              </div>
            )}
            <form onSubmit={onSubmit} className="shrink-0 px-2.5 py-2 bg-[#F0F2F5] flex items-end gap-2">
              <input
                ref={fileRef} type="file" className="hidden"
                accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                onChange={(e) => stageFile(e.target.files?.[0])}
              />
              <button type="button" onClick={() => fileRef.current?.click()} aria-label="Attach photo, video or document" title="Attach photo, video or document"
                className="w-11 h-11 rounded-full flex items-center justify-center text-gray-600 hover:bg-black/5 shrink-0">
                <Paperclip className="w-5 h-5" />
              </button>
              <textarea
                onPaste={(e) => {
                  const f = Array.from(e.clipboardData.files)[0];
                  if (f) { e.preventDefault(); stageFile(f); }
                }}
                ref={inputRef}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                }}
                rows={1} maxLength={2000} placeholder={staged ? 'Add a caption' : 'Type a message'}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
                className="flex-1 min-w-0 resize-none px-4 py-2.5 text-[15px] rounded-3xl bg-white border-0 focus:outline-none max-h-[120px]"
              />
              <button
                type="submit" disabled={(!draft.trim() && !staged) || send.isPending} aria-label="Send message"
                className="w-11 h-11 rounded-full bg-[#00A884] text-white flex items-center justify-center shrink-0 disabled:opacity-40 hover:bg-[#008F72] transition-colors"
              >
                <Send className="w-5 h-5" />
              </button>
            </form>
            {send.isError && <p className="px-4 py-1 text-xs text-red-600 bg-[#F0F2F5]">{(send.error as Error).message}</p>}
            {mediaError && (
              <p className="px-4 py-1 text-xs text-red-600 bg-[#F0F2F5] flex items-center justify-between gap-2">
                {mediaError}
                <button type="button" onClick={() => setMediaError(null)} aria-label="Dismiss"><X className="w-3.5 h-3.5" /></button>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
