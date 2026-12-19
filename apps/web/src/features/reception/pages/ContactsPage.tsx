import { useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { FrontOfficeContact } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { ContactDialog } from '../components/ContactDialog';
import { DeskPage } from '../components/DeskPage';
import { Dialog, Note, primaryButton } from '../components/home/ui';
import { useDeleteContact, useFrontOfficeContacts } from '../hooks/useFrontOffice';
import { CONTACT_FILTERS, filterContacts, formatPhone, telHref, type ContactFilter } from '../lib';

const SOURCE_NOTE = { national: 'National helpline', vendor: 'From the accountant’s vendor list', school: '' } as const;

/** The whole phone book. Only numbers the desk added can be changed here. */
export function ContactsPage() {
  const { data, isLoading, isError } = useFrontOfficeContacts();
  const remove = useDeleteContact();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ContactFilter>('all');
  const [editing, setEditing] = useState<FrontOfficeContact | 'new' | null>(null);
  const [removing, setRemoving] = useState<FrontOfficeContact | null>(null);
  const rows = filterContacts(data ?? [], filter, query);

  const confirmRemove = () => removing && remove.mutate(removing._id, {
    onSuccess: () => { toast.success(`${removing.name} removed`); setRemoving(null); },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'The contact could not be removed.'),
  });

  return (
    <DeskPage
      title="Contacts"
      subtitle="Vendors, emergency numbers and everyone else the school calls."
      action={<button type="button" onClick={() => setEditing('new')} className={primaryButton}><Plus className="w-4 h-4" strokeWidth={2.6} /> Add contact</button>}
    >
      <div className="rounded-[24px] bg-[#FFDFC0] p-4 sm:p-5">
        <div className="flex flex-wrap gap-3">
          <label className="flex-1 min-w-[220px] h-11 px-4 flex items-center gap-2.5 rounded-full bg-white focus-within:ring-2 focus-within:ring-[#C0722F]">
            <Search className="w-4 h-4 text-[#A85A18] shrink-0" strokeWidth={2.4} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, work or phone" aria-label="Search contacts"
              className="w-full min-w-0 bg-transparent text-[15px] text-[#1B2A4E] placeholder:text-[#5F6880] outline-none focus-visible:outline-none" />
          </label>
          <div className="flex gap-1.5">
            {CONTACT_FILTERS.map((f) => (
              <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}
                className={cn('h-11 px-3.5 rounded-full text-[14px] font-semibold cursor-pointer', filter === f.value ? 'bg-[#1B2A4E] text-white' : 'bg-white text-[#1B2A4E] hover:bg-[#FFF4E9]')}>
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {!data ? <Note>{isLoading ? 'Loading contacts…' : isError ? 'Contacts could not be loaded. Check the internet and try again.' : ''}</Note>
          : rows.length === 0 ? <Note>{query ? `No contact found for “${query}”.` : 'No contacts here yet. Use Add contact to save one.'}</Note>
          : (
            <ul className="m-0 mt-3 p-0 list-none rounded-[18px] bg-white px-4">
              {rows.map((c) => (
                <li key={c._id} className="min-h-[62px] py-2 flex items-center gap-3 border-t first:border-t-0 border-[#F3E3D3]">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[16px] leading-5 font-semibold text-[#1B2A4E] truncate">{c.name}</span>
                    <span className="block text-[14px] leading-[19px] text-[#55607A] truncate">{[c.work, SOURCE_NOTE[c.source]].filter(Boolean).join('. ')}</span>
                  </span>
                  <a href={telHref(c.phone)} className={cn('shrink-0 text-[16px] font-bold tabular-nums hover:underline', c.group === 'emergency' ? 'text-[#A8201A]' : 'text-[#1B2A4E]')}>{formatPhone(c.phone)}</a>
                  <span className="w-[84px] shrink-0 flex justify-end">
                    {c.source === 'school' && (
                      <>
                        <button type="button" onClick={() => setEditing(c)} aria-label={`Change ${c.name}`} title="Change"
                          className="w-10 h-10 rounded-full flex items-center justify-center text-[#1B2A4E] hover:bg-[#ECECF8] cursor-pointer"><Pencil className="w-4 h-4" /></button>
                        <button type="button" onClick={() => setRemoving(c)} aria-label={`Remove ${c.name}`} title="Remove"
                          className="w-10 h-10 rounded-full flex items-center justify-center text-[#A8201A] hover:bg-[#FDE9E8] cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
      </div>

      {editing && <ContactDialog contact={editing === 'new' ? undefined : editing} group={filter === 'all' ? 'vendor' : filter} onClose={() => setEditing(null)} />}
      {removing && (
        <Dialog title={`Remove ${removing.name}?`} onClose={() => setRemoving(null)}>
          <p className="m-0 mb-5 text-[15px] text-[#3F4B68]">{formatPhone(removing.phone)} will no longer be in the school’s contacts.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setRemoving(null)} className="flex-1 h-11 rounded-full bg-[#ECECF8] hover:bg-[#DFDFF3] text-[14px] font-bold text-[#1B2A4E] cursor-pointer">Keep</button>
            <button type="button" onClick={confirmRemove} disabled={remove.isPending} className="flex-1 h-11 rounded-full bg-[#B3261E] hover:bg-[#932019] text-[14px] font-bold text-white cursor-pointer disabled:opacity-60">Remove</button>
          </div>
        </Dialog>
      )}
    </DeskPage>
  );
}
