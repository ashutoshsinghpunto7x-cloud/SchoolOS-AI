import { CalendarDays } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '@/context/LanguageContext';
import type { PrincipalTranslationKey } from '@/i18n/principalTranslations';
import type { PrincipalUpcomingEvent } from '@schoolos/types';
import { localDateString } from '@/lib/date';

const EVENT_TYPE_COLOR: Record<string, string> = {
  holiday:       'bg-green-100 text-green-700',
  ptm:           'bg-[#A855F7]/20 text-[#2C4177]',
  examination:   'bg-red-100 text-red-700',
  school_event:  'bg-[#EEF1F8] text-[#1B2A4E]',
  staff_meeting: 'bg-[#A855F7]/20 text-[#2C4177]',
  fee_due_date:  'bg-amber-100 text-amber-700',
  admission_event:'bg-emerald-100 text-emerald-700',
  general:       'bg-gray-100 text-gray-600',
};

const EVENT_TYPE_KEY: Record<string, PrincipalTranslationKey> = {
  holiday:        'widget.calendar.type.holiday',
  ptm:            'widget.calendar.type.ptm',
  examination:    'widget.calendar.type.examination',
  school_event:   'widget.calendar.type.school_event',
  staff_meeting:  'widget.calendar.type.staff_meeting',
  fee_due_date:   'widget.calendar.type.fee_due_date',
  admission_event:'widget.calendar.type.admission_event',
  general:        'widget.calendar.type.general',
};

const isToday = (dateStr: string) => {
  return localDateString() === dateStr.split('T')[0];
};

interface Props {
  events: PrincipalUpcomingEvent[];
  isLoading?: boolean;
}

export const CalendarWidget = ({ events, isLoading }: Props) => {
  const navigate = useNavigate();
  const { t } = useLanguage();

  if (isLoading) {
    return (
      <div className="space-y-2 animate-pulse">
        {[1, 2, 3].map((i) => <div key={i} className="h-12 bg-gray-100 rounded-xl" />)}
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-6 text-center">
        <CalendarDays className="w-8 h-8 text-gray-300 mb-2" strokeWidth={1.5} />
        <p className="text-sm text-gray-400">{t('widget.calendar.noEvents')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {events.map((ev) => {
        const today = isToday(ev.startDate);
        const colorClass = EVENT_TYPE_COLOR[ev.eventType] ?? EVENT_TYPE_COLOR.general;
        const typeLabel = EVENT_TYPE_KEY[ev.eventType] ? t(EVENT_TYPE_KEY[ev.eventType]) : ev.eventType;

        return (
          <div
            key={ev.id}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors"
            onClick={() => navigate('/calendar')}
          >
            <div className="flex-shrink-0 text-center w-9">
              <p className="text-[11px] font-bold text-gray-400 uppercase leading-none">
                {new Date(ev.startDate.split('T')[0] + 'T00:00:00').toLocaleDateString('en-IN', { month: 'short' })}
              </p>
              <p className="text-base font-bold text-gray-900 leading-tight">
                {new Date(ev.startDate.split('T')[0] + 'T00:00:00').getDate()}
              </p>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 truncate">{ev.title}</p>
              {today && <p className="text-[11px] text-[#1B2A4E] font-medium">{t('widget.calendar.today')}</p>}
            </div>
            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${colorClass}`}>
              {typeLabel}
            </span>
          </div>
        );
      })}
    </div>
  );
};
