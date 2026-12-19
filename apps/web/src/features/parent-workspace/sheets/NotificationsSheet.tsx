import { Award, BookOpen, CalendarDays, IndianRupee, Megaphone, Sparkles, UserCheck, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Notice } from '../components/ui';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { useSheet } from '../hooks/useSheet';
import { clock, dayMonth, weekdayDate } from '../lib/parentDates';
import { inLang, useParentLang } from '../lib/ParentLangContext';
import type { NotificationItem } from '../types';

export function NotificationsSheet() {
  const { data, activeChild } = useParentWorkspace();
  const { lang, t } = useParentLang();
  const names = useNames();
  const { open, goTo } = useSheet();
  const items = data?.notifications ?? [];
  const child = activeChild ? names.first(activeChild) : '';

  const show = (n: NotificationItem): { icon: LucideIcon; title: string; detail: string; onClick: () => void } => {
    switch (n.kind) {
      case 'post': {
        const about = n.postKind === 'homework'
          ? [t('होमवर्क', 'Homework'), n.subject && t(n.subjectHi ?? n.subject, n.subject)].filter(Boolean).join(', ')
          : n.postKind === 'news' ? t('स्कूल की सूचना', 'School notice') : t('गतिविधि', 'Activity');
        return {
          icon: n.postKind === 'homework' ? BookOpen : n.postKind === 'news' ? Megaphone : Sparkles,
          title: inLang(n, lang).title,
          detail: `${about}, ${dayMonth(n.date, lang)}`,
          onClick: () => (n.postKind === 'homework' ? open('homework') : goTo(`/parent/school?tab=${n.postKind === 'news' ? 'news' : 'activities'}`)),
        };
      }
      case 'event':
        return {
          icon: CalendarDays,
          title: inLang(n.event, lang).title,
          detail: [weekdayDate(n.event.startDate, lang), n.event.startTime && clock(n.event.startTime, lang)].filter(Boolean).join(', '),
          onClick: () => goTo('/parent/school?tab=news'),
        };
      case 'fee':
        return {
          icon: IndianRupee,
          title: t('फ़ीस की तारीख निकल गई', 'Fees are past the due date'),
          detail: t(`₹${n.amount.toLocaleString('en-IN')} बाकी है`, `₹${n.amount.toLocaleString('en-IN')} to pay`),
          onClick: () => goTo('/parent/fees'),
        };
      case 'attendance':
        return {
          icon: UserCheck,
          title: t('हाज़िरी 85% से कम है', 'Attendance is below 85%'),
          detail: t(`${child} की इस साल की हाज़िरी ${n.percent}%`, `${child} is at ${n.percent}% this year`),
          onClick: () => open('attendance'),
        };
      case 'marks':
        return {
          icon: Award,
          title: t(`${n.subjectHi} में नंबर पहले से कम आए`, `Marks went down in ${n.subject}`),
          detail: t(`${child} के ${n.percent}%`, `${child} has ${n.percent}%`),
          onClick: () => goTo('/parent/results'),
        };
    }
  };

  if (items.length === 0) return <Notice text={t('अभी कोई नई सूचना नहीं है।', 'Nothing new right now.')} />;
  return (
    <ul className="m-0 p-0 list-none divide-y divide-[#DCE6F4]">
      {items.map((n) => {
        const { icon: Icon, title, detail, onClick } = show(n);
        return (
          <li key={n._id}>
            <button type="button" onClick={onClick} className="w-full min-h-[64px] py-2.5 flex items-center gap-3 text-left">
              <span className="w-11 h-11 rounded-full bg-[#EEF1F8] text-[#1F4AA0] flex items-center justify-center shrink-0"><Icon className="w-5 h-5" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className={cn('block text-base text-[#1B2A4E]', n.read ? 'font-medium' : 'font-semibold')}>{title}</span>
                <span className="block text-[15px] text-[#55607A]">{detail}</span>
              </span>
              {!n.read && <span role="img" aria-label={t('नया', 'New')} className="w-2.5 h-2.5 rounded-full bg-[#C2570C] shrink-0" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
