import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, Search, Trash2, UserPlus, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { staffChatApi, type ChatContact } from '../api/staff-chat.api';

const ROLE_LABEL: Record<string, string> = {
  admin: 'Admin', principal: 'Principal', incharge: 'Incharge', academic_coordinator: 'Academic Coordinator',
  teacher: 'Teacher', reception: 'Front Desk', accountant: 'Accountant', operations_manager: 'Operations', driver: 'Driver',
};

function initials(name: string) {
  return name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '?';
}

/**
 * WhatsApp-style "Group info": the group's name, description and members.
 * Everyone in the chat can see who's in it; only the principal can add or
 * remove members or delete a principal-made group.
 */
export function GroupInfoDrawer({
  roomKey,
  contacts,
  onClose,
  onDeleted,
}: {
  roomKey: string;
  contacts: ChatContact[];
  onClose: () => void;
  onDeleted: () => void;
}) {
  const qc = useQueryClient();
  const infoKey = ['staff-chat', 'members', roomKey] as const;
  const info = useQuery({ queryKey: infoKey, queryFn: () => staffChatApi.members(roomKey) });
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState('');

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: infoKey });
    void qc.invalidateQueries({ queryKey: ['staff-chat', 'rooms'] });
  };

  const save = useMutation({
    mutationFn: (memberIds: string[]) => staffChatApi.updateGroup(roomKey, { memberIds }),
    onSuccess: () => { refresh(); setAdding(false); setPicked([]); toast.success('Group members updated'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => staffChatApi.deleteGroup(roomKey),
    onSuccess: () => { refresh(); toast.success('Group deleted'); onDeleted(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const memberIds = useMemo(() => new Set(info.data?.members.map((m) => m.userId) ?? []), [info.data]);
  const q = search.trim().toLowerCase();
  const candidates = contacts.filter((c) => !memberIds.has(c.userId) && (!q || c.name.toLowerCase().includes(q)));
  const data = info.data;

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/30" onClick={onClose}>
      <aside
        role="dialog"
        aria-label="Group info"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm h-full bg-[#F0F2F5] flex flex-col shadow-2xl"
      >
        <div className="h-14 px-3 bg-white border-b border-gray-200 flex items-center gap-2 shrink-0">
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-full hover:bg-gray-100 cursor-pointer">
            <X className="w-5 h-5 text-gray-600" />
          </button>
          <span className="text-[15px] font-semibold text-gray-900">Group info</span>
        </div>

        {info.isLoading ? (
          <div className="flex-1 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#128C7E]" /></div>
        ) : info.isError || !data ? (
          <p className="p-6 text-sm text-red-600">Could not load the group. {(info.error as Error | null)?.message}</p>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto space-y-2">
            <div className="bg-white px-4 py-5 text-center">
              <span className="mx-auto w-20 h-20 rounded-full bg-[#1B2A4E] text-white flex items-center justify-center">
                <Users className="w-9 h-9" />
              </span>
              <h2 className="mt-3 text-lg font-semibold text-gray-900">{data.name}</h2>
              <p className="text-sm text-gray-500">Group · {data.memberCount} {data.memberCount === 1 ? 'member' : 'members'}</p>
              {data.description && <p className="mt-2 text-sm text-gray-700">{data.description}</p>}
              {data.createdByName && (
                <p className="mt-1 text-[11px] text-gray-400">
                  Created by {data.createdByName}{data.createdAt ? `, ${new Date(data.createdAt).toLocaleDateString('en-IN')}` : ''}
                </p>
              )}
            </div>

            <div className="bg-white">
              <div className="px-4 pt-3 pb-1 text-[13px] font-semibold text-gray-500">{data.memberCount} members</div>

              {data.canManage && !adding && (
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 text-left cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-full bg-[#00A884] text-white flex items-center justify-center"><UserPlus className="w-5 h-5" /></span>
                  <span className="text-[15px] text-gray-900">Add members</span>
                </button>
              )}

              {adding && (
                <div className="px-4 pb-3 space-y-2 border-b border-gray-100">
                  <div className="flex items-center gap-2 h-9 px-3 rounded-lg bg-[#F0F2F5]">
                    <Search className="w-4 h-4 text-gray-400" />
                    <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search staff" className="flex-1 bg-transparent text-sm outline-none" />
                  </div>
                  <ul className="max-h-56 overflow-y-auto">
                    {candidates.length === 0 && <li className="py-3 text-center text-xs text-gray-400">Everyone is already in this group.</li>}
                    {candidates.map((c) => {
                      const on = picked.includes(c.userId);
                      return (
                        <li key={c.userId}>
                          <button
                            type="button"
                            onClick={() => setPicked((p) => (on ? p.filter((x) => x !== c.userId) : [...p, c.userId]))}
                            className="w-full flex items-center gap-3 py-2 text-left cursor-pointer"
                          >
                            <span className={`w-5 h-5 rounded border flex items-center justify-center ${on ? 'bg-[#00A884] border-[#00A884]' : 'border-gray-300'}`}>
                              {on && <Check className="w-3.5 h-3.5 text-white" />}
                            </span>
                            <span className="text-sm text-gray-900 flex-1 truncate">{c.name}</span>
                            <span className="text-[11px] text-gray-400">{ROLE_LABEL[c.role] ?? c.role}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => { setAdding(false); setPicked([]); }} className="flex-1 h-9 rounded-lg border border-gray-200 text-sm cursor-pointer">Cancel</button>
                    <button
                      type="button"
                      disabled={picked.length === 0 || save.isPending}
                      onClick={() => save.mutate([...memberIds, ...picked])}
                      className="flex-1 h-9 rounded-lg bg-[#00A884] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {save.isPending ? 'Saving…' : `Add ${picked.length || ''}`}
                    </button>
                  </div>
                </div>
              )}

              <ul>
                {data.members.map((m) => (
                  <li key={m.userId} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="w-10 h-10 rounded-full bg-[#DFE5E7] text-[#54656F] text-sm font-semibold flex items-center justify-center shrink-0">
                      {initials(m.name)}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] text-gray-900 truncate">{m.isYou ? 'You' : m.name}</span>
                      <span className="block text-xs text-gray-500 truncate">{ROLE_LABEL[m.role] ?? m.role}</span>
                    </span>
                    {m.isAdmin && (
                      <span className="text-[11px] font-semibold text-[#008069] bg-[#D9FDD3] rounded px-1.5 py-0.5 shrink-0">Group admin</span>
                    )}
                    {data.canManage && !m.isAdmin && !m.isYou && (
                      <button
                        type="button"
                        disabled={save.isPending}
                        onClick={() => save.mutate([...memberIds].filter((id) => id !== m.userId))}
                        aria-label={`Remove ${m.name}`}
                        title={`Remove ${m.name}`}
                        className="p-1.5 rounded-full text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {data.canManage && (
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => { if (window.confirm(`Delete the group "${data.name}" for everyone?`)) remove.mutate(); }}
                className="w-full bg-white flex items-center gap-3 px-4 py-3.5 text-red-600 text-[15px] hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="w-5 h-5" /> Delete group
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
