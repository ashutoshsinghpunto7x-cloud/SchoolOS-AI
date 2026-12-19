import type { ReactNode } from 'react';
import { MessageCircle, Phone } from 'lucide-react';
import logo from '@/assets/illustrations/fnic-logo.webp';
import { StaffAvatar } from '@/components/avatars/StaffAvatarCatalog';
import { ChildPills, LoadError, Loading } from '../components/ui';
import { useContacts } from '../hooks/useContacts';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { clock } from '../lib/parentDates';
import { useParentLang } from '../lib/ParentLangContext';
import { prettyPhone, telLink, tenDigits, whatsappLink } from '../lib/phone';

function ContactCard({ picture, over, name, phone }: { picture: ReactNode; over: string; name: string; phone?: string }) {
  const { t } = useParentLang();
  const digits = tenDigits(phone);
  return (
    <div className="flex items-center gap-3 p-3 rounded-[20px] border border-[#D5E3F5]">
      {picture}
      <div className="min-w-0 flex-1">
        <p className="text-sm text-[#55607A] m-0">{over}</p>
        <p className="text-base font-semibold text-[#1B2A4E] m-0">{name}</p>
        <p className="text-[15px] text-[#38435C] m-0 tabular-nums">
          {digits ? prettyPhone(digits) : t('नंबर अभी नहीं जोड़ा गया', 'Number not added yet')}
        </p>
      </div>
      {digits && (
        <>
          <a href={telLink(digits)} aria-label={t(`${name} को फ़ोन करें`, `Call ${name}`)} className="w-12 h-12 rounded-full bg-[#EEF1F8] text-[#1F4AA0] flex items-center justify-center shrink-0">
            <Phone className="w-5 h-5" aria-hidden="true" />
          </a>
          <a href={whatsappLink(digits)} target="_blank" rel="noopener noreferrer" aria-label={t(`${name} को WhatsApp करें`, `WhatsApp ${name}`)} className="w-12 h-12 rounded-full bg-[#16713F] text-white flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5" aria-hidden="true" />
          </a>
        </>
      )}
    </div>
  );
}

export function ContactSheet() {
  const { activeChild } = useParentWorkspace();
  const { lang, t } = useParentLang();
  const names = useNames();
  const { data, isLoading, isError, refetch } = useContacts(activeChild?._id);

  return (
    <div className="space-y-3">
      <ChildPills />
      {isLoading && <Loading />}
      {isError && <LoadError onRetry={() => void refetch()} />}
      {data && activeChild && (
        <>
          {data.classTeacher && (
            <ContactCard
              picture={<StaffAvatar name={data.classTeacher.name} seed={data.classTeacher.name} size={52} />}
              over={t(`${names.first(activeChild)} के क्लास टीचर`, `${names.first(activeChild)}'s class teacher`)}
              name={names.full(data.classTeacher)}
              phone={data.classTeacher.phone}
            />
          )}
          <ContactCard
            picture={<img src={logo} alt="" className="w-[52px] h-[52px] object-contain shrink-0" />}
            over={t('स्कूल का नंबर', 'School number')}
            name={t('स्कूल रिसेप्शन', 'School reception')}
            phone={data.school.phone}
          />
          <p className="text-[15px] leading-relaxed text-[#55607A] m-0">
            {t(
              `फ़ीस, प्रिंसिपल या किसी भी और काम के लिए स्कूल रिसेप्शन से बात करें। समय: ${clock(data.school.opens, lang)} से ${clock(data.school.closes, lang)}।`,
              `For fees, the principal or anything else, talk to the school reception. Hours: ${clock(data.school.opens, lang)} to ${clock(data.school.closes, lang)}.`,
            )}
          </p>
        </>
      )}
    </div>
  );
}
