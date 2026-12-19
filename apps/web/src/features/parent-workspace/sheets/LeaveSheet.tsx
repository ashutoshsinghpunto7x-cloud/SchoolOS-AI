import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, ChildPills, LoadError, Loading } from '../components/ui';
import { useContacts } from '../hooks/useContacts';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { dayMonth, todayIso } from '../lib/parentDates';
import { useParentLang } from '../lib/ParentLangContext';
import { tenDigits, whatsappLink } from '../lib/phone';

const REASONS = [
  { id: 'ill', hi: 'तबीयत ठीक नहीं', en: 'Not well' },
  { id: 'family', hi: 'घर का काम', en: 'Family work' },
  { id: 'travel', hi: 'बाहर जाना है', en: 'Travelling' },
  { id: 'other', hi: 'दूसरा कारण', en: 'Other' },
];

const FIELD = 'w-full h-12 px-3 rounded-xl border border-[#B9C8E0] bg-white text-base text-[#1B2A4E]';

/** Writes the leave message; the parent sends it from their own WhatsApp. */
export function LeaveSheet() {
  const { data: workspace, activeChild } = useParentWorkspace();
  const { lang, t } = useParentLang();
  const names = useNames();
  const contacts = useContacts(activeChild?._id);
  const today = todayIso();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [reason, setReason] = useState<string | null>(null);
  const [own, setOwn] = useState('');

  const teacherPhone = tenDigits(contacts.data?.classTeacher?.phone);
  const phone = teacherPhone ?? tenDigits(contacts.data?.school.phone);
  const picked = REASONS.find((r) => r.id === reason);
  const why = reason === 'other' ? own.trim() : picked?.[lang] ?? '';

  const message = () => {
    const child = names.full(activeChild!);
    const cls = `${activeChild!.grade}-${activeChild!.section}`;
    const parent = workspace ? names.full(workspace.parent) : '';
    const days = from === to ? dayMonth(from, lang) : t(`${dayMonth(from, lang)} से ${dayMonth(to, lang)} तक`, `${dayMonth(from, lang)} to ${dayMonth(to, lang)}`);
    return t(
      `नमस्ते जी, कक्षा ${cls} से ${child} को ${days} की छुट्टी चाहिए। कारण: ${why}। कृपया स्वीकार करें।\n- ${parent}`,
      `Hello, ${child} of class ${cls} needs leave for ${days}. Reason: ${why}. Please approve.\n- ${parent}`,
    );
  };

  return (
    <div className="space-y-4">
      <ChildPills />
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-[15px] font-semibold text-[#1B2A4E]">
          {t('किस दिन से', 'From')}
          <input type="date" value={from} min={today} className={cn(FIELD, 'mt-1')}
            onChange={(e) => { const v = e.target.value || today; setFrom(v); if (to < v) setTo(v); }} />
        </label>
        <label className="block text-[15px] font-semibold text-[#1B2A4E]">
          {t('किस दिन तक', 'To')}
          <input type="date" value={to} min={from} className={cn(FIELD, 'mt-1')} onChange={(e) => setTo(e.target.value || from)} />
        </label>
      </div>
      <fieldset className="border-0 p-0 m-0">
        <legend className="text-[15px] font-semibold text-[#1B2A4E] mb-2">{t('कारण', 'Reason')}</legend>
        <div className="flex flex-wrap gap-2">
          {REASONS.map((r) => (
            <button key={r.id} type="button" aria-pressed={reason === r.id} onClick={() => setReason(r.id)}
              className={cn('min-h-[44px] px-4 rounded-full border text-[15px] font-medium', reason === r.id ? 'bg-[#1B2A4E] border-[#1B2A4E] text-white' : 'bg-white border-[#B9C8E0] text-[#1B2A4E]')}>
              {r[lang]}
            </button>
          ))}
        </div>
        {reason === 'other' && (
          <input value={own} onChange={(e) => setOwn(e.target.value)} maxLength={120} autoFocus
            aria-label={t('कारण लिखें', 'Write the reason')} placeholder={t('कारण लिखें', 'Write the reason')} className={cn(FIELD, 'mt-3')} />
        )}
      </fieldset>

      {contacts.isLoading && <Loading rows={1} />}
      {contacts.isError && <LoadError onRetry={() => void contacts.refetch()} />}
      {contacts.data && (phone ? (
        <>
          <Button disabled={!why} onClick={() => window.open(whatsappLink(phone, message()), '_blank', 'noopener')}>
            <MessageCircle className="w-5 h-5" aria-hidden="true" />
            {t('WhatsApp पर भेजें', 'Send on WhatsApp')}
          </Button>
          <p className="text-[15px] text-[#55607A] m-0">
            {teacherPhone
              ? t('संदेश क्लास टीचर के लिए लिखा हुआ खुलेगा। भेजना आपको है।', 'The message opens ready for the class teacher. You press send.')
              : t('संदेश स्कूल रिसेप्शन के लिए लिखा हुआ खुलेगा। भेजना आपको है।', 'The message opens ready for the school reception. You press send.')}
          </p>
        </>
      ) : (
        <p className="text-[15px] text-[#55607A] m-0">
          {t('स्कूल का नंबर अभी नहीं जोड़ा गया है। छुट्टी के लिए स्कूल में बताएँ।', 'The school number is not added yet. Please tell the school about the leave.')}
        </p>
      ))}
    </div>
  );
}
