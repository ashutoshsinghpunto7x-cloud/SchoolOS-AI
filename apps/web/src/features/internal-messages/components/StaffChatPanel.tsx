import { useEffect, useMemo, useRef, useState, FormEvent } from 'react';
import { localDateString } from '@/lib/date';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  Check,
  CheckCheck,
  CheckCircle2,
  FileText,
  Loader2,
  MessageSquarePlus,
  Paperclip,
  Phone,
  Pin,
  Search,
  Send,
  Star,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { isPrincipalRole } from '@/features/auth/utils/roleHome';
import { eventsApi } from '@/features/events/api/events.api';
import {
  staffChatApi,
  type ChatAttachment,
  type ChatMessageItem,
  type ChatRoom,
} from '../api/staff-chat.api';
import { extractCalendarEventFromText } from '../utils/chatCalendarSync';
import { ChatMediaView, formatBytes } from './ChatMedia';
import {
  AcknowledgeStatusModal,
  FloatingPlusButton,
  PlusFlowModal,
  type CustomContact,
} from './StaffChatOverlays';
import { GroupInfoDrawer } from './GroupInfoDrawer';

const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
const BLOCKED_EXT = /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|js|jar|sh|apk|dll|html?|svg)$/i;
const kindOf = (mime: string): ChatAttachment['kind'] =>
  mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'file';

const roomsKey = ['staff-chat', 'rooms'] as const;
const unreadKey = ['staff-chat', 'unread'] as const;
const messagesKey = (roomKey: string) => ['staff-chat', 'messages', roomKey] as const;

const PINNED_STORAGE_KEY = 'schoolos:chat:pinned';
const FAVORITES_STORAGE_KEY = 'schoolos:chat:favorites';
const ACK_STORAGE_KEY = 'schoolos:chat:acknowledged';
const CUSTOM_CONTACTS_KEY = 'schoolos:chat:custom_contacts';
const SYNCED_CALENDAR_KEY = 'schoolos:chat:synced_calendar';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export const CHAT_ROLE_SET = new Set([
  'admin', 'principal', 'incharge', 'academic_coordinator', 'teacher',
  'reception', 'accountant', 'operations_manager', 'driver',
]);

const ROLE_LABEL: Record<string, string> = {
  admin: 'Admin', principal: 'Principal', incharge: 'Incharge', academic_coordinator: 'Coordinator',
  teacher: 'Teacher', reception: 'Front Desk', accountant: 'Accountant', operations_manager: 'Operations', driver: 'Driver',
};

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

function Avatar({ name, group, size = 42 }: { name: string; group?: boolean; size?: number }) {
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

type BottomTab = 'chat' | 'groups' | 'contacts';
type ChatFilter = 'all' | 'unread' | 'favorites';

export function StaffChatPanel({ initialRoomKey }: { initialRoomKey?: string | null }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  const me = user?.userId ?? '';
  const isAdmin = user?.role === 'admin';
  const isPrincipal = isPrincipalRole(user?.role) || isAdmin;

  const activeKey = searchParams.get('room') ?? initialRoomKey ?? null;
  const rawView = searchParams.get('view');
  const bottomTab: BottomTab = rawView === 'groups' || rawView === 'contacts' ? rawView : 'chat';

  const setBottomTab = (next: BottomTab) => {
    const p = new URLSearchParams(searchParams);
    if (next === 'chat') p.delete('view');
    else p.set('view', next);
    setSearchParams(p, { replace: true });
  };

  const [filter, setFilter] = useState<ChatFilter>('all');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [plusOpen, setPlusOpen] = useState(false);
  const [ackModalOpen, setAckModalOpen] = useState(false);

  const [pinnedKeys, setPinnedKeys] = useState<string[]>(() => readJson(PINNED_STORAGE_KEY, []));
  const [favoriteKeys, setFavoriteKeys] = useState<string[]>(() => readJson(FAVORITES_STORAGE_KEY, []));
  const [acknowledgedMsgs, setAcknowledgedMsgs] = useState<Record<string, boolean>>(() => readJson(ACK_STORAGE_KEY, {}));
  const [customContacts, setCustomContacts] = useState<CustomContact[]>(() => readJson(CUSTOM_CONTACTS_KEY, []));
  const [groupInfoOpen, setGroupInfoOpen] = useState(false);
  const [syncedCalendarMsgs, setSyncedCalendarMsgs] = useState<Record<string, boolean>>(() => readJson(SYNCED_CALENDAR_KEY, {}));
  const [syncingMsgId, setSyncingMsgId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [staged, setStaged] = useState<{ file: File; url?: string } | null>(null);
  const [uploads, setUploads] = useState<ChatMessageItem[]>([]);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const rooms = useQuery({ queryKey: roomsKey, queryFn: staffChatApi.rooms, refetchInterval: 30_000, refetchOnWindowFocus: true });
  const contacts = rooms.data?.contacts ?? [];
  const contactByKey = useMemo(() => new Map(contacts.map((c) => [c.roomKey, c])), [contacts]);

  // Consider staff members with recent room activity or key leadership roles online for status indicator
  const onlineSet = useMemo(() => {
    const set = new Set<string>();
    const allRooms = rooms.data?.rooms ?? [];
    for (const r of allRooms) {
      if (r.peerUserId && r.lastMessage) {
        const ageMs = Date.now() - new Date(r.lastMessage.createdAt).getTime();
        if (ageMs < 24 * 60 * 60 * 1000) set.add(r.peerUserId);
      }
    }
    for (const c of contacts) {
      if (c.role === 'principal' || c.role === 'admin' || c.role === 'reception') set.add(c.userId);
    }
    return set;
  }, [rooms.data, contacts]);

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

  const togglePin = (roomKey: string) => {
    setPinnedKeys((prev) => {
      const next = prev.includes(roomKey) ? prev.filter((k) => k !== roomKey) : [roomKey, ...prev];
      localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const toggleFavorite = (key: string) => {
    setFavoriteKeys((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [key, ...prev];
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const acknowledgeMsg = async (msgId: string) => {
    setAcknowledgedMsgs((prev) => {
      const next = { ...prev, [msgId]: true };
      localStorage.setItem(ACK_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
    if (!msgId.startsWith('temp-') && !msgId.startsWith('local-') && activeKey) {
      try {
        await staffChatApi.acknowledge(msgId);
        qc.invalidateQueries({ queryKey: messagesKey(activeKey) });
        qc.invalidateQueries({ queryKey: ['staff-chat', 'urgent-pending'] });
      } catch {
        // local optimistic state remains
      }
    }
    toast.success('Principal message acknowledged');
  };

  const handleSyncToCalendar = async (msg: ChatMessageItem) => {
    const detected = extractCalendarEventFromText(msg.body, msg.createdAt);
    if (!detected) return;
    setSyncingMsgId(msg._id);
    try {
      await eventsApi.create({
        title: detected.title,
        description: `Synced from Staff Chat (${msg.senderName}): ${msg.body}`,
        eventType: 'staff_meeting',
        status: 'published',
        startDate: detected.startDate,
        endDate: detected.endDate,
        startTime: detected.startTime,
        endTime: detected.endTime,
        isAllDay: !detected.startTime,
        audience: ['staff'],
      });
      setSyncedCalendarMsgs((prev) => {
        const next = { ...prev, [msg._id]: true };
        localStorage.setItem(SYNCED_CALENDAR_KEY, JSON.stringify(next));
        return next;
      });
      toast.success(`Synced to School Calendar (${detected.label})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not sync to calendar');
    } finally {
      setSyncingMsgId(null);
    }
  };

  const handleSaveContact = (c: Omit<CustomContact, 'id'>) => {
    const entry: CustomContact = { ...c, id: `custom-${Date.now()}` };
    setCustomContacts((prev) => {
      const next = [entry, ...prev];
      localStorage.setItem(CUSTOM_CONTACTS_KEY, JSON.stringify(next));
      return next;
    });
    toast.success(`Saved contact ${entry.firstName} (${entry.department})`);
  };

  const openChat = (roomKey: string) => {
    const p = new URLSearchParams(searchParams);
    p.set('room', roomKey);
    setSearchParams(p);
    setDraft('');
  };

  const closeChat = () => {
    if (searchParams.get('room')) {
      navigate(-1);
    } else {
      const p = new URLSearchParams(searchParams);
      p.delete('room');
      setSearchParams(p);
    }
  };

  // Groups live on the server so every member sees them (they used to be saved
  // only in the creator's browser, so nobody else ever received them).
  const handleCreateGroup = async (name: string, description: string, memberIds: string[]) => {
    try {
      const grp = await staffChatApi.createGroup({ name, description, memberIds });
      await qc.invalidateQueries({ queryKey: roomsKey });
      const p = new URLSearchParams(searchParams);
      p.set('view', 'groups');
      p.set('room', grp.roomKey);
      setSearchParams(p);
      setDraft('');
      toast.success(`Group "${name}" created`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const send = useMutation({
    mutationFn: ({ roomKey, body }: { roomKey: string; body: string }) => staffChatApi.send(roomKey, body),
    onMutate: async ({ roomKey, body }) => {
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

  if (rooms.isLoading) return <div className="flex flex-1 justify-center py-16"><Loader2 className="w-6 h-6 text-[#128C7E] animate-spin" /></div>;
  if (rooms.isError) return <div className="bg-white rounded-2xl border border-gray-200 py-12 text-center text-sm text-red-600">Could not load chats. {(rooms.error as Error).message}</div>;

  const q = search.trim().toLowerCase();
  const pinnedSet = new Set(pinnedKeys);
  const favoriteSet = new Set(favoriteKeys);
  const allRooms = rooms.data?.rooms ?? [];

  // Pin chat stays on top of Chat list; Favorites filter goes to the top Favorites bubble
  const chatList = [...allRooms]
    .sort((a, b) => Number(pinnedSet.has(b.roomKey)) - Number(pinnedSet.has(a.roomKey)))
    .filter((r) => {
      if (filter === 'unread') return r.unreadCount > 0;
      if (filter === 'favorites') return favoriteSet.has(r.roomKey) || (r.peerUserId ? favoriteSet.has(r.peerUserId) : false);
      return true;
    })
    .filter((r) => !q || r.title.toLowerCase().includes(q));

  const groupEntries: Array<{ key: string; roomKey: string; title: string; subtitle: string }> = allRooms
    .filter((r) => r.type === 'group')
    .map((g) => {
      const count = g.memberCount ?? contacts.length + 1;
      return {
        key: g.roomKey,
        roomKey: g.roomKey,
        title: g.title === 'All Staff' ? 'All Teachers & Staff' : g.title,
        subtitle: g.description ? `${g.description} · ${count} members` : `${count} members`,
      };
    })
    .filter((g) => !q || g.title.toLowerCase().includes(q));

  const filteredContacts = contacts.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || (ROLE_LABEL[c.role] ?? '').toLowerCase().includes(q),
  );
  const totalUnread = rooms.data?.totalUnread ?? 0;

  const msgs = [...(messages.data?.messages ?? []), ...uploads.filter((u) => u.roomKey === activeKey)];
  const peerReadAt = messages.data?.peerLastReadAt;
  const isGroup = active?.type === 'group';
  const acknowledgedUserIds = Array.from(
    new Set(
      msgs.flatMap((m) => (m.acknowledgedBy ?? []).map((a) => a.userId)),
    ),
  );

  return (
    <>
      <div className="h-full min-h-0 flex-1 bg-white rounded-none sm:rounded-2xl border-y sm:border border-gray-200 overflow-hidden grid grid-cols-1 md:grid-cols-[360px_1fr]">
        {/* ── Left pane: MESSAGES / GROUPS / CONTACTS + Floating + + Bottom 3-tab bar ── */}
        <div className={`relative min-h-0 flex-col border-r border-gray-200 ${activeKey ? 'hidden md:flex' : 'flex'}`}>
          {/* Header */}
          <div className="h-13 px-4 flex items-center justify-between shrink-0 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <span className="text-lg font-extrabold tracking-tight text-[#1B2A4E] uppercase">
                {bottomTab === 'chat' ? 'Messages' : bottomTab === 'groups' ? 'Groups' : 'Contacts'}
              </span>
              {totalUnread > 0 && <UnreadPill count={totalUnread} />}
            </div>
          </div>

          {/* Search chat or contact */}
          <div className="px-3 pt-2.5 pb-2 shrink-0 space-y-2 border-b border-gray-100">
            <div className="flex items-center gap-2 px-3 h-9 rounded-full bg-[#F0F2F5] border border-gray-200/80">
              <Search className="w-4 h-4 text-gray-500 shrink-0" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search chat or contact"
                className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none"
              />
              {search && (
                <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="cursor-pointer">
                  <X className="w-4 h-4 text-gray-500" />
                </button>
              )}
            </div>

            {bottomTab === 'chat' && (
              <div className="flex gap-1.5">
                {(
                  [
                    { id: 'all' as const, label: 'All' },
                    { id: 'unread' as const, label: `Unread${totalUnread ? ` (${allRooms.filter((r) => r.unreadCount > 0).length})` : ''}` },
                    { id: 'favorites' as const, label: `Favorites${favoriteKeys.length ? ` (${favoriteKeys.length})` : ''}` },
                  ]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      filter === f.id ? 'bg-[#FEF3C7] text-[#B45309] border border-[#F59E0B]/40' : 'bg-[#F0F2F5] text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Main List Area */}
          <div className="flex-1 min-h-0 overflow-y-auto pb-16">
            {bottomTab === 'chat' && (
              <ul>
                {chatList.map((r) => {
                  const lm = r.lastMessage;
                  const mine = lm?.senderUserId === me;
                  const isPinned = pinnedSet.has(r.roomKey);
                  const isFav = favoriteSet.has(r.roomKey) || (r.peerUserId ? favoriteSet.has(r.peerUserId) : false);
                  const preview = lm
                    ? `${mine ? 'You: ' : r.type === 'group' ? `${lm.senderName.split(' ')[0]}: ` : ''}${lm.body}`
                    : r.type === 'group'
                      ? 'Everyone in school staff'
                      : 'Tap to chat';
                  return (
                    <li key={r.roomKey} className="group relative flex items-center border-b border-gray-100/70">
                      <button
                        type="button"
                        onClick={() => openChat(r.roomKey)}
                        className={`flex-1 min-w-0 text-left pl-3 pr-2 py-2.5 flex items-center gap-3 hover:bg-[#F5F6F6] cursor-pointer ${
                          r.roomKey === activeKey ? 'bg-[#F0F2F5]' : ''
                        }`}
                      >
                        <Avatar name={r.title} group={r.type === 'group'} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="text-[14px] font-semibold text-gray-900 truncate flex items-center gap-1">
                              {r.title}
                              {isPinned && <Pin className="w-3 h-3 text-[#F59E0B] shrink-0" />}
                            </span>
                            {lm && (
                              <span className={`text-[11px] shrink-0 ${r.unreadCount ? 'text-[#25D366] font-semibold' : 'text-gray-400'}`}>
                                {listStamp(lm.createdAt)}
                              </span>
                            )}
                          </span>
                          <span className="flex items-center justify-between gap-2 mt-0.5">
                            <span className={`text-[12.5px] truncate ${r.unreadCount ? 'text-gray-900 font-medium' : 'text-gray-500'}`}>
                              {preview}
                            </span>
                            <UnreadPill count={r.unreadCount} />
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleFavorite(r.roomKey)}
                        aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                        title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
                        className={`p-1.5 rounded-full hover:bg-gray-200/70 cursor-pointer ${
                          isFav ? 'text-[#F59E0B]' : 'text-gray-300 group-hover:text-gray-500'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-[#F59E0B]' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePin(r.roomKey)}
                        aria-label={isPinned ? 'Unpin chat' : 'Pin chat'}
                        title={isPinned ? 'Unpin chat' : 'Pin chat to top'}
                        className={`mr-2 p-1.5 rounded-full hover:bg-gray-200/70 cursor-pointer ${
                          isPinned ? 'text-[#1B2A4E]' : 'text-gray-300 group-hover:text-gray-500'
                        }`}
                      >
                        <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-[#1B2A4E]' : ''}`} />
                      </button>
                    </li>
                  );
                })}
                {chatList.length === 0 && (
                  <li className="p-8 text-center text-sm text-gray-400">
                    {filter === 'favorites'
                      ? 'No favorite chats yet. Tap the star icon on any contact or chat.'
                      : filter === 'unread'
                        ? 'No unread chats.'
                        : 'No chats found.'}
                  </li>
                )}
              </ul>
            )}

            {bottomTab === 'groups' && (
              <ul>
                {groupEntries.map((g) => (
                  <li key={g.key} className="border-b border-gray-100/70">
                    <button
                      type="button"
                      onClick={() => openChat(g.roomKey)}
                      className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-[#F5F6F6] cursor-pointer"
                    >
                      <Avatar name={g.title} group />
                      <div className="min-w-0 flex-1">
                        <span className="block text-[14px] font-semibold text-gray-900 truncate">{g.title}</span>
                        <span className="block text-xs text-gray-500 truncate">{g.subtitle}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {bottomTab === 'contacts' && (
              <div>
                <ul>
                  {filteredContacts.map((c) => {
                    const online = onlineSet.has(c.userId);
                    const isFav = favoriteSet.has(c.userId) || favoriteSet.has(c.roomKey);
                    return (
                      <li key={c.userId} className="border-b border-gray-100/70 flex items-center">
                        <button
                          type="button"
                          onClick={() => openChat(c.roomKey)}
                          className="flex-1 min-w-0 text-left pl-4 pr-2 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F5F6F6] cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar name={c.name} size={40} />
                            <div className="min-w-0">
                              <span className="block text-[14px] font-semibold text-gray-900 truncate">{c.name}</span>
                              <span className="block text-xs text-gray-500">{ROLE_LABEL[c.role] ?? 'Staff'}</span>
                            </div>
                          </div>
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${online ? 'bg-emerald-500' : 'bg-red-500'}`}
                            title={online ? 'Online' : 'Offline'}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(c.roomKey)}
                          aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                          title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
                          className={`mr-3 p-1.5 rounded-full hover:bg-gray-200/70 cursor-pointer ${
                            isFav ? 'text-[#F59E0B]' : 'text-gray-300 hover:text-gray-500'
                          }`}
                        >
                          <Star className={`w-4 h-4 ${isFav ? 'fill-[#F59E0B]' : ''}`} />
                        </button>
                      </li>
                    );
                  })}
                  {customContacts.map((c) => (
                    <li key={c.id} className="border-b border-gray-100/70 px-4 py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={`${c.firstName} ${c.lastName}`} size={40} />
                        <div className="min-w-0">
                          <span className="block text-[14px] font-semibold text-gray-900 truncate">
                            {c.firstName} {c.lastName}
                          </span>
                          <span className="block text-xs text-gray-500 truncate">
                            {c.department ? `${c.department} · ` : ''}
                            {c.phone || c.email}
                          </span>
                        </div>
                      </div>
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" title="Offline" />
                    </li>
                  ))}
                </ul>
                <div className="px-4 py-2.5 flex items-center gap-4 text-[11px] text-gray-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" /> Online
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-red-500" /> Offline
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Floating orange + icon */}
          <FloatingPlusButton open={plusOpen} onClick={() => setPlusOpen((v) => !v)} />

          {/* Bottom 3-tab bar: Chat | Groups | Contacts */}
          <div className="h-12 shrink-0 border-t border-gray-200 bg-white grid grid-cols-3 text-xs font-bold">
            {(
              [
                { id: 'chat' as const, label: 'Chat' },
                { id: 'groups' as const, label: 'Groups' },
                { id: 'contacts' as const, label: 'Contacts' },
              ]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setBottomTab(t.id)}
                className={`flex items-center justify-center border-r last:border-r-0 border-gray-200 transition-colors cursor-pointer ${
                  bottomTab === t.id
                    ? 'bg-[#FDE68A] text-[#1B2A4E]'
                    : 'bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── Right pane: conversation ── */}
        <div className={`min-h-0 flex-col ${activeKey ? 'flex' : 'hidden md:flex'}`}>
          {!active ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8 bg-[#F8F9FA]">
              <span className="w-16 h-16 rounded-full bg-[#FEF3C7] flex items-center justify-center">
                <MessageSquarePlus className="w-7 h-7 text-[#D97706]" />
              </span>
              <div className="text-lg font-semibold text-gray-800">Messages</div>
              <p className="text-sm text-gray-500 max-w-xs">
                Pick a chat, group, or contact on the left, or tap the orange + button to start a new chat or group.
              </p>
            </div>
          ) : (
            <>
              {/* Conversation Header: Back, Avatar, Name, Pin, Phone Call, Principal Ack Status */}
              <div className="h-14 px-3 border-b border-gray-200 flex items-center justify-between gap-2 shrink-0 bg-[#F0F2F5]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={closeChat}
                    className="md:hidden p-1.5 -ml-1 rounded-full text-gray-600 hover:bg-black/5 cursor-pointer"
                    aria-label="Back to chats"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => { if (isGroup) setGroupInfoOpen(true); }}
                    className={`flex items-center gap-2.5 min-w-0 text-left ${isGroup ? 'cursor-pointer' : 'cursor-default'}`}
                    title={isGroup ? 'Group info · see members' : undefined}
                  >
                  <Avatar name={active.title} group={isGroup} size={38} />
                  <div className="min-w-0">
                    <div className="text-[15px] font-semibold text-gray-900 truncate">{active.title}</div>
                    <div className="text-xs text-gray-500 truncate">
                      {isGroup
                        ? `${active.memberCount ?? contacts.length + 1} members · tap for group info`
                        : `${ROLE_LABEL[active.peerRole ?? ''] ?? 'Staff'}${
                            active.peerUserId && onlineSet.has(active.peerUserId) ? ' · Online' : ''
                          }`}
                    </div>
                  </div>
                  </button>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {isGroup && (
                    <button
                      type="button"
                      onClick={() => setGroupInfoOpen(true)}
                      title="Group members"
                      aria-label="Group members"
                      className="w-8 h-8 rounded-full bg-white border border-gray-200 text-[#1B2A4E] hover:bg-gray-50 flex items-center justify-center cursor-pointer"
                    >
                      <Users className="w-4 h-4" />
                    </button>
                  )}
                  {isPrincipal && (
                    <button
                      type="button"
                      onClick={() => setAckModalOpen(true)}
                      title="See who acknowledged notifications"
                      className="h-8 px-2.5 rounded-full bg-white border border-gray-200 text-xs font-semibold text-[#1B2A4E] hover:bg-gray-50 flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="hidden sm:inline">Acknowledgements</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => togglePin(active.roomKey)}
                    aria-label="Pin chat"
                    title={pinnedSet.has(active.roomKey) ? 'Unpin chat' : 'Pin chat'}
                    className={`p-2 rounded-full hover:bg-black/5 cursor-pointer ${
                      pinnedSet.has(active.roomKey) ? 'text-[#F59E0B]' : 'text-gray-600'
                    }`}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toast.info(`Calling ${active.title}…`)}
                    aria-label={`Call ${active.title}`}
                    title={`Call ${active.title}`}
                    className="p-2 rounded-full text-[#1B2A4E] hover:bg-black/5 cursor-pointer"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Message Feed */}
              <div
                ref={scrollRef}
                className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-[6%] py-3 flex flex-col gap-1"
                style={{ background: '#EFEAE2', backgroundImage: 'radial-gradient(rgba(0,0,0,0.035) 1px, transparent 1px)', backgroundSize: '18px 18px' }}
              >
                <div className="mt-auto" />
                {messages.isLoading && <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 text-[#128C7E] animate-spin" /></div>}
                {!messages.isLoading && msgs.length === 0 && (
                  <div className="self-center my-6 px-3 py-2 rounded-lg bg-[#FFEECD] text-[12px] text-gray-700 text-center max-w-xs shadow-sm">
                    {isGroup ? (active.custom ? 'Messages here go to the members of this group.' : 'Messages here go to every staff member.') : `This is the start of your private chat with ${active.title}. Say hello 👋`}
                  </div>
                )}
                {msgs.map((m, i) => {
                  const mine = m.senderUserId === me;
                  const prev = msgs[i - 1];
                  const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
                  const firstOfRun = newDay || prev.senderUserId !== m.senderUserId;
                  const pending = m._id.startsWith('temp-');
                  const read = !!peerReadAt && m.createdAt <= peerReadAt;
                  const fromLeadership = !mine && (m.senderRole === 'principal' || m.senderRole === 'incharge' || m.senderRole === 'admin');
                  const isAcked = Boolean(acknowledgedMsgs[m._id]) || Boolean((m.acknowledgedBy ?? []).some((a) => a.userId === me));
                  const detectedEvent = m.body ? extractCalendarEventFromText(m.body, m.createdAt) : null;
                  const isSynced = Boolean(syncedCalendarMsgs[m._id]);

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
                          {m.priority === 'high' && (
                            <div className="mb-1 flex w-fit items-center gap-1 px-1.5 py-0.5 rounded bg-red-50 text-red-700 text-[10.5px] font-bold uppercase tracking-wide">
                              <AlertTriangle className="w-3 h-3" /> High priority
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

                          {/* The link is for that day's task (e.g. its attendance register): once the day is over it would open the wrong day. */}
                          {!mine && m.actionPath && localDateString(new Date(m.createdAt)) < localDateString() && (
                            <p className="clear-both mt-1.5 text-[11.5px] text-gray-500">This reminder was for {dayLabel(new Date(m.createdAt)).toLowerCase() === 'yesterday' ? 'yesterday' : new Date(m.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.</p>
                          )}
                          {!mine && m.actionPath && localDateString(new Date(m.createdAt)) >= localDateString() && (
                            <button
                              type="button"
                              onClick={() => navigate(m.actionPath!)}
                              className="clear-both mt-1.5 w-full inline-flex items-center justify-center gap-1 h-8 rounded-md bg-[#1B2A4E] hover:bg-[#152240] text-white text-[12px] font-semibold cursor-pointer"
                            >
                              Do it now <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Teacher Acknowledge button on Principal/Leadership messages */}
                          {fromLeadership && (
                            <div className="mt-1.5 pt-1 border-t border-gray-100 clear-both">
                              {isAcked ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                  <CheckCircle2 className="w-3 h-3" /> Acknowledged
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void acknowledgeMsg(m._id)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF1F8] hover:bg-[#DCE3F2] text-[#1B2A4E] text-[11px] font-semibold cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3 h-3" /> Acknowledge
                                </button>
                              )}
                            </div>
                          )}

                          {/* AI Calendar Sync chip when date/time/tomorrow is detected */}
                          {detectedEvent && (
                            <div className="mt-1.5 pt-1 border-t border-gray-100/80 clear-both">
                              {isSynced ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                  <CalendarPlus className="w-3 h-3" /> Synced to Calendar ({detectedEvent.label})
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={syncingMsgId === m._id}
                                  onClick={() => void handleSyncToCalendar(m)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200/70 text-[#B45309] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {syncingMsgId === m._id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <CalendarPlus className="w-3 h-3" />
                                  )}
                                  Sync to Calendar · {detectedEvent.label}
                                </button>
                              )}
                            </div>
                          )}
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
                  className="w-11 h-11 rounded-full flex items-center justify-center text-gray-600 hover:bg-black/5 shrink-0 cursor-pointer">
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
                  onFocus={() => {
                    setTimeout(() => {
                      const el = scrollRef.current;
                      if (el) el.scrollTop = el.scrollHeight;
                    }, 150);
                  }}
                  rows={1} maxLength={2000} placeholder={staged ? 'Add a caption' : 'Message'}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
                  className="flex-1 min-w-0 resize-none px-4 py-2.5 text-[15px] rounded-3xl bg-white border-0 focus:outline-none max-h-[120px]"
                />
                <button
                  type="submit" disabled={(!draft.trim() && !staged) || send.isPending} aria-label="Send message"
                  className="w-11 h-11 rounded-full bg-[#00A884] text-white flex items-center justify-center shrink-0 disabled:opacity-40 hover:bg-[#008F72] transition-colors cursor-pointer"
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

      {plusOpen && (
        <PlusFlowModal
          isAdmin={isPrincipal}
          contacts={contacts}
          customContacts={customContacts}
          onlineSet={onlineSet}
          onClose={() => setPlusOpen(false)}
          onStartChat={(rk) => {
            openChat(rk);
            setPlusOpen(false);
          }}
          onSaveContact={handleSaveContact}
          onCreateGroup={(n, d, ids) => { void handleCreateGroup(n, d, ids); }}
        />
      )}

      {groupInfoOpen && active && isGroup && (
        <GroupInfoDrawer
          roomKey={active.roomKey}
          contacts={contacts}
          onClose={() => setGroupInfoOpen(false)}
          onDeleted={() => { setGroupInfoOpen(false); closeChat(); }}
        />
      )}

      {ackModalOpen && (
        <AcknowledgeStatusModal
          contacts={contacts}
          acknowledgedUserIds={acknowledgedUserIds}
          onClose={() => setAckModalOpen(false)}
        />
      )}
    </>
  );
}
