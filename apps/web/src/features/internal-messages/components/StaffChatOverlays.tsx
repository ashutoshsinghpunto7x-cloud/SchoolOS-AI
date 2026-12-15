import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  MessageSquarePlus,
  Plus,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ChatContact } from '../api/staff-chat.api';

export interface CustomContact {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  department: string;
}

export interface CustomGroup {
  id: string;
  name: string;
  description: string;
  memberIds: string[];
  roomKey: string;
}

export type PlusFlowStep = 'select' | 'new_chat' | 'new_contact' | 'new_group_members' | 'new_group_name';

const DEPARTMENTS = ['Teaching', 'Administration', 'Accounts', 'Front Desk', 'Transport', 'Support', 'Other'];

interface PlusFlowModalProps {
  isAdmin: boolean;
  contacts: ChatContact[];
  customContacts: CustomContact[];
  onlineSet: Set<string>;
  onClose: () => void;
  onStartChat: (roomKey: string) => void;
  onSaveContact: (c: Omit<CustomContact, 'id'>) => void;
  onCreateGroup: (name: string, description: string, memberIds: string[]) => void;
}

export function PlusFlowModal({
  isAdmin,
  contacts,
  customContacts,
  onlineSet,
  onClose,
  onStartChat,
  onSaveContact,
  onCreateGroup,
}: PlusFlowModalProps) {
  const [step, setStep] = useState<PlusFlowStep>('select');
  const [search, setSearch] = useState('');

  // Lock modal geometry to window.visualViewport so mobile keyboard never pushes or shifts the modal while typing.
  const [vp, setVp] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const syncVp = () => {
      const vv = window.visualViewport;
      if (!vv) return;
      setVp({ top: vv.offsetTop, height: vv.height });
    };
    syncVp();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncVp);
    vv?.addEventListener('scroll', syncVp);
    return () => {
      vv?.removeEventListener('resize', syncVp);
      vv?.removeEventListener('scroll', syncVp);
    };
  }, []);

  // New Contact form state (Admin/Principal only)
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Teaching');

  // New Group 2-step state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');

  const q = search.trim().toLowerCase();
  const filteredContacts = contacts
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.role.toLowerCase().includes(q))
    .sort((a, b) => {
      if (!q) return 0;
      const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
      const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
      return aStarts - bStarts;
    });

  const toggleMember = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSaveContact = () => {
    if (!isAdmin || !firstName.trim()) return;
    onSaveContact({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: phone.trim(),
      email: email.trim(),
      department: department.trim() || 'Other',
    });
    onClose();
  };

  const handleFinishGroup = () => {
    if (!groupName.trim()) return;
    onCreateGroup(groupName.trim(), groupDescription.trim(), selectedIds);
    onClose();
  };

  const renderContactPickerList = () => (
    <>
      <div className="px-4 pt-3 pb-2 shrink-0 space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
          All Contacts ({filteredContacts.length})
        </div>
        <div className="flex items-center gap-2 px-3 h-9 rounded-xl bg-[#F0F2F5] focus-within:ring-2 focus-within:ring-[#F59E0B]/40 transition-all">
          <Search className="w-4 h-4 text-gray-500 transition-transform duration-200" />
          <input
            type="text"
            autoFocus={step === 'new_chat'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contact..."
            className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear contact search"
              className="text-gray-400 hover:text-gray-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5">
        {filteredContacts.map((c) => {
          const online = onlineSet.has(c.userId);
          return (
            <button
              key={c.userId}
              type="button"
              onClick={() => onStartChat(c.roomKey)}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-[#F5F6F6] text-left cursor-pointer transition-colors duration-150"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-full bg-[#1B2A4E] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {c.name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}
                </span>
                <div className="min-w-0">
                  <span className="block text-sm font-medium text-gray-900 truncate">{c.name}</span>
                  <span className="block text-[11px] text-gray-500 capitalize">{c.role}</span>
                </div>
              </div>
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${online ? 'bg-emerald-500' : 'bg-red-500'}`}
                title={online ? 'Online' : 'Offline'}
              />
            </button>
          );
        })}
        {customContacts
          .filter((c) => !q || `${c.firstName} ${c.lastName} ${c.department}`.toLowerCase().includes(q))
          .map((c) => (
            <div
              key={c.id}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-all duration-150"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-full bg-amber-500 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {`${c.firstName[0] ?? ''}${c.lastName[0] ?? ''}`.toUpperCase() || 'C'}
                </span>
                <div className="min-w-0">
                  <span className="block text-sm font-medium text-gray-900 truncate">
                    {c.firstName} {c.lastName}
                  </span>
                  <span className="block text-[11px] text-gray-500 truncate">
                    {c.department ? `${c.department} · ` : ''}
                    {c.phone || c.email}
                  </span>
                </div>
              </div>
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" title="Offline" />
            </div>
          ))}
        {filteredContacts.length === 0 && (
          <div className="py-8 text-center text-xs text-gray-400">No contacts match "{search}"</div>
        )}
      </div>
    </>
  );

  return (
    <div
      className="fixed left-0 right-0 z-50 flex items-start sm:items-center justify-center bg-black/40 p-2 sm:p-4 animate-in fade-in duration-150"
      style={vp ? { top: `${vp.top}px`, height: `${vp.height}px` } : { top: 0, bottom: 0 }}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-full sm:max-h-[85vh] animate-in fade-in duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="h-13 px-4 border-b border-gray-200 flex items-center justify-between bg-[#FBF8F3] shrink-0">
          <div className="flex items-center gap-2">
            {step !== 'select' && (
              <button
                type="button"
                onClick={() =>
                  setStep(step === 'new_group_name' ? 'new_group_members' : 'select')
                }
                aria-label="Back"
                className="p-1.5 -ml-1 rounded-full hover:bg-gray-200/70 text-[#1B2A4E] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <h3 className="text-sm font-bold text-[#1B2A4E]">
              {step === 'select' && 'Select Contact'}
              {step === 'new_chat' && 'New Chat · Pick Contact'}
              {step === 'new_contact' && 'New Contact'}
              {step === 'new_group_members' && 'New Group · Select Members'}
              {step === 'new_group_name' && 'New Group · Details'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-full hover:bg-gray-200/70 text-gray-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step: Select Action / Contact */}
        {step === 'select' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="p-3 border-b border-gray-100 space-y-1.5 shrink-0">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setStep('new_contact')}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-[#FBF8F3] text-left cursor-pointer transition-colors"
                >
                  <span className="w-9 h-9 rounded-full bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0">
                    <UserPlus className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-sm font-semibold text-[#1B2A4E]">New Contact</span>
                    <span className="block text-[11px] text-gray-500">Principal / Admin only · add staff &amp; department</span>
                  </div>
                </button>
              )}
              {/* Only the principal (chat admin) creates groups — the server enforces this too. */}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setStep('new_group_members')}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-[#FBF8F3] text-left cursor-pointer transition-colors"
                >
                  <span className="w-9 h-9 rounded-full bg-[#EEF1F8] text-[#254A9A] flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-sm font-semibold text-[#1B2A4E]">New Group</span>
                    <span className="block text-[11px] text-gray-500">Principal only</span>
                  </div>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStep('new_chat');
                }}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-[#FBF8F3] text-left cursor-pointer transition-colors"
              >
                <span className="w-9 h-9 rounded-full bg-[#D9FDD3] text-[#008069] flex items-center justify-center shrink-0">
                  <MessageSquarePlus className="w-4 h-4" />
                </span>
                <span className="text-sm font-semibold text-[#1B2A4E]">New Chat</span>
              </button>
            </div>

            {renderContactPickerList()}
          </div>
        )}

        {/* Step: New Chat (dedicated contact picker) */}
        {step === 'new_chat' && (
          <div className="flex-1 min-h-0 flex flex-col">
            {renderContactPickerList()}
          </div>
        )}

        {/* Step: New Contact (Admin only, includes Department) */}
        {step === 'new_contact' && isAdmin && (
          <div className="p-4 space-y-3 overflow-y-auto">
            <input
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="First Name *"
              className="w-full h-10 px-3.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#1B2A4E]"
            />
            <input
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Last Name"
              className="w-full h-10 px-3.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#1B2A4E]"
            />
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                Department
              </label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:border-[#1B2A4E]"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone Number"
              className="w-full h-10 px-3.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#1B2A4E]"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="E-mail"
              className="w-full h-10 px-3.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#1B2A4E]"
            />
            <button
              type="button"
              onClick={handleSaveContact}
              disabled={!firstName.trim()}
              className="w-full h-10 rounded-xl bg-[#1B2A4E] hover:bg-[#152240] text-white text-sm font-bold disabled:opacity-40 cursor-pointer"
            >
              SAVE CONTACT
            </button>
          </div>
        )}

        {/* Step: New Group (Select Members) */}
        {step === 'new_group_members' && isAdmin && (
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
              {contacts.map((c) => {
                const checked = selectedIds.includes(c.userId);
                return (
                  <button
                    key={c.userId}
                    type="button"
                    onClick={() => toggleMember(c.userId)}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-[#F5F6F6] text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-[#1B2A4E] text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {c.name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}
                      </span>
                      <span className="text-sm font-medium text-gray-900 truncate">{c.name}</span>
                    </div>
                    <span
                      className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${
                        checked ? 'bg-[#F59E0B] border-[#F59E0B] text-white' : 'border-gray-300 bg-white'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="p-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setStep('new_group_name')}
                disabled={selectedIds.length === 0}
                className="w-full h-10 rounded-xl bg-[#1B2A4E] hover:bg-[#152240] text-white text-sm font-bold disabled:opacity-40 cursor-pointer"
              >
                NEXT ({selectedIds.length} selected)
              </button>
            </div>
          </div>
        )}

        {/* Step: New Group (Group Name & Description) */}
        {step === 'new_group_name' && isAdmin && (
          <div className="p-4 space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-12 h-12 rounded-full bg-[#1B2A4E] text-white flex items-center justify-center shrink-0">
                <Users className="w-6 h-6" />
              </span>
              <input
                type="text"
                autoFocus
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Group Name (e.g. Science Teachers)"
                className="flex-1 h-10 px-3.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#1B2A4E]"
              />
            </div>
            <textarea
              rows={2}
              value={groupDescription}
              onChange={(e) => setGroupDescription(e.target.value)}
              placeholder="Group description (optional — e.g. Exam coordination & daily updates)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#1B2A4E] resize-none"
            />
            <button
              type="button"
              onClick={handleFinishGroup}
              disabled={!groupName.trim()}
              className="w-full h-10 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-white text-sm font-bold disabled:opacity-40 cursor-pointer"
            >
              CREATE GROUP
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

interface AcknowledgeModalProps {
  contacts: ChatContact[];
  acknowledgedUserIds: string[];
  onClose: () => void;
}

/** Principal dashboard view: shows which staff have / haven't acknowledged notifications. */
export function AcknowledgeStatusModal({
  contacts,
  acknowledgedUserIds,
  onClose,
}: AcknowledgeModalProps) {
  const ackSet = new Set(acknowledgedUserIds);
  const acked = contacts.filter((c) => ackSet.has(c.userId));
  const pending = contacts.filter((c) => !ackSet.has(c.userId));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between bg-[#FBF8F3]">
          <div>
            <h3 className="text-sm font-bold text-[#1B2A4E]">Principal Notification Acknowledgements</h3>
            <p className="text-[11px] text-gray-500">
              {acked.length} acknowledged · {pending.length} pending
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-full hover:bg-gray-200/70 text-gray-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 mb-2 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Acknowledged ({acked.length})
            </p>
            {acked.length === 0 ? (
              <p className="text-xs text-gray-400">No acknowledgements yet.</p>
            ) : (
              <div className="space-y-1.5">
                {acked.map((c) => (
                  <div key={c.userId} className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-50/70 text-xs">
                    <span className="font-medium text-gray-900">{c.name}</span>
                    <span className="text-emerald-700 font-semibold">Acknowledged</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 mb-2 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> Not Yet Acknowledged ({pending.length})
            </p>
            {pending.length === 0 ? (
              <p className="text-xs text-gray-400">Everyone has acknowledged.</p>
            ) : (
              <div className="space-y-1.5">
                {pending.map((c) => (
                  <div key={c.userId} className="flex items-center justify-between px-3 py-2 rounded-xl bg-amber-50/70 text-xs">
                    <span className="font-medium text-gray-900">{c.name}</span>
                    <span className="text-amber-700 font-semibold">Pending</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Floating orange `+` button with smooth rotation & scale animation. */
export function FloatingPlusButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="New chat, group or contact"
      title="New chat, group or contact"
      className={`absolute right-4 bottom-16 z-20 w-12 h-12 rounded-full text-white shadow-lg flex items-center justify-center transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer ${
        open ? 'bg-[#1B2A4E] rotate-45' : 'bg-[#F59E0B] hover:bg-[#D97706] rotate-0'
      }`}
    >
      <Plus className="w-6 h-6 transition-transform duration-200" />
    </button>
  );
}
