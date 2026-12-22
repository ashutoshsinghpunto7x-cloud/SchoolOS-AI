import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { SchoolSettings } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useCalmDashboardUi } from '@/hooks/useCalmDashboardUi';
import { useFrontOfficeContacts } from '../../hooks/useFrontOffice';
import { CONTACT_FILTERS, filterContacts, formatPhone, telHref, type ContactFilter } from '../../lib';
import { ContactDialog } from '../ContactDialog';
import { Note, Panel, Segmented, primaryButton } from './ui';

export function ContactsPanel({ settings, onNavigate }: { settings?: SchoolSettings; onNavigate: (path: string) => void }) {
  const [tab, setTab] = useState<'contacts' | 'school'>('contacts');
  return (
    <Panel color="#FFDFC0" label="Contacts" className="pt-[15px] pb-3 px-[18px]">
      <Segmented label="Show" trackColor="#F3BE92" value={tab} onChange={setTab} className="mb-2 shrink-0"
        options={[{ value: 'contacts', label: 'Contacts' }, { value: 'school', label: 'School info' }]} />
      {tab === 'contacts' ? <ContactsTab onNavigate={onNavigate} /> : <SchoolInfo settings={settings} />}
    </Panel>
  );
}

function ContactsTab({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { data, isLoading, isError } = useFrontOfficeContacts();
  const calm = useCalmDashboardUi();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ContactFilter>('all');
  const [adding, setAdding] = useState(false);
  const rows = filterContacts(data ?? [], filter, query);

  return (
    <>
      <div className="flex gap-2 shrink-0">
        <label className={cn('flex-1 min-w-0 h-[42px] px-3.5 flex items-center gap-2.5 bg-white focus-within:ring-2 focus-within:ring-[#C0722F]', calm ? 'rounded-[12px] ring-inset' : 'rounded-full')}>
          <Search className="w-4 h-4 text-[#A85A18] shrink-0" strokeWidth={2.4} />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or work" aria-label="Search contacts by name or work"
            className="w-full min-w-0 bg-transparent text-[15px] text-[#1B2A4E] placeholder:text-[#5F6880] outline-none focus-visible:outline-none" />
        </label>
        <button type="button" onClick={() => setAdding(true)} className={cn(primaryButton, 'h-[42px] px-3.5', calm && 'rounded-[12px]')}>
          <Plus className="w-4 h-4" strokeWidth={2.6} /> Add
        </button>
      </div>
      <div className={cn('mt-2 mb-2 flex gap-1 shrink-0', !calm && 'min-[1400px]:gap-1.5')}>
        {CONTACT_FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}
            className={cn('h-[34px] text-[13px] font-semibold cursor-pointer whitespace-nowrap', calm ? 'px-[7px] rounded-[10px] max-[1399px]:px-[5px] max-[1399px]:text-[11.5px]' : 'px-2 min-[1400px]:px-[9px] rounded-full',
              filter === f.value ? 'bg-[#1B2A4E] text-white' : 'bg-white text-[#1B2A4E] hover:bg-[#FFF4E9]')}>
            {f.label}
          </button>
        ))}
      </div>
      {!data ? <Note>{isLoading ? 'Loading contacts…' : isError ? 'Contacts could not be loaded.' : ''}</Note>
        : rows.length === 0 ? <Note>{query ? `No contact found for “${query}”.` : 'No contacts here yet. Use Add to save one.'}</Note>
        : (
          <ul className="m-0 p-0 pr-1 list-none flex-1 min-h-0 overflow-y-auto">
            {rows.map((c) => (
              <li key={c._id} className={cn('min-h-[51px] py-1 flex items-center justify-between gap-2 border-t', calm ? 'border-[#F3D3B8]' : 'border-[#E9BB92]')}>
                <button type="button" onClick={() => onNavigate('/reception/contacts')} className="min-w-0 text-left cursor-pointer">
                  <span className="block text-[15px] leading-[19px] font-semibold text-[#1B2A4E] truncate" title={c.name}>{c.name}</span>
                  {c.work && <span className="block text-[13px] leading-[16px] text-[#5C3D20] truncate" title={c.work}>{c.work}</span>}
                </button>
                <a href={telHref(c.phone)} className={cn('shrink-0 text-[14px] font-bold tabular-nums hover:underline', c.group === 'emergency' ? 'text-[#A8201A]' : 'text-[#1B2A4E]')}>
                  {formatPhone(c.phone)}
                </a>
              </li>
            ))}
          </ul>
        )}
      {adding && <ContactDialog group={filter === 'all' ? 'vendor' : filter} onClose={() => setAdding(false)} />}
    </>
  );
}

function SchoolInfo({ settings }: { settings?: SchoolSettings }) {
  if (!settings) return <Note>Loading school details…</Note>;
  const b = settings.reportCardBranding ?? {};
  const rows: [string, string | undefined][] = [
    ['School', settings.schoolName],
    ['Principal', b.principalName],
    ['Phone', formatPhone(b.phone)],
    ['Email', b.email],
    ['Website', b.website],
    ['Address', b.address],
    ['Timings', settings.attendanceRules && `${settings.attendanceRules.startTime} to ${settings.attendanceRules.schoolEndTime}`],
  ];
  return (
    <dl className="m-0 flex-1 min-h-0 overflow-y-auto">
      {rows.map(([label, value]) => (
        <div key={label} className="py-2 border-t first:border-t-0 border-[#E9BB92]">
          <dt className="text-[13px] leading-[17px] text-[#5C3D20]">{label}</dt>
          <dd className="m-0 text-[15px] leading-[20px] font-semibold text-[#1B2A4E] break-words">{value || 'Not added yet'}</dd>
        </div>
      ))}
    </dl>
  );
}
