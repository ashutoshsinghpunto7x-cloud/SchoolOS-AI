import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { localDateString } from '@/lib/date';
import { useEvents } from '@/features/events/hooks/useEvents';
import { useFollowUps } from '@/features/enquiries/hooks/useFollowUps';
import { useInterviews } from '../../hooks/useInterviews';
import { HEADING_FONT, formatPhone, telHref } from '../../lib';
import { Note, Panel, Segmented } from './ui';

type Kind = 'holiday' | 'event' | 'interview';
interface CalendarItem { id: string; from: string; to: string; title: string; kind: Kind; path: string }
const DOT: Record<Kind, string> = { holiday: 'bg-[#CA3224]', event: 'bg-[#D97F1E]', interview: 'bg-[#6A4AB9]' };
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function CalendarPanel({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [tab, setTab] = useState<'calendar' | 'calls'>('calendar');
  return (
    <Panel color="#BAE5F5" label="Calendar" className="pt-[15px] pb-3 px-[18px]">
      <Segmented label="Show" trackColor="#8CCDE3" value={tab} onChange={setTab} className="mb-2 shrink-0"
        options={[{ value: 'calendar', label: 'Calendar' }, { value: 'calls', label: 'Call backs' }]} />
      {tab === 'calendar' ? <Month onNavigate={onNavigate} /> : <CallBacks onNavigate={onNavigate} />}
    </Panel>
  );
}

function Month({ onNavigate }: { onNavigate: (path: string) => void }) {
  const today = localDateString();
  const [view, setView] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [day, setDay] = useState<string | null>(null);
  const first = new Date(view.year, view.month, 1);
  const last = new Date(view.year, view.month + 1, 0);
  const dayKey = (d: number) => localDateString(new Date(view.year, view.month, d));

  const { data: events, isError } = useEvents({ month: view.month + 1, year: view.year, limit: 200 });
  const { data: interviews } = useInterviews({
    status: 'scheduled', limit: 200,
    dateFrom: first.toISOString(), dateTo: new Date(view.year, view.month + 1, 0, 23, 59, 59).toISOString(),
  });

  const items = useMemo(() => {
    const list: CalendarItem[] = (events?.data ?? [])
      .filter((e) => e.status !== 'draft' && e.status !== 'cancelled')
      .map((e) => ({
        id: e._id, from: e.startDate.slice(0, 10), to: (e.endDate || e.startDate).slice(0, 10), title: e.title,
        kind: e.eventType === 'holiday' ? 'holiday' : 'event', path: `/calendar/${e._id}`,
      }));
    const perDay = new Map<string, number>();
    (interviews?.data ?? []).forEach((i) => {
      const k = localDateString(new Date(i.scheduledAt));
      perDay.set(k, (perDay.get(k) ?? 0) + 1);
    });
    perDay.forEach((n, k) => list.push({
      id: `interview-${k}`, from: k, to: k, title: n === 1 ? 'Job interview' : `${n} job interviews`, kind: 'interview', path: '/reception/candidates',
    }));
    return list.sort((a, b) => a.from.localeCompare(b.from));
  }, [events, interviews]);

  const on = (key: string) => items.filter((i) => i.from <= key && key <= i.to);
  const monthStart = dayKey(1);
  const monthEnd = dayKey(last.getDate());
  const legend = day
    ? on(day)
    : items.filter((i) => i.to >= monthStart && i.from <= monthEnd && i.to >= today).slice(0, 3);
  const move = (by: number) => {
    setDay(null);
    setView((v) => {
      const d = new Date(v.year, v.month + by, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };
  const lead = (first.getDay() + 6) % 7;
  const sixWeeks = lead + last.getDate() > 35;

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex items-center justify-between shrink-0">
        <h3 className={cn('m-0 text-[19px] leading-[28px] font-bold text-[#1B2A4E]', HEADING_FONT)}>
          {first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
        </h3>
        <div className="flex">
          {([[-1, 'Previous month', ChevronLeft], [1, 'Next month', ChevronRight]] as const).map(([by, label, Icon]) => (
            <button key={label} type="button" onClick={() => move(by)} aria-label={label}
              className="w-8 h-7 rounded-full flex items-center justify-center text-[#1B2A4E] hover:bg-white/50 cursor-pointer">
              <Icon className="w-4 h-4" />
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-7 text-center shrink-0">
        {WEEKDAYS.map((w) => <span key={w} className="text-[13px] leading-[24px] text-[#27485A]">{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: last.getDate() }, (_, i) => {
          const key = dayKey(i + 1);
          const dayItems = on(key);
          const holiday = dayItems.some((x) => x.kind === 'holiday');
          const isToday = key === today;
          const sunday = (lead + i) % 7 === 6;
          return (
            <button key={key} type="button" disabled={dayItems.length === 0} onClick={() => setDay((d) => (d === key ? null : key))}
              aria-pressed={dayItems.length ? day === key : undefined}
              aria-label={`${i + 1}${dayItems.length ? `: ${dayItems.map((x) => x.title).join(', ')}` : ''}`}
              className={cn('relative flex items-center justify-center text-[14px] tabular-nums enabled:cursor-pointer', sixWeeks ? 'h-[25px]' : 'h-[29px]')}>
              <span className={cn('rounded-full flex items-center justify-center', sixWeeks ? 'w-[25px] h-[25px]' : 'w-[28px] h-[28px]',
                isToday ? 'bg-[#1B2A4E] text-white font-bold' : sunday || holiday ? 'text-[#A8201A]' : 'text-[#1B2A4E]',
                dayItems.length > 0 && 'font-bold', day === key && !isToday && 'bg-white')}>
                {i + 1}
              </span>
              {dayItems.length > 0 && (
                <span aria-hidden="true" className={cn('absolute -bottom-px left-1/2 -translate-x-1/2 w-[6px] h-[6px] rounded-full', DOT[holiday ? 'holiday' : dayItems[0].kind])} />
              )}
            </button>
          );
        })}
      </div>
      <ul className="m-0 mt-auto p-0 pt-1.5 list-none min-h-0 overflow-y-auto">
        {legend.map((i) => (
          <li key={i.id}>
            <button type="button" onClick={() => onNavigate(i.path)} className="w-full flex items-center gap-2 text-left text-[14px] leading-[18px] text-[#1B2A4E] cursor-pointer hover:underline">
              <span aria-hidden="true" className={cn('w-2 h-2 rounded-full shrink-0', DOT[i.kind])} />
              <span className="truncate" title={i.title}>{Number((i.from < monthStart ? monthStart : i.from).slice(8, 10))} {i.title}</span>
            </button>
          </li>
        ))}
        {legend.length === 0 && (
          <li className="text-[14px] text-[#27485A]">{isError ? 'Events could not be loaded.' : events ? 'Nothing more planned this month.' : ''}</li>
        )}
      </ul>
    </div>
  );
}

function CallBacks({ onNavigate }: { onNavigate: (path: string) => void }) {
  // Fixed for the life of the tab, so the query key does not change on every render.
  const [dueBy] = useState(() => {
    const d = new Date();
    d.setHours(23, 59, 59, 999);
    return d.toISOString();
  });
  const { data, isLoading, isError } = useFollowUps({ status: 'pending', dueBy, limit: 50 });
  const today = localDateString();
  if (!data) return <Note>{isLoading ? 'Loading call backs…' : isError ? 'Call backs could not be loaded.' : ''}</Note>;
  if (data.data.length === 0) return <Note>No calls to make today.</Note>;
  return (
    <ul className="m-0 p-0 list-none flex-1 min-h-0 overflow-y-auto">
      {data.data.map((f) => {
        const due = localDateString(new Date(f.dueDate));
        const who = f.enquirySummary;
        return (
          <li key={f._id} className="min-h-[51px] py-1 flex items-center justify-between gap-2 border-t first:border-t-0 border-[#8CC9DE]">
            <button type="button" onClick={() => onNavigate('/reception/follow-ups')} className="min-w-0 text-left cursor-pointer">
              <span className="block text-[15px] leading-[19px] font-semibold text-[#1B2A4E] truncate">{who?.parentName || who?.studentName || 'Enquiry'}</span>
              <span className={cn('block text-[13px] leading-[16px] truncate', due < today ? 'text-[#A8201A] font-semibold' : 'text-[#27485A]')}>
                {due < today ? `Was due ${new Date(f.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
                  : who?.studentName ? `About ${who.studentName}` : 'Due today'}
              </span>
            </button>
            {who?.parentPhone && (
              <a href={telHref(who.parentPhone)} className="shrink-0 text-[14px] font-bold text-[#1B2A4E] tabular-nums hover:underline">{formatPhone(who.parentPhone)}</a>
            )}
          </li>
        );
      })}
    </ul>
  );
}
