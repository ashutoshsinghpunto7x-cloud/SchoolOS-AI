import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import type { FrontOfficeContact, FrontOfficeContactGroup } from '@schoolos/types';
import { useSaveContact } from '../hooks/useFrontOffice';
import { Dialog, Field, inputClass, primaryButton } from './home/ui';

const GROUPS: { value: FrontOfficeContactGroup; label: string }[] = [
  { value: 'vendor', label: 'Vendor' }, { value: 'emergency', label: 'Emergency' }, { value: 'other', label: 'Other' },
];

/** Add a contact, or change one that the desk added before. */
export function ContactDialog({ contact, group = 'vendor', onClose }: {
  contact?: FrontOfficeContact; group?: FrontOfficeContactGroup; onClose: () => void;
}) {
  const save = useSaveContact();
  const [form, setForm] = useState({
    name: contact?.name ?? '', work: contact?.work ?? '', phone: contact?.phone ?? '', group: contact?.group ?? group,
  });
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\+?[\d\s-]{3,18}$/.test(form.phone.trim())) {
      setError('Enter the phone number using digits only, for example 98000 00121.');
      return;
    }
    setError('');
    save.mutate({ id: contact?._id, payload: { ...form, name: form.name.trim(), work: form.work.trim(), phone: form.phone.trim() } }, {
      onSuccess: () => { toast.success(contact ? 'Contact changed' : `${form.name.trim()} added`); onClose(); },
      onError: (err) => setError(err instanceof Error ? err.message : 'The contact could not be saved.'),
    });
  };

  return (
    <Dialog title={contact ? 'Change contact' : 'Add contact'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <input autoFocus required minLength={2} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} placeholder="Ramesh Electricals" />
        </Field>
        <Field label="Work" optional>
          <input maxLength={120} value={form.work} onChange={(e) => setForm({ ...form, work: e.target.value })} className={inputClass} placeholder="Electrician" />
        </Field>
        <Field label="Phone">
          <input required type="tel" maxLength={20} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} placeholder="98000 00121" />
        </Field>
        <fieldset className="m-0 p-0 border-0">
          <legend className="mb-1.5 text-[14px] font-semibold text-[#1B2A4E]">Group</legend>
          <div className="flex gap-2">
            {GROUPS.map((g) => (
              <button key={g.value} type="button" aria-pressed={form.group === g.value} onClick={() => setForm({ ...form, group: g.value })}
                className={`h-10 px-4 rounded-full text-[14px] font-semibold cursor-pointer ${form.group === g.value ? 'bg-[#1B2A4E] text-white' : 'bg-[#ECECF8] text-[#1B2A4E] hover:bg-[#DFDFF3]'}`}>
                {g.label}
              </button>
            ))}
          </div>
        </fieldset>
        {error && <p role="alert" className="m-0 text-[14px] text-[#A8201A]">{error}</p>}
        <button type="submit" disabled={save.isPending} className={`${primaryButton} w-full`}>
          {save.isPending ? 'Saving…' : contact ? 'Save changes' : 'Add contact'}
        </button>
      </form>
    </Dialog>
  );
}
