import { Bus, CalendarClock, ClipboardList, HelpCircle, Megaphone, UserCheck } from 'lucide-react';
import { Row } from '../components/ui';
import { useSheet } from '../hooks/useSheet';
import { useParentLang } from '../lib/ParentLangContext';

export function MoreSheet() {
  const { t } = useParentLang();
  const { open, goTo } = useSheet();
  return (
    <div className="divide-y divide-[#DCE6F4]">
      <Row icon={Megaphone} label={t('ख़बरें और गतिविधियाँ', 'News and activities')} sub={t('फ़ोटो, सूचनाएँ और कार्यक्रम', 'Photos, notices and events')} onClick={() => goTo('/parent/school?tab=news')} />
      <Row icon={CalendarClock} label={t('आज की पढ़ाई', "Today's classes")} sub={t('आज के पीरियड और टीचर', 'Periods and teachers today')} onClick={() => open('timetable')} />
      <Row icon={ClipboardList} label={t('अभ्यास टेस्ट', 'Practice tests')} sub={t('घर पर दें, नंबर तुरंत', 'Take at home, marks right away')} onClick={() => goTo('/parent/tests')} />
      <Row icon={Bus} label={t('बस कहाँ है', 'Where is the bus')} onClick={() => goTo('/parent/transport')} />
      <Row icon={UserCheck} label={t('टीचर के बारे में राय', 'Feedback on teachers')} sub={t('साल में एक बार', 'Once a year')} onClick={() => goTo('/parent/teacher-feedback')} />
      <Row icon={HelpCircle} label={t('बच्चे के बारे में पूछें', 'Ask about your child')} sub={t('फ़ीस, हाज़िरी, पढ़ाई', 'Fees, attendance, studies')} onClick={() => open('ask')} />
    </div>
  );
}
