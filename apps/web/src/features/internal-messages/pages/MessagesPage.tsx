import { useMemo, useState, FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { StaffChatPanel, useChatUnread, CHAT_ROLE_SET } from '../components/StaffChatPanel';
import { MessagesSquare, Mail, Send, Loader2, BookmarkPlus, Trash2, Inbox, PenSquare, CheckCircle2, ChevronDown, Search, X } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { isPrincipalRole } from '@/features/auth/utils/roleHome';
import type { InternalMessagePriority, StaffDirectoryEntry, UserRole } from '@schoolos/types';
import {
  useInternalMessages,
  useMarkMessageRead,
  useSentMessages,
  useMessageTemplates,
  useCreateMessageTemplate,
  useDeleteMessageTemplate,
  useStaffDirectory,
  useSendInternalMessage,
} from '../hooks/useInternalMessages';

const ROLE_OPTIONS: Array<{ label: string; value: UserRole }> = [
  { label: 'All Teachers', value: 'teacher' },
  { label: 'All Accountants', value: 'accountant' },
  { label: 'All Front Desk', value: 'reception' },
  { label: 'All Admins', value: 'admin' },
];

// Filter chips for the individual-recipient picker — "Management" groups
// admin + principal since neither role has its own staff-directory bucket.
type RecipientFilter = 'all' | 'teacher' | 'accountant' | 'reception' | 'management';
const RECIPIENT_FILTERS: Array<{ label: string; value: RecipientFilter }> = [
  { label: 'All', value: 'all' },
  { label: 'Teachers', value: 'teacher' },
  { label: 'Accountant', value: 'accountant' },
  { label: 'Front Desk', value: 'reception' },
  { label: 'Management', value: 'management' },
];
function matchesRecipientFilter(role: UserRole, filter: RecipientFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'management') return role === 'admin' || isPrincipalRole(role);
  return role === filter;
}

export const MessagesPage = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canCompose = isPrincipalRole(user?.role) || user?.role === 'admin';
  const canChat = !!user?.role && CHAT_ROLE_SET.has(user.role);
  const chatUnread = useChatUnread(canChat).data ?? 0;
  const rawTab = searchParams.get('tab');
  const tab: 'inbox' | 'compose' | 'chat' =
    rawTab === 'chat' ? 'chat' : rawTab === 'compose' && canCompose ? 'compose' : 'inbox';
  const setTab = (next: 'inbox' | 'compose' | 'chat') => {
    const p = new URLSearchParams(searchParams);
    if (next === 'inbox') p.delete('tab');
    else p.set('tab', next);
    if (next !== 'chat') {
      p.delete('room');
      p.delete('view');
    }
    setSearchParams(p);
  };
  const isChatTab = tab === 'chat' && canChat;

  return (
    <div
      className={
        isChatTab
          ? 'w-full max-w-5xl mx-auto flex flex-col flex-1 min-h-0 px-0 sm:px-4 pt-2 sm:pt-4 pb-0'
          : 'px-3.5 pt-3 pb-24 lg:p-6 max-w-4xl mx-auto lg:pb-6'
      }
    >
      <div className={isChatTab ? 'px-3 pb-2 flex items-center justify-between gap-2 shrink-0 flex-wrap' : 'mb-4'}>
        <div className="flex items-center gap-2">
          <Mail className={isChatTab ? 'w-5 h-5 text-[#1B2A4E]' : 'w-5 h-5 sm:w-6 sm:h-6 text-[#1B2A4E]'} />
          <h1 className={isChatTab ? 'text-lg font-bold text-gray-900' : 'text-xl sm:text-2xl font-bold text-gray-900'}>Messages</h1>
        </div>
        {!isChatTab && (
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5 mb-3">
            {canCompose ? 'Send messages to staff and view your inbox.' : 'Messages from your school administration.'}
          </p>
        )}

        {(canCompose || canChat) && (
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setTab('inbox')}
              className={`px-3 py-1 rounded-full text-xs sm:text-sm font-semibold border transition-colors flex items-center gap-1.5 ${
                tab === 'inbox' ? 'bg-[#1B2A4E] text-white border-[#1B2A4E]' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              <Inbox className="w-3.5 h-3.5" /> Inbox
            </button>
            {canCompose && (
              <button
                onClick={() => setTab('compose')}
                className={`px-3 py-1 rounded-full text-xs sm:text-sm font-semibold border transition-colors flex items-center gap-1.5 ${
                  tab === 'compose' ? 'bg-[#1B2A4E] text-white border-[#1B2A4E]' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <PenSquare className="w-3.5 h-3.5" /> Compose
              </button>
            )}
            {canChat && (
              <button
                onClick={() => setTab('chat')}
                className={`px-3 py-1 rounded-full text-xs sm:text-sm font-semibold border transition-colors flex items-center gap-1.5 ${
                  tab === 'chat' ? 'bg-[#1B2A4E] text-white border-[#1B2A4E]' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <MessagesSquare className="w-3.5 h-3.5" /> Chat
                {chatUnread > 0 && <span className="text-[11px] font-bold bg-red-500 text-white rounded-full px-1.5">{chatUnread}</span>}
              </button>
            )}
          </div>
        )}
      </div>

      {isChatTab ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <StaffChatPanel />
        </div>
      ) : tab === 'compose' && canCompose ? (
        <ComposePanel />
      ) : (
        <InboxPanel />
      )}
    </div>
  );
};

function InboxPanel() {
  const { data, isLoading } = useInternalMessages();
  const markRead = useMarkMessageRead();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-6 h-6 text-[#254A9A] animate-spin" />
      </div>
    );
  }

  if (!data || data.messages.length === 0) {
    return <div className="bg-white rounded-2xl border border-[#E8E2D6] py-16 text-center text-sm text-[#7B859D]">No messages yet.</div>;
  }

  const toggle = (id: string, isRead: boolean) => {
    setExpandedId((prev) => (prev === id ? null : id));
    if (!isRead) markRead.mutate(id);
  };

  return (
    <div className="space-y-2.5">
      {data.messages.map((m) => {
        const isExpanded = expandedId === m._id;
        return (
          <div
            key={m._id}
            className={`bg-white rounded-2xl border transition-all overflow-hidden ${
              isExpanded
                ? 'border-[#254A9A]/40 shadow-sm'
                : m.isRead
                  ? 'border-[#E8E2D6] hover:border-[#1B2A4E]/25'
                  : 'border-blue-200 bg-blue-50/30 hover:border-blue-300'
            }`}
          >
            <button
              type="button"
              onClick={() => toggle(m._id, m.isRead)}
              aria-expanded={isExpanded}
              className="w-full text-left p-4 flex items-start justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  {!m.isRead && (
                    <span className="w-2 h-2 rounded-full bg-[#254A9A] shrink-0" aria-label="Unread" />
                  )}
                  {m.priority === 'high' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-red-50 text-red-600 border border-red-100 shrink-0">
                      High Priority
                    </span>
                  )}
                  <h3 className={`font-bold text-[#1B2A4E] text-sm m-0 ${isExpanded ? '' : 'truncate'}`}>
                    {m.subject}
                  </h3>
                </div>
                {!isExpanded && (
                  <p className="text-sm text-[#55607A] line-clamp-2 m-0">{m.body}</p>
                )}
                <p className="text-xs text-[#7B859D] mt-1.5 m-0">
                  From {m.senderName} · {new Date(m.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 mt-0.5">
                {m.priority === 'high' && m.acknowledgedAt && (
                  <span title="Acknowledged">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  </span>
                )}
                <ChevronDown
                  className={`w-4 h-4 text-[#7B859D] transition-transform duration-200 ${
                    isExpanded ? 'rotate-180 text-[#1B2A4E]' : ''
                  }`}
                />
              </div>
            </button>

            {isExpanded && (
              <div className="px-4 pb-4 pt-3 border-t border-[#EFEAE0] bg-[#FBF8F3]/50">
                <p className="text-sm text-[#1B2A4E] leading-relaxed whitespace-pre-line m-0">
                  {m.body}
                </p>
                {m.priority === 'high' && m.acknowledgedAt && (
                  <p className="text-xs text-emerald-700 font-medium mt-3 m-0 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Acknowledged on {new Date(m.acknowledgedAt).toLocaleString()}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ComposePanel() {
  const { data: staff } = useStaffDirectory();
  const { data: templates } = useMessageTemplates();
  const { data: sent } = useSentMessages();
  const sendMessage = useSendInternalMessage();
  const createTemplate = useCreateMessageTemplate();
  const deleteTemplate = useDeleteMessageTemplate();

  const [recipientMode, setRecipientMode] = useState<'individual' | 'role'>('individual');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [selectedRole, setSelectedRole] = useState<UserRole>('teacher');
  const [staffSearchOpen, setStaffSearchOpen] = useState(false);
  const [staffSearch, setStaffSearch] = useState('');
  const [recipientFilter, setRecipientFilter] = useState<RecipientFilter>('all');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<InternalMessagePriority>('normal');
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [templateTitle, setTemplateTitle] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function applyTemplate(id: string) {
    const t = templates?.find((t) => t._id === id);
    if (!t) return;
    setSubject(t.subject);
    setBody(t.body);
    setPriority(t.priority);
  }

  function toggleUser(id: string) {
    setSelectedUserIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const filteredStaff = useMemo<StaffDirectoryEntry[]>(() => {
    const q = staffSearch.trim().toLowerCase();
    return (staff ?? []).filter((s) =>
      matchesRecipientFilter(s.role, recipientFilter) && (!q || s.name.toLowerCase().includes(q)));
  }, [staff, staffSearch, recipientFilter]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!subject.trim() || !body.trim()) {
      setError('Subject and message body are required.');
      return;
    }
    if (recipientMode === 'individual' && selectedUserIds.length === 0) {
      setError('Select at least one recipient.');
      return;
    }

    try {
      if (saveAsTemplate && templateTitle.trim()) {
        await createTemplate.mutateAsync({ title: templateTitle.trim(), subject: subject.trim(), body: body.trim(), priority });
      }
      const result = await sendMessage.mutateAsync({
        recipientUserIds: recipientMode === 'individual' ? selectedUserIds : undefined,
        recipientRole: recipientMode === 'role' ? selectedRole : undefined,
        subject: subject.trim(),
        body: body.trim(),
        priority,
      });
      setSuccess(`Message sent to ${result.sent} recipient${result.sent !== 1 ? 's' : ''}.`);
      setSubject('');
      setBody('');
      setPriority('normal');
      setSelectedUserIds([]);
      setSaveAsTemplate(false);
      setTemplateTitle('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <form onSubmit={handleSubmit} className="lg:col-span-2 bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
        {templates && templates.length > 0 && (
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1.5">Use a Template</label>
            <select
              onChange={(e) => e.target.value && applyTemplate(e.target.value)}
              defaultValue=""
              className="w-full h-11 px-3.5 rounded-xl border border-gray-200 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#A855F7]"
            >
              <option value="">Select a saved template…</option>
              {templates.map((t) => (
                <option key={t._id} value={t._id}>{t.title}</option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-sm font-bold text-gray-700 mb-1.5">Recipients</label>
          <div className="flex items-center gap-2 mb-2">
            <button
              type="button"
              onClick={() => setRecipientMode('individual')}
              className={`px-3 py-1 rounded-full text-xs font-semibold border ${recipientMode === 'individual' ? 'bg-[#1B2A4E] text-white border-[#1B2A4E]' : 'bg-white text-gray-600 border-gray-200'}`}
            >
              Select Staff
            </button>
            <button
              type="button"
              onClick={() => setRecipientMode('role')}
              className={`px-3 py-1 rounded-full text-xs font-semibold border ${recipientMode === 'role' ? 'bg-[#1B2A4E] text-white border-[#1B2A4E]' : 'bg-white text-gray-600 border-gray-200'}`}
            >
              By Role
            </button>
            {recipientMode === 'individual' && (
              <button
                type="button"
                onClick={() => setStaffSearchOpen((v) => !v)}
                className={`ml-auto p-1.5 rounded-full border transition-colors ${staffSearchOpen ? 'bg-[#EEF1F8] border-[#1B2A4E]/20 text-[#1B2A4E]' : 'bg-white border-gray-200 text-gray-400 hover:text-gray-600'}`}
                title="Search recipients"
                aria-label="Search recipients"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {recipientMode === 'individual' ? (
            <div className="space-y-2">
              {staffSearchOpen && (
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                  <input
                    autoFocus
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                    placeholder="Search by name…"
                    className="w-full h-9 pl-9 pr-8 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B2A4E]/20"
                  />
                  {staffSearch && (
                    <button
                      type="button"
                      onClick={() => setStaffSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {RECIPIENT_FILTERS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setRecipientFilter(f.value)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                      recipientFilter === f.value ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="max-h-40 overflow-y-auto rounded-xl border border-gray-200 p-2 space-y-1">
                {filteredStaff.map((s) => (
                  <label key={s._id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-50 cursor-pointer text-sm">
                    <input type="checkbox" checked={selectedUserIds.includes(s._id)} onChange={() => toggleUser(s._id)} className="rounded" />
                    <span className="font-medium text-gray-800">{s.name}</span>
                    <span className="text-xs text-gray-400 capitalize">({s.role})</span>
                  </label>
                ))}
                {!filteredStaff.length && <p className="text-xs text-gray-400 px-2 py-1">No staff found.</p>}
              </div>
            </div>
          ) : (
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value as UserRole)}
              className="w-full h-11 px-3.5 rounded-xl border border-gray-200 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#A855F7]"
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          )}
        </div>

        <div>
          <label className="block text-sm font-bold text-gray-700 mb-1.5">Subject</label>
          <input
            value={subject} onChange={(e) => setSubject(e.target.value)}
            className="w-full h-11 px-3.5 rounded-xl border border-gray-200 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#A855F7]"
            placeholder="Message subject"
          />
        </div>

        <div>
          <label className="block text-sm font-bold text-gray-700 mb-1.5">Message</label>
          <textarea
            value={body} onChange={(e) => setBody(e.target.value)} rows={5}
            className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#A855F7]"
            placeholder="Write your message…"
          />
        </div>

        <div>
          <label className="block text-sm font-bold text-gray-700 mb-1.5">Priority</label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPriority('normal')}
              className={`px-3.5 py-1.5 rounded-full text-sm font-semibold border ${priority === 'normal' ? 'bg-[#1B2A4E] text-white border-[#1B2A4E]' : 'bg-white text-gray-600 border-gray-200'}`}
            >
              Normal
            </button>
            <button
              type="button"
              onClick={() => setPriority('high')}
              className={`px-3.5 py-1.5 rounded-full text-sm font-semibold border ${priority === 'high' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-gray-600 border-gray-200'}`}
            >
              High Priority
            </button>
          </div>
          {priority === 'high' && (
            <p className="text-xs text-red-500 mt-1.5">Recipients will see a blocking screen requiring acknowledgment.</p>
          )}
        </div>

        <div className="border-t border-gray-100 pt-4">
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input type="checkbox" checked={saveAsTemplate} onChange={(e) => setSaveAsTemplate(e.target.checked)} className="rounded" />
            Save this as a reusable template
          </label>
          {saveAsTemplate && (
            <input
              value={templateTitle} onChange={(e) => setTemplateTitle(e.target.value)}
              className="w-full h-10 mt-2 px-3.5 rounded-xl border border-gray-200 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#A855F7]"
              placeholder="Template name"
            />
          )}
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-3">
            <p className="text-sm font-medium text-red-600">{error}</p>
          </div>
        )}
        {success && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3">
            <p className="text-sm font-medium text-emerald-700">{success}</p>
          </div>
        )}

        <button
          type="submit" disabled={sendMessage.isPending}
          className="w-full h-12 rounded-xl bg-[#1B2A4E] hover:bg-[#2C4177] text-base font-bold text-white flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {sendMessage.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          Send Message
        </button>
      </form>

      <div className="space-y-6">
        <div className="bg-white rounded-2xl border border-gray-200 p-5">
          <h3 className="font-bold text-gray-900 text-sm mb-3 flex items-center gap-1.5">
            <BookmarkPlus className="w-4 h-4 text-gray-400" /> Saved Templates
          </h3>
          {!templates?.length ? (
            <p className="text-xs text-gray-400">No templates saved yet.</p>
          ) : (
            <div className="space-y-2">
              {templates.map((t) => (
                <div key={t._id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-gray-700 truncate">{t.title}</span>
                  <button onClick={() => deleteTemplate.mutate(t._id)} className="text-gray-300 hover:text-red-500 flex-shrink-0">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 p-5">
          <h3 className="font-bold text-gray-900 text-sm mb-3">Recently Sent</h3>
          {!sent?.length ? (
            <p className="text-xs text-gray-400">Nothing sent yet.</p>
          ) : (
            <div className="space-y-3">
              {sent.slice(0, 8).map((m) => (
                <div key={m._id} className="text-sm">
                  <p className="font-semibold text-gray-800 truncate">{m.subject}</p>
                  <p className="text-xs text-gray-400">{new Date(m.createdAt).toLocaleString()}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
