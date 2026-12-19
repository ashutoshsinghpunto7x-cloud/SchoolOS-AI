import { Award, Bell, BookOpen, Calendar, ChevronDown, DoorOpen, MessageCircle, FileText, Star, type LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import logo from '@/assets/illustrations/fnic-logo.webp';
import { cn } from '@/lib/utils';
import { HomeBanner } from '../components/HomeBanner';
import { AutoTranslated, Button, CARD, ChildPills, LanguageToggle, LoadError, Loading, NoChildren, Page } from '../components/ui';
import { listNames, useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { useSheet } from '../hooks/useSheet';
import { clock, dayMonth, dayMonthShort, todayIso, weekdayDate, weekdayShortDate } from '../lib/parentDates';
import { inLang, useParentLang } from '../lib/ParentLangContext';
import type { ChildSummary } from '../types';

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export function ParentDashboardPage() {
  const navigate = useNavigate();
  const sheet = useSheet();
  const { data, children, activeChild, isLoading, isError, refetch } = useParentWorkspace();
  const { lang, t } = useParentLang();
  const names = useNames();
  const today = todayIso();
  const unread = data?.notifications.some((n) => !n.read) ?? false;

  /** What happened at school today, from the teacher's attendance. */
  const todayLine = (c: ChildSummary): string => {
    const name = names.first(c);
    const at = c.markedAt?.replace(/\s*[AP]M$/, '') ?? '';
    switch (c.status) {
      case 'present':
        return at
          ? t(`${name} आज स्कूल में है, हाज़िरी ${at} पर लगी`, `${name} is at school today, marked at ${at}`)
          : t(`${name} आज स्कूल में है`, `${name} is at school today`);
      case 'late': return t(`${name} की आज देर से हाज़िरी लगी${at && `, ${at} पर`}`, `${name} was late today${at && `, marked at ${at}`}`);
      case 'absent': return t(`${name} आज अनुपस्थित है`, `${name} is absent today`);
      case 'leave': return t(`${name} आज छुट्टी पर है`, `${name} is on leave today`);
      case 'not_marked':
        return new Date(`${today}T00:00:00Z`).getUTCDay() === 0
          ? t('आज रविवार है, स्कूल की छुट्टी', 'It is Sunday, no school today')
          : t(`${name} की आज की हाज़िरी अभी नहीं लगी`, `${name}'s attendance is not marked yet today`);
    }
  };

  const greeting = () => {
    if (!data) return '';
    const name = names.first(data.parent);
    const hour = Number(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }));
    return t(`नमस्ते, ${name} जी`, `Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, ${name}`);
  };

  const tiles: { label: string; icon: LucideIcon; onClick: () => void; badge?: number }[] = [
    { label: t('हाज़िरी', 'Attendance'), icon: Calendar, onClick: () => sheet.open('attendance') },
    { label: t('रिपोर्ट कार्ड', 'Report card'), icon: Award, onClick: () => navigate('/parent/results') },
    { label: t('होमवर्क', 'Homework'), icon: BookOpen, onClick: () => sheet.open('homework'), badge: activeChild?.homeworkLeft },
    { label: t('स्वभाव', 'Personality'), icon: Star, onClick: () => navigate('/parent/personality') },
    { label: t('संपर्क', 'Contact'), icon: MessageCircle, onClick: () => sheet.open('contact') },
    { label: t('छुट्टी', 'Leave'), icon: DoorOpen, onClick: () => sheet.open('leave') },
    { label: t('रसीदें', 'Receipts'), icon: FileText, onClick: () => navigate('/parent/receipts') },
    { label: t('और', 'More'), icon: ChevronDown, onClick: () => sheet.open('more') },
  ];

  const fees = data?.fees;
  const feeNames = listNames(children.filter((c) => fees?.childIds.includes(c._id)).map(names.first), t('और', 'and'));
  const event = data?.nextEvent;
  const eventText = event && inLang(event, lang);

  return (
    <>
      <header className="sticky top-0 z-20 bg-[#FDF8F0] border-b border-[#EFE7D8]">
        <div className="max-w-[520px] mx-auto h-16 px-4 flex items-center gap-2">
          <img src={logo} alt={data?.school.name ?? ''} className="w-10 h-10 object-contain shrink-0" />
          <p className="flex-1 min-w-0 truncate text-base font-medium m-0">{weekdayShortDate(today, lang)}</p>
          <LanguageToggle />
          <button type="button" onClick={() => sheet.open('notifications')}
            aria-label={unread ? t('सूचनाएँ, कुछ नई हैं', 'Notifications, some are new') : t('सूचनाएँ', 'Notifications')}
            className="relative w-11 h-11 rounded-full bg-white border border-[#E3E8F2] flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" aria-hidden="true" />
            {unread && <span className="absolute top-2 right-2.5 w-2.5 h-2.5 rounded-full bg-[#C2570C] border-2 border-white" />}
          </button>
          <button type="button" onClick={() => sheet.open('profile')} aria-label={t('आपका अकाउंट', 'Your account')}
            className="w-11 h-11 rounded-full bg-[#1B2A4E] text-[#F5A83B] text-[15px] font-semibold flex items-center justify-center shrink-0">
            {initials(data?.parent.name ?? '')}
          </button>
        </div>
      </header>

      <Page>
        {isLoading && <Loading rows={4} />}
        {isError && !data && <LoadError onRetry={() => void refetch()} />}
        {data && <HomeBanner title={greeting()} text={activeChild ? todayLine(activeChild) : ''} />}
        {data && children.length === 0 && <NoChildren />}
        {data && activeChild && fees && (
          <>
            <ChildPills />

            <section className={cn(CARD, 'p-4')}>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[15px] text-[#55607A] m-0">{t('बकाया फ़ीस', 'Fees pending')}</p>
                  <p className="text-[30px] leading-tight font-semibold m-0 tabular-nums">₹{fees.total.toLocaleString('en-IN')}</p>
                </div>
                {fees.dueDate ? (
                  <p className="text-[15px] leading-snug font-semibold text-[#B3261E] text-right m-0 max-w-[58%]">
                    {children.length > 1 && <>{t(`${feeNames} की`, `For ${feeNames}`)}<br /></>}
                    {fees.overdue
                      ? t(`${dayMonth(fees.dueDate, lang)} तक भरनी थी`, `Was due on ${dayMonthShort(fees.dueDate, lang)}`)
                      : t(`${dayMonth(fees.dueDate, lang)} तक भरें`, `Pay by ${dayMonthShort(fees.dueDate, lang)}`)}
                  </p>
                ) : (
                  <p className="text-[15px] font-semibold text-[#16713F] m-0">{t('अभी कुछ बाकी नहीं', 'Nothing to pay now')}</p>
                )}
              </div>
              {fees.total > 0 && <Button tone="orange" className="mt-3" onClick={() => navigate('/parent/fees')}>{t('फ़ीस भरें', 'Pay fees')}</Button>}
            </section>

            <div className="grid grid-cols-4 gap-y-3 pt-1">
              {tiles.map(({ label, icon: Icon, onClick, badge }) => (
                <button key={label} type="button" onClick={onClick} className="flex flex-col items-center gap-1.5 rounded-2xl py-1">
                  <span className="relative w-14 h-14 rounded-full bg-[#F4F6FB] border border-[#DCE5F3] text-[#1F4AA0] flex items-center justify-center">
                    <Icon className="w-6 h-6" strokeWidth={1.9} aria-hidden="true" />
                    {!!badge && (
                      <span className="absolute -top-1.5 -right-1 min-w-[24px] h-6 px-1.5 rounded-full bg-[#B4530A] text-white text-sm font-semibold flex items-center justify-center tabular-nums">
                        {badge}<span className="sr-only"> {t('बाकी', 'left')}</span>
                      </span>
                    )}
                  </span>
                  <span className="text-[14px] font-medium leading-tight text-center">{label}</span>
                </button>
              ))}
            </div>

            {event && eventText && (
              <button type="button" onClick={() => navigate('/parent/school?tab=news')} className={cn(CARD, 'w-full p-4 flex items-center gap-3 text-left')}>
                <Calendar className="w-6 h-6 text-[#B4530A] shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-base font-semibold">{eventText.title}</span>
                  <span className="block text-[15px] text-[#55607A]">
                    {[weekdayDate(event.startDate, lang), event.startTime && clock(event.startTime, lang)].filter(Boolean).join(', ')}
                  </span>
                  {eventText.auto && <AutoTranslated />}
                </span>
              </button>
            )}
          </>
        )}
      </Page>
    </>
  );
}

export default ParentDashboardPage;
