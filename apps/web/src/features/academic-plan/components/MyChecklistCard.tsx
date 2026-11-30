import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useMyChecklist } from '../hooks/useAcademicPlan';
import { useTickList } from '../hooks/useTickList';
import { addDays, isoDay, mondayOf, weekRangeLabel } from '../lib/monthCalendar';
import { ChevronDown, Pencil, Plus } from 'lucide-react';
import { TickBox } from './TickBox';
import { ChecklistTaskDialog, type PlanChoice } from './ChecklistTaskDialog';
import type { AcademicPlanChecklistItem } from '@schoolos/types';

type Period = 'daily' | 'weekly' | 'monthly';
const PERIOD_LABELS: Record<Period, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };

const classChip = (i: AcademicPlanChecklistItem) =>
  `${/^\d/.test(i.class) ? 'Class ' : ''}${i.class}${i.section ? `-${i.section}` : ''}`;
const classLabel = (i: AcademicPlanChecklistItem) => `${classChip(i)} · ${i.subject}`;

function lessonTitle(i: AcademicPlanChecklistItem): string {
  if (i.blockType === 'revision') return `Revision: ${i.examName ?? i.chapterName ?? 'upcoming exam'}`;
  if (i.blockType === 'assessment') return i.examName ?? 'Assessment';
  return i.topicTitle || i.chapterName || 'Teaching period';
}

/** Small grey line above the title: the chapter, when the title is something else. */
function eyebrow(i: AcademicPlanChecklistItem): string | undefined {
  if (i.blockType !== 'teach') return i.chapterName && i.chapterName !== lessonTitle(i) ? i.chapterName : undefined;
  return i.topicTitle && i.chapterName && i.chapterName !== i.topicTitle ? i.chapterName : undefined;
}

/** "Pages 37-38" written anywhere in the lesson text becomes its own chip. */
function pagesOf(i: AcademicPlanChecklistItem): string | undefined {
  const m = [i.topicTitle, i.classWork, i.homeWork].join(' ').match(/\bpages?\s+(\d+)\s*[-–]\s*(\d+)/i);
  return m ? `Pages ${m[1]}–${m[2]}` : undefined;
}

/** One line per step; "1." numbering is stripped and an "Drawing: ..." prefix
 *  becomes a small label, like the numbered Classwork list in the design. */
function steps(text: string): { label?: string; text: string }[] {
  return text.split(/\n+/).map((l) => l.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim()).filter(Boolean).map((line) => {
    const m = line.match(/^([A-Za-z][A-Za-z ]{2,18}):\s+(.+)$/);
    return m ? { label: m[1], text: m[2] } : { text: line };
  });
}

function groupBy<T>(items: T[], key: (item: T) => string): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const item of items) map.set(key(item), [...(map.get(key(item)) ?? []), item]);
  return [...map.entries()];
}

type Ticks = ReturnType<typeof useTickList>;

const chip = 'inline-flex items-center h-7 px-3 rounded-lg text-[13px] font-medium';

function TaskCard({ item, ticks, onEdit }: { item: AcademicPlanChecklistItem; ticks: Ticks; onEdit: (i: AcademicPlanChecklistItem) => void }) {
  const [open, setOpen] = useState(false);
  const state = ticks.groupState([item]);
  const title = lessonTitle(item);
  const top = eyebrow(item);
  const pages = pagesOf(item);
  const hasDetails = !!(item.classWork || item.homeWork);
  return (
    <li className={cn('rounded-2xl border p-4 transition-colors',
      state.checked ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30'
        : 'bg-white border-[#E8E2D6] dark:bg-white/5 dark:border-white/10')}>
      <div className="flex items-start gap-3">
        <div className="pt-1.5 pl-2">
          <TickBox checked={state.checked} saving={state.saving} onToggle={() => void ticks.toggle([item])}
            label={`Mark done: ${classLabel(item)}, ${title}`} />
        </div>
        <div className="min-w-0 flex-1">
          {top && <p className="text-[12px] font-semibold uppercase tracking-wide text-[#55607A] dark:text-white/50">{top}</p>}
          <p className={cn('text-[17px] font-bold leading-snug', state.checked ? 'text-[#55607A] line-through dark:text-white/50' : 'text-[#1B2A4E] dark:text-white')}>
            {title}
          </p>
          <div className="flex flex-wrap gap-2 mt-2">
            <span className={cn(chip, 'bg-[#E4EAFB] text-[#2A47B8] font-semibold dark:bg-blue-500/20 dark:text-blue-200')}>{classChip(item)}</span>
            <span className={cn(chip, 'bg-[#F0F1F5] text-[#1B2A4E] dark:bg-white/10 dark:text-white')}>{item.subject}</span>
            {pages && <span className={cn(chip, 'bg-[#F0F1F5] text-[#1B2A4E] dark:bg-white/10 dark:text-white')}>{pages}</span>}
          </div>
          {hasDetails && (
            <div className="flex items-center gap-4 mt-3 text-[13px] text-[#55607A] dark:text-white/60">
              {item.classWork && <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-blue-600" />Classwork</span>}
              {item.homeWork && <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-orange-600" />Homework</span>}
            </div>
          )}
          {item.carriedFromDate && (
            <p className="text-[12px] font-semibold text-amber-700 mt-2">
              Moved from {new Date(item.carriedFromDate).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} (you were absent)
            </p>
          )}
        </div>
        <div className="flex flex-col items-center gap-1 shrink-0">
          {item.blockType !== 'assessment' && (
            <button type="button" onClick={() => onEdit(item)} aria-label={`Edit: ${title}`} title="Edit"
              className="h-9 w-9 rounded-lg flex items-center justify-center text-[#55607A] hover:bg-[#F3EEE3] dark:hover:bg-white/10 cursor-pointer">
              <Pencil className="w-4 h-4" />
            </button>
          )}
          {hasDetails && (
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
              aria-label={open ? 'Hide classwork and homework' : 'Show classwork and homework'}
              className="h-9 w-9 rounded-lg flex items-center justify-center text-[#55607A] hover:bg-[#F3EEE3] dark:hover:bg-white/10 cursor-pointer">
              <ChevronDown className={cn('w-5 h-5 transition-transform', open && 'rotate-180')} />
            </button>
          )}
        </div>
      </div>

      {open && hasDetails && (
        <div className="mt-4 pt-4 border-t border-[#E8E2D6] dark:border-white/10 space-y-4">
          {item.classWork && (
            <div>
              <p className="flex items-center gap-1.5 text-[13px] font-bold text-blue-700 dark:text-blue-300">
                <span className="w-2 h-2 rounded-full bg-blue-600" />Classwork
              </p>
              <ol className="mt-2 space-y-3">
                {steps(item.classWork).map((s, n) => (
                  <li key={n} className="flex gap-3">
                    <span className="w-6 h-6 shrink-0 rounded-full bg-[#E4EAFB] text-[#2A47B8] text-[12px] font-bold flex items-center justify-center">{n + 1}</span>
                    <div className="min-w-0">
                      {s.label && <p className="text-[11px] font-bold uppercase tracking-wide text-[#55607A] dark:text-white/50">{s.label}</p>}
                      <p className="text-[14px] text-[#1B2A4E] dark:text-white">{s.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {item.homeWork && (
            <div>
              <p className="flex items-center gap-1.5 text-[13px] font-bold text-orange-700 dark:text-orange-300">
                <span className="w-2 h-2 rounded-full bg-orange-600" />Homework
              </p>
              <p className="mt-2 text-[14px] text-[#1B2A4E] dark:text-white whitespace-pre-line">{item.homeWork}</p>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** Small-caps day heading with the day's done count (green when all done). */
function DayHeading({ label, done, total }: { label: string; done: number; total: number }) {
  const all = total > 0 && done === total;
  return (
    <div className="flex items-center justify-between px-1 pt-5 pb-2">
      <p className="text-[13px] font-bold uppercase tracking-wide text-[#55607A] dark:text-white/50">{label}</p>
      <p className={cn('text-[13px] font-semibold', all ? 'text-emerald-600' : 'text-[#55607A] dark:text-white/50')}>
        {all ? `${done}/${total} done` : `${done}/${total}`}
      </p>
    </div>
  );
}

/** Teacher dashboard checklist: today's lessons, this week day by day, and
 *  this month chapter by chapter. Every tick saves to the Academic Plan, so
 *  the Principal's screens show the same progress. */
export function MyChecklistCard({ className }: { className?: string }) {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<Period>('daily');
  const ticks = useTickList();
  const [dialog, setDialog] = useState<{ item?: AcademicPlanChecklistItem } | null>(null);

  const now = new Date();
  const today = isoDay(now);
  const weekStart = mondayOf(now);
  const week: [string, string] = [isoDay(weekStart), isoDay(addDays(weekStart, 6))];
  const month: [string, string] = [
    isoDay(new Date(now.getFullYear(), now.getMonth(), 1)),
    isoDay(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  ];
  const { data, isLoading, isError, refetch } = useMyChecklist(
    week[0] < month[0] ? week[0] : month[0],
    week[1] > month[1] ? week[1] : month[1],
  );

  const planChoices: PlanChoice[] = [...new Map((data ?? []).map((i) => [i.planId, {
    planId: i.planId, label: `Class ${i.class}${i.section ? `-${i.section}` : ''} · ${i.subject}`,
  }])).values()];
  const onEdit = (item: AcademicPlanChecklistItem) => setDialog({ item });

  const [from, to] = period === 'daily' ? [today, today] : period === 'weekly' ? week : month;
  const items = (data ?? []).filter((i) => i.dateKey >= from && i.dateKey <= to);
  const total = ticks.groupState(items);
  const percent = total.total ? Math.round((total.done / total.total) * 100) : 0;
  const subtitle = period === 'daily'
    ? now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
    : period === 'weekly'
      ? weekRangeLabel(weekStart)
      : now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  return (
    <section className={className} aria-label="My checklist">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[24px] font-extrabold leading-tight text-[#1B2A4E] dark:text-white">My checklist</h2>
          <p className="text-[14px] text-[#55607A] dark:text-white/50 mt-1">{subtitle} · ticks show on the Principal&apos;s screen</p>
        </div>
        {planChoices.length > 0 && (
          <button type="button" onClick={() => setDialog({})}
            className="shrink-0 h-12 px-5 rounded-xl border-2 border-[#1B2A4E] text-[#1B2A4E] dark:text-white dark:border-white/40 text-[15px] font-bold flex items-center gap-2 cursor-pointer">
            <Plus className="w-4 h-4" /> Add
          </button>
        )}
      </div>

      <div className="flex items-center gap-1 bg-[#F3EEE3] dark:bg-white/5 rounded-2xl p-1.5 mt-4" role="tablist">
        {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={period === p} onClick={() => setPeriod(p)}
            className={cn('flex-1 h-11 rounded-xl text-[15px] cursor-pointer',
              period === p ? 'bg-white dark:bg-white/10 text-[#1B2A4E] dark:text-white font-bold shadow-sm' : 'text-[#55607A] dark:text-white/50 font-medium')}>
            {PERIOD_LABELS[p]}
          </button>
        ))}
      </div>

      {dialog && (
        <ChecklistTaskDialog item={dialog.item} plans={planChoices} defaultDate={today} onClose={() => setDialog(null)} />
      )}

      {isLoading ? (
        <div className="h-24 mt-4 rounded-xl bg-gray-100 dark:bg-white/5 animate-pulse" />
      ) : isError ? (
        <p className="text-sm text-red-600 py-4">
          Could not load your checklist.{' '}
          <button type="button" onClick={() => void refetch()} className="font-semibold underline cursor-pointer">Retry</button>
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm text-[#55607A] dark:text-white/50 py-4">
          No lessons planned for this {period === 'daily' ? 'day' : period === 'weekly' ? 'week' : 'month'}.{' '}
          <button type="button" onClick={() => navigate('/teacher/academic-plan')} className="font-semibold underline cursor-pointer">
            Open Academic Plan
          </button>
        </p>
      ) : (
        <>
          <div className="flex items-center gap-3 mt-4">
            <div className="h-2.5 flex-1 rounded-full bg-[#E4EAFB] dark:bg-white/10 overflow-hidden">
              <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${percent}%` }} />
            </div>
            <p className="text-[14px] font-bold text-[#1B2A4E] dark:text-white">{total.done} of {total.total} done</p>
          </div>

          <div className="lg:max-h-[640px] lg:overflow-y-auto lg:px-2 lg:-mx-2">
            {period === 'daily' ? (
              <ul className="space-y-3 mt-4">
                {items.map((i) => <TaskCard key={`${i.planId}|${i.date}`} item={i} ticks={ticks} onEdit={onEdit} />)}
              </ul>
            ) : period === 'weekly' ? (
              groupBy(items, (i) => i.dateKey).map(([dateKey, lessons]) => {
                const day = ticks.groupState(lessons);
                const dayLabel = new Date(`${dateKey}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
                return (
                  <div key={dateKey}>
                    <DayHeading label={`${dayLabel}${dateKey === today ? ' · Today' : ''}`} done={day.done} total={day.total} />
                    <ul className="space-y-3">
                      {lessons.map((i) => <TaskCard key={`${i.planId}|${i.date}`} item={i} ticks={ticks} onEdit={onEdit} />)}
                    </ul>
                  </div>
                );
              })
            ) : (
              <ul className="space-y-3 mt-4">
                {groupBy(items, (i) => `${i.planId}|${i.chapterName ?? lessonTitle(i)}`).map(([key, lessons]) => {
                  const group = ticks.groupState(lessons);
                  const title = lessons[0].chapterName ?? lessonTitle(lessons[0]);
                  return (
                    <li key={key} className={cn('rounded-2xl border p-4 flex items-center gap-3',
                      group.checked ? 'bg-emerald-50 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/30'
                        : 'bg-white border-[#E8E2D6] dark:bg-white/5 dark:border-white/10')}>
                      <div className="pl-2">
                        <TickBox checked={group.checked} partial={group.partial} saving={group.saving}
                          onToggle={() => void ticks.toggle(lessons)} label={`Mark done: ${classLabel(lessons[0])}, ${title}`} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className={cn('text-[17px] font-bold leading-snug', group.checked ? 'text-[#55607A] line-through dark:text-white/50' : 'text-[#1B2A4E] dark:text-white')}>{title}</p>
                        <div className="flex flex-wrap gap-2 mt-2">
                          <span className={cn(chip, 'bg-[#E4EAFB] text-[#2A47B8] font-semibold dark:bg-blue-500/20 dark:text-blue-200')}>{classChip(lessons[0])}</span>
                          <span className={cn(chip, 'bg-[#F0F1F5] text-[#1B2A4E] dark:bg-white/10 dark:text-white')}>{lessons[0].subject}</span>
                        </div>
                      </div>
                      <p className="text-[13px] font-semibold text-[#55607A] dark:text-white/50 shrink-0">{group.done}/{group.total} lessons</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
