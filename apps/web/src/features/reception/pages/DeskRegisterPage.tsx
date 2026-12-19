import { useState, type FormEvent } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Check, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { DeskRegisterEntry, DeskRegisterKind } from '@schoolos/types';
import { DeskPage } from '../components/DeskPage';
import { Dialog, Field, Note, Segmented, inputClass, primaryButton } from '../components/home/ui';
import { useAddRegisterEntry, useDeleteRegisterEntry, useDeskRegister, useMarkRegisterDone } from '../hooks/useFrontOffice';
import { formatPhone, telHref } from '../lib';

interface RegisterConfig {
  kind: DeskRegisterKind;
  title: string;
  subtitle: string;
  add: string;
  person: string;
  subject: string;
  subjectExample: string;
  /** Offered as one-tap answers under the subject field. */
  subjectChoices?: string[];
  note: string;
  open: string;
  done: string;
  doneAction: string;
  /** Asked when closing an entry; registers without it close in one tap. */
  doneQuestion?: string;
  empty: string;
}

// One page serves all four books: only the words differ.
const REGISTERS: Record<string, RegisterConfig> = {
  calls: {
    kind: 'call', title: 'Call log', subtitle: 'Phone calls received at the desk.', add: 'Add call',
    person: 'Who called', subject: 'What about', subjectExample: 'Asking for the bus timing', note: 'Message for', open: 'To call back', done: 'Finished',
    doneAction: 'Finished', empty: 'No calls waiting for an answer.',
  },
  parcels: {
    kind: 'parcel', title: 'Parcels', subtitle: 'Deliveries kept at the desk until someone collects them.', add: 'Add parcel',
    person: 'Delivered by', subject: 'What is it', subjectExample: 'Books for the library', note: 'For whom', open: 'At the desk', done: 'Collected',
    doneAction: 'Collected', doneQuestion: 'Who collected it?', empty: 'No parcels at the desk.',
  },
  'lost-found': {
    kind: 'lost_found', title: 'Lost and found', subtitle: 'Things handed in at the desk.', add: 'Add item',
    person: 'Who handed it in', subject: 'What is it', subjectExample: 'Blue water bottle', note: 'Where it was found', open: 'At the desk', done: 'Returned',
    doneAction: 'Returned', doneQuestion: 'Who took it back?', empty: 'Nothing is waiting to be claimed.',
  },
  certificates: {
    kind: 'certificate', title: 'Certificates', subtitle: 'Certificates that parents have asked for.', add: 'Add request',
    person: 'Student', subject: 'Certificate', subjectExample: 'Bonafide', subjectChoices: ['Bonafide', 'Transfer', 'Character', 'Fee'],
    note: 'Class and reason', open: 'To make', done: 'Given', doneAction: 'Given', doneQuestion: 'Who received it?', empty: 'No certificates waiting.',
  },
};

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function DeskRegisterPage() {
  const { register = '' } = useParams();
  const config = REGISTERS[register];
  if (!config) return <Navigate to="/reception" replace />;
  // Remount per register so a half-filled form never carries over to another book.
  return <Register key={config.kind} config={config} />;
}

function Register({ config }: { config: RegisterConfig }) {
  const [status, setStatus] = useState<'open' | 'done'>('open');
  const [adding, setAdding] = useState(false);
  const [closing, setClosing] = useState<DeskRegisterEntry | null>(null);
  const { data, isLoading, isError } = useDeskRegister(config.kind, status);
  const markDone = useMarkRegisterDone(config.kind);
  const remove = useDeleteRegisterEntry(config.kind);
  const entries = data?.data ?? [];

  const finish = (entry: DeskRegisterEntry, doneNote?: string) =>
    markDone.mutate({ id: entry._id, doneNote }, {
      onSuccess: () => { toast.success(`${entry.subject}: ${config.done.toLowerCase()}`); setClosing(null); },
      onError: (e) => toast.error(e instanceof Error ? e.message : 'This could not be saved.'),
    });

  const removeEntry = (entry: DeskRegisterEntry) => {
    if (!window.confirm(`Remove “${entry.subject}” from ${config.title.toLowerCase()}?`)) return;
    remove.mutate(entry._id, { onError: (e) => toast.error(e instanceof Error ? e.message : 'This could not be removed.') });
  };

  return (
    <DeskPage
      title={config.title}
      subtitle={config.subtitle}
      action={<button type="button" onClick={() => setAdding(true)} className={primaryButton}><Plus className="w-4 h-4" strokeWidth={2.6} /> {config.add}</button>}
    >
      <div className="rounded-[24px] bg-[#E2D3FE] p-4 sm:p-5">
        <Segmented label="Show" trackColor="#C6B1F2" value={status} onChange={setStatus} className="max-w-[320px]"
          options={[{ value: 'open', label: config.open }, { value: 'done', label: config.done }]} />
        {!data ? <Note>{isLoading ? 'Loading…' : isError ? 'This list could not be loaded. Check the internet and try again.' : ''}</Note>
          : entries.length === 0 ? <Note>{status === 'open' ? config.empty : 'Nothing here yet.'}</Note>
          : (
            <ul className="m-0 mt-3 p-0 list-none rounded-[18px] bg-white px-4">
              {entries.map((e) => (
                <li key={e._id} className="min-h-[72px] py-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t first:border-t-0 border-[#ECE6FA]">
                  <span className="flex-1 min-w-[200px]">
                    <span className="block text-[16px] leading-[21px] font-semibold text-[#1B2A4E]">{e.subject}</span>
                    <span className="block text-[14px] leading-5 text-[#3F4B68]">
                      {config.person}: {e.personName}
                      {e.phone && <>, <a href={telHref(e.phone)} className="font-semibold hover:underline">{formatPhone(e.phone)}</a></>}
                    </span>
                    {e.note && <span className="block text-[14px] leading-5 text-[#3F4B68]">{config.note}: {e.note}</span>}
                  </span>
                  <span className="text-[14px] leading-5 text-[#55607A]">
                    {when(e.createdAt)}
                    {e.status === 'done' && e.doneAt && <span className="block font-semibold text-[#14703F]">{config.done} {when(e.doneAt)}{e.doneNote ? `, ${e.doneNote}` : ''}</span>}
                  </span>
                  {e.status === 'open' && (
                    <button type="button" disabled={markDone.isPending} onClick={() => (config.doneQuestion ? setClosing(e) : finish(e))}
                      className="h-10 px-4 rounded-full bg-[#14703F] hover:bg-[#0F5A32] text-white text-[14px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
                      <Check className="w-4 h-4" strokeWidth={2.6} /> {config.doneAction}
                    </button>
                  )}
                  <button type="button" onClick={() => removeEntry(e)} aria-label={`Remove ${e.subject}`} title="Remove"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-[#A8201A] hover:bg-[#FDE9E8] cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                </li>
              ))}
            </ul>
          )}
      </div>

      {adding && <AddEntry config={config} onClose={() => { setAdding(false); setStatus('open'); }} />}
      {closing && config.doneQuestion && (
        <Dialog title={closing.subject} onClose={() => setClosing(null)}>
          <form onSubmit={(ev) => { ev.preventDefault(); finish(closing, String(new FormData(ev.currentTarget).get('who') ?? '').trim()); }} className="space-y-4">
            <Field label={config.doneQuestion}><input name="who" autoFocus required maxLength={200} className={inputClass} /></Field>
            <button type="submit" disabled={markDone.isPending} className={`${primaryButton} w-full`}>{config.doneAction}</button>
          </form>
        </Dialog>
      )}
    </DeskPage>
  );
}

function AddEntry({ config, onClose }: { config: RegisterConfig; onClose: () => void }) {
  const add = useAddRegisterEntry(config.kind);
  const [form, setForm] = useState({ personName: '', phone: '', subject: '', note: '' });
  const [error, setError] = useState('');
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const clean = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()])) as typeof form;
    add.mutate({ ...clean, phone: clean.phone || undefined, note: clean.note || undefined }, {
      onSuccess: () => { toast.success('Saved'); onClose(); },
      onError: (err) => setError(err instanceof Error ? err.message : 'This could not be saved.'),
    });
  };

  return (
    <Dialog title={config.add} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={config.person}><input autoFocus required minLength={2} maxLength={120} value={form.personName} onChange={set('personName')} className={inputClass} /></Field>
        <Field label="Phone" optional><input type="tel" maxLength={18} pattern="\+?[0-9 \-]{3,18}" title="Digits only" value={form.phone} onChange={set('phone')} className={inputClass} /></Field>
        <div>
          <Field label={config.subject}><input required minLength={2} maxLength={200} value={form.subject} onChange={set('subject')} placeholder={config.subjectExample} className={inputClass} /></Field>
          {config.subjectChoices && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {config.subjectChoices.map((c) => (
                <button key={c} type="button" onClick={() => setForm({ ...form, subject: c })} className="h-9 px-3.5 rounded-full bg-[#EDE7FD] hover:bg-[#E0D6FB] text-[14px] font-semibold text-[#1B2A4E] cursor-pointer">{c}</button>
              ))}
            </div>
          )}
        </div>
        <Field label={config.note} optional><input maxLength={500} value={form.note} onChange={set('note')} className={inputClass} /></Field>
        {error && <p role="alert" className="m-0 text-[14px] text-[#A8201A]">{error}</p>}
        <button type="submit" disabled={add.isPending} className={`${primaryButton} w-full`}>{add.isPending ? 'Saving…' : 'Save'}</button>
      </form>
    </Dialog>
  );
}
