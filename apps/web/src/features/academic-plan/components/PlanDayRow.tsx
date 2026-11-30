import { useState } from 'react';
import { BookOpen, RotateCcw, ClipboardCheck, Coffee, Loader2, Pencil, GripVertical, Check, X, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useChapters } from '@/features/question-bank/hooks/useQuestionBank';
import { TickBox } from './TickBox';
import type { AcademicPlanDay, AcademicPlanDayStatus } from '@schoolos/types';

const BLOCK_META: Record<AcademicPlanDay['blockType'], { icon: typeof BookOpen; bg: string; text: string; label: string }> = {
  teach:      { icon: BookOpen,       bg: 'bg-[#EAF6FF]',  text: 'text-[#0284C7]', label: 'Teach' },
  revision:   { icon: RotateCcw,      bg: 'bg-amber-50',   text: 'text-[#B5741C]', label: 'Revision' },
  assessment: { icon: ClipboardCheck, bg: 'bg-red-50',     text: 'text-[#A6432E]', label: 'Assessment' },
  buffer:     { icon: Coffee,         bg: 'bg-gray-50',    text: 'text-gray-400',  label: 'Free' },
};

const STATUS_OPTIONS: { value: AcademicPlanDayStatus; label: string; activeClass: string }[] = [
  { value: 'partial',           label: 'Partial',            activeClass: 'bg-[#FFB547] text-white border-[#FFB547]' },
  { value: 'needs_extra_class', label: 'Need extra class',   activeClass: 'bg-[#A6432E] text-white border-[#A6432E]' },
];

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

interface DayEdit {
  chapterId?: string;
  chapterName?: string;
  topicTitle?: string;
}

export function PlanDayRow({
  day, cls, subject, showDate = true, condensed = false, onSetStatus, onEdit, onMove, isSaving, tick,
}: {
  day: AcademicPlanDay;
  /** Class + subject this plan belongs to — only needed when `onEdit` is
   *  passed, to load that subject's chapters for the picker. */
  cls?: string;
  subject?: string;
  showDate?: boolean;
  /** Month view: title the row by chapter name alone and drop the topic
   *  sub-line — the day-by-day topic breakdown belongs to Today/This week. */
  condensed?: boolean;
  onSetStatus?: (status: AcademicPlanDayStatus) => void;
  /** Present only on the teacher's own (editable) view — omit for
   *  read-only viewers (e.g. Principal) to keep them view-only for free. */
  onEdit?: (patch: DayEdit) => void;
  onMove?: (fromDate: string) => void;
  isSaving?: boolean;
  /** Done tick box. Leave out `onToggle` to show it read-only. */
  tick?: { checked: boolean; saving?: boolean; onToggle?: () => void };
}) {
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [draggedOver, setDraggedOver] = useState(false);
  const [lifting, setLifting] = useState(false);
  const [chapterId, setChapterId] = useState(day.chapterId ?? '');
  const [topicTitle, setTopicTitle] = useState(day.topicTitle ?? '');
  const { data: chapters } = useChapters(cls ?? '', subject ?? '');

  const meta = BLOCK_META[day.blockType];
  const Icon = meta.icon;
  const title = day.blockType === 'teach'
    ? (condensed ? day.chapterName ?? day.topicTitle : day.topicTitle ?? day.chapterName) ?? 'Teaching period'
    : day.blockType === 'revision'
      ? `Revision — ${day.examName ?? 'upcoming exam'}`
      : day.blockType === 'assessment'
        ? day.examName ?? 'Assessment'
        : 'No period scheduled';

  const editable = !!onEdit && day.blockType !== 'assessment';
  const draggable = !!onMove && day.blockType !== 'assessment';

  function startEdit() {
    setChapterId(day.chapterId ?? '');
    setTopicTitle(day.topicTitle ?? day.chapterName ?? '');
    setEditing(true);
  }

  function saveEdit() {
    const chapter = (chapters ?? []).find((c) => c._id === chapterId);
    onEdit?.({
      chapterId: chapterId || undefined,
      chapterName: chapter?.chapterName ?? (chapterId ? day.chapterName : undefined),
      topicTitle: topicTitle.trim() || undefined,
    });
    setEditing(false);
  }

  const subLabel = condensed
    ? (day.blockType === 'teach' && day.topicTitle && day.topicTitle !== title ? day.topicTitle : undefined)
    : (day.blockType === 'teach' && day.chapterName && day.topicTitle !== day.chapterName ? day.chapterName : undefined);

  const detailItems: { label: string; value: string }[] = [
    ...(day.chapterName && day.chapterName !== title ? [{ label: 'Chapter', value: day.chapterName }] : []),
    ...(day.topicTitle && day.topicTitle !== title ? [{ label: 'Topic', value: day.topicTitle }] : []),
    ...(day.periodLabel ? [{ label: 'Period', value: day.periodLabel }] : []),
    ...(day.classWork ? [{ label: 'Class-work', value: day.classWork }] : []),
    ...(day.homeWork ? [{ label: 'Home-work', value: day.homeWork }] : []),
    ...(day.teachingAid ? [{ label: 'Teaching aid', value: day.teachingAid }] : []),
    ...(day.note ? [{ label: 'Note', value: day.note }] : []),
    ...(day.remarks ? [{ label: 'Remarks', value: day.remarks }] : []),
  ];

  const compactSummary = [
    subLabel,
    day.classWork ? `CW: ${day.classWork}` : undefined,
    day.homeWork ? `HW: ${day.homeWork}` : undefined,
    !subLabel && !day.classWork && !day.homeWork ? day.note : undefined,
  ].filter(Boolean).join(' · ');

  return (
    <div
      draggable={draggable}
      onDragStart={(e) => {
        if (draggable) {
          setLifting(true);
          e.dataTransfer.setData('text/plain', day.date);
        }
      }}
      onDragEnd={() => setLifting(false)}
      onDragOver={(e) => { if (onMove) { e.preventDefault(); setDraggedOver(true); } }}
      onDragLeave={() => setDraggedOver(false)}
      onDrop={(e) => {
        if (!onMove) return;
        e.preventDefault();
        setDraggedOver(false);
        setLifting(false);
        const fromDate = e.dataTransfer.getData('text/plain');
        if (fromDate && fromDate !== day.date) onMove(fromDate);
      }}
      className={cn(
        'bg-white teacher-glass-card rounded-2xl border px-3.5 py-3.5 transition-all duration-150',
        lifting
          ? 'shadow-lg ring-2 ring-[#254A9A]/25 border-[#254A9A]/40 scale-[1.015] -translate-y-0.5 relative z-10'
          : draggedOver
            ? 'border-[#254A9A] border-2 shadow-sm'
            : 'border-gray-100 dark:border-transparent shadow-sm',
      )}
    >
      <div className="flex items-start gap-2.5">
        {tick && day.blockType !== 'buffer' && (
          <span className="mt-1.5 flex shrink-0">
            <TickBox {...tick} label={`${tick.onToggle ? 'Mark done' : 'Done'}: ${title}, ${formatDate(day.date)}`} />
          </span>
        )}
        {editing ? (
          <div className="flex-1 min-w-0 flex items-start gap-2.5">
            <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', meta.bg)}>
              <Icon className={cn('w-4 h-4', meta.text)} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={cn('text-[11px] font-bold uppercase tracking-wide', meta.text)}>{meta.label}</span>
                {showDate && <span className="text-[11px] text-gray-400 dark:text-white/30">{formatDate(day.date)}</span>}
              </div>
              <div className="mt-2 flex flex-col gap-2">
                <select
                  value={chapterId}
                  onChange={(e) => setChapterId(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-gray-200 dark:border-white/10 dark:bg-white/5 text-sm text-gray-900 dark:text-white"
                >
                  <option value="">No chapter (free text only)</option>
                  {(chapters ?? []).map((c) => (
                    <option key={c._id} value={c._id}>{c.chapterName}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={topicTitle}
                  onChange={(e) => setTopicTitle(e.target.value)}
                  placeholder="Topic / lesson title"
                  className="h-9 px-2.5 rounded-lg border border-gray-200 dark:border-white/10 dark:bg-white/5 text-sm text-gray-900 dark:text-white"
                />
                <div className="flex items-center gap-2 mt-0.5">
                  <button type="button" onClick={saveEdit} disabled={isSaving}
                    className="h-8 px-3 rounded-lg bg-[#1C2B4A] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60">
                    {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Save
                  </button>
                  <button type="button" onClick={() => setEditing(false)}
                    className="h-8 px-3 rounded-lg border border-gray-200 dark:border-white/10 text-xs font-semibold text-gray-600 dark:text-white/60 flex items-center gap-1.5">
                    <X className="w-3.5 h-3.5" /> Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="flex-1 min-w-0 flex items-start gap-2.5 text-left cursor-pointer"
          >
            <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', meta.bg)}>
              <Icon className={cn('w-4 h-4', meta.text)} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className={cn('text-[11px] font-bold uppercase tracking-wide', meta.text)}>{meta.label}</span>
                {showDate && <span className="text-[11px] text-gray-400 dark:text-white/30">· {formatDate(day.date)}</span>}
                {day.carriedFromDate && (
                  <span className="text-[11px] text-amber-600 dark:text-amber-300 font-medium">· carried forward</span>
                )}
                {day.manuallyEdited && (
                  <span className="text-[11px] text-[#254A9A] font-medium">· edited</span>
                )}
                {(tick?.checked ?? day.status === 'completed') && (
                  <span className="text-[11px] font-bold text-[#20C997]">· Done</span>
                )}
              </div>
              <p className={cn(
                'text-sm font-bold text-gray-900 dark:text-white mt-0.5',
                expanded ? 'whitespace-normal break-words' : 'truncate',
              )}>
                {title}
              </p>
              {!expanded && compactSummary && (
                <p className="text-xs text-gray-400 dark:text-white/40 mt-0.5 truncate">{compactSummary}</p>
              )}
            </div>
          </button>
        )}
        {!editing && (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? 'Collapse details' : 'Expand details'}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-50 dark:text-white/40 dark:hover:bg-white/5"
            >
              <ChevronDown className={cn('w-4 h-4 transition-transform duration-150', expanded && 'rotate-180')} />
            </button>
            {editable && (
              <button type="button" onClick={startEdit} aria-label="Edit this day"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-50 dark:text-white/40 dark:hover:bg-white/5">
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            {draggable && (
              <span
                role="button"
                tabIndex={0}
                title="Hold & drag to reorder"
                aria-label="Drag to reorder"
                onPointerDown={() => setLifting(true)}
                onPointerUp={() => setLifting(false)}
                onPointerCancel={() => setLifting(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-300 hover:text-[#1B2A4E] hover:bg-gray-100 dark:text-white/25 dark:hover:bg-white/5 cursor-grab active:cursor-grabbing touch-none"
              >
                <GripVertical className="w-4 h-4" />
              </span>
            )}
          </div>
        )}
      </div>

      {expanded && !editing && (
        <div className="mt-3 pt-3 border-t border-gray-100 dark:border-white/10 space-y-1 text-xs text-gray-500 dark:text-white/60">
          {detailItems.length > 0 ? (
            detailItems.map((d) => (
              <p key={d.label} className="leading-relaxed">
                <span className="font-semibold text-gray-500 dark:text-white/70">{d.label}: </span>
                <span>{d.value}</span>
              </p>
            ))
          ) : (
            <p className="text-gray-400 dark:text-white/40 italic">
              {day.blockType === 'teach' ? 'Teaching period — no extra notes added.' : `${meta.label} period.`}
            </p>
          )}
        </div>
      )}

      {onSetStatus && day.blockType !== 'buffer' && day.status !== 'completed' && !editing && (
        <div className="flex items-center gap-2 mt-3 flex-wrap">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              disabled={isSaving}
              onClick={() => onSetStatus(opt.value)}
              className={cn(
                'h-8 px-3 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50',
                day.status === opt.value ? opt.activeClass : 'bg-white dark:bg-white/5 border-gray-200 dark:border-white/10 text-gray-600 dark:text-white/60 hover:border-gray-300',
              )}
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
