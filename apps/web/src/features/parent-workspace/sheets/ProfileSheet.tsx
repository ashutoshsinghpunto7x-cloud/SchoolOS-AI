import { Headphones, LogOut, MessageSquarePlus } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { openFeedback } from '@/features/feedback/openFeedback';
import { SUPPORT_PHONE } from '@/lib/support';
import { KidAvatar } from '../components/KidAvatar';
import { Row } from '../components/ui';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { useSheet } from '../hooks/useSheet';
import { useParentLang } from '../lib/ParentLangContext';
import { prettyPhone, telLink } from '../lib/phone';

export function ProfileSheet() {
  const { logout } = useAuth();
  const { data, children } = useParentWorkspace();
  const { t } = useParentLang();
  const names = useNames();
  const { close } = useSheet();
  return (
    <>
      {data && <p className="text-lg font-semibold text-[#1B2A4E] m-0">{names.full(data.parent)}</p>}
      <ul className="m-0 mt-2 p-0 list-none">
        {children.map((c, i) => (
          <li key={c._id} className="flex items-center gap-3 py-2">
            <KidAvatar child={c} index={i} size={44} />
            <span>
              <span className="block text-base font-semibold text-[#1B2A4E]">{names.full(c)}</span>
              <span className="block text-[15px] text-[#55607A]">
                {t(`कक्षा ${c.grade}-${c.section}`, `Class ${c.grade}-${c.section}`)}{c.rollNumber && t(`, रोल नं. ${c.rollNumber}`, `, roll no. ${c.rollNumber}`)}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2 border-t border-[#DCE6F4] divide-y divide-[#DCE6F4]">
        <Row icon={MessageSquarePlus} label={t('ऐप के बारे में बताएँ', 'Tell us about the app')} sub={t('परेशानी या सुझाव', 'A problem or an idea')} onClick={() => { close(); openFeedback(); }} />
        <Row icon={Headphones} label={t('ऐप में मदद चाहिए', 'Help with the app')} sub={prettyPhone(SUPPORT_PHONE)} onClick={() => { window.location.href = telLink(SUPPORT_PHONE); }} />
        <Row icon={LogOut} label={t('लॉग आउट', 'Sign out')} danger onClick={() => void logout()} />
      </div>
    </>
  );
}
