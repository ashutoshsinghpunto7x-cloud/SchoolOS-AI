import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { isoDay, type MonthCalendarDay } from '../lib/monthCalendar';
import { TickBox } from './TickBox';
import type { AcademicPlanDay, AcademicPlanMonthlyRow, EditPlanDayPayload } from '@schoolos/types';

// Notebook-format planner views — same columns as the paper Daily / Monthly planners teachers
// keep today. Both read from the existing AcademicPlan (the chapter/day engine stays the source
// of "what is taught when"); the extra columns are teacher-typed and saved on blur.

/** Tick state for a row; without `onToggle` it renders read-only. */
type RowTick = (days: AcademicPlanDay[]) => { checked: boolean; partial?: boolean; saving?: boolean; onToggle?: () => void };

type NotebookField = 'periodLabel' | 'classWork' | 'homeWork' | 'teachingAid' | 'remarks';

const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  #planner-print, #planner-print * { visibility: visible !important; }
  #planner-print { position: absolute; left: 0; top: 0; width: 100%; }
  #planner-print .no-print { display: none !important; }
  #planner-print table { min-width: 0 !important; width: 100% !important; }
  #planner-print td, #planner-print th { overflow: visible !important; word-break: break-word; }
  #planner-print tr { break-inside: avoid; }
  #planner-print .overflow-x-auto { overflow: visible !important; }
  #planner-print textarea, #planner-print input { border: none !important; background: transparent !important; resize: none; }
}
@page { size: A4 landscape; margin: 10mm; }
`;

function EditableCell({
  value, onSave, readOnly, placeholder, rows = 2,
}: { value?: string; onSave: (v: string) => void; readOnly?: boolean; placeholder?: string; rows?: number }) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => setDraft(value ?? ''), [value]);
  if (readOnly) return <span className="whitespace-pre-wrap break-words text-xs text-gray-700 dark:text-white/70">{value || '—'}</span>;
  return (
    <>
      <textarea
        value={draft}
        rows={rows}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (draft.trim() !== (value ?? '').trim()) onSave(draft.trim()); }}
        className="print:hidden w-full min-w-0 text-xs rounded-lg border border-gray-200/80 dark:border-white/10 hover:border-gray-300 focus:border-[#254A9A] focus:outline-none bg-white dark:bg-white/5 px-2 py-1.5 resize-y text-gray-800 dark:text-white/80"
      />
      {/* A textarea clips long text on paper — print the full content as plain text instead. */}
      <span className="hidden print:block whitespace-pre-wrap break-words text-[10px] leading-snug text-black">{draft}</span>
    </>
  );
}

const TH = 'border border-gray-300 dark:border-white/15 px-2 py-1.5 text-left text-[11px] font-bold text-[#1C2B4A] dark:text-white/80 bg-[#F4F1FF] dark:bg-white/5';
const TD = 'border border-gray-200 dark:border-white/10 px-1.5 py-1 align-top text-xs';

function PrintButton() {
  return (
    <button
      type="button" onClick={() => window.print()}
      className="no-print h-8 px-3 rounded-lg bg-white dark:bg-white/10 border border-gray-200 dark:border-white/10 text-xs font-semibold text-gray-700 dark:text-white flex items-center gap-1.5"
    >
      <Printer className="w-3.5 h-3.5" /> Print
    </button>
  );
}

/** Daily Planner — Date/Day · Subject · Period · Topic · Class-work · Home-work · Teaching Aid · Remarks. */
export function NotebookDailyView({
  title, subject, days, readOnly, onSaveDay, tickFor,
}: {
  title: string;
  subject: string;
  days: MonthCalendarDay[];
  readOnly?: boolean;
  onSaveDay: (day: AcademicPlanDay, patch: Partial<Pick<EditPlanDayPayload, NotebookField>>) => void;
  tickFor: RowTick;
}) {
  return (
    <div id="planner-print" className="bg-white dark:bg-transparent rounded-2xl border border-gray-100 dark:border-white/10 p-3.5 sm:p-4">
      <style>{PRINT_CSS}</style>
      <div className="flex items-center justify-between mb-3 gap-3">
        <h2 className="text-sm font-bold text-[#1C2B4A] dark:text-white">Daily Planner · {title}</h2>
        <PrintButton />
      </div>

      {/* Mobile card layout — easy to scan & edit without horizontal scrolling */}
      <div className="md:hidden print:hidden space-y-2.5">
        {days.map((cd) => {
          const dateLabel = cd.date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
          if (!cd.planDay) {
            return (
              <div key={cd.dateKey} className="rounded-xl border border-dashed border-gray-200 dark:border-white/10 bg-gray-50/70 dark:bg-white/[0.03] px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-gray-500 dark:text-white/40">{dateLabel}</span>
                <span className="text-xs text-gray-400 dark:text-white/30 italic">{cd.offLabel}</span>
              </div>
            );
          }
          const d = cd.planDay;
          const locked = readOnly || d.blockType === 'assessment';
          const topic = [d.chapterName ?? d.examName, d.topicTitle].filter(Boolean).join(' — ') || (d.blockType === 'buffer' ? 'Buffer / free period' : '—');
          return (
            <div key={cd.dateKey} className="rounded-xl border border-gray-200/80 dark:border-white/10 bg-[#FAF9F6] dark:bg-white/[0.03] p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {d.blockType !== 'buffer' && (
                    <span className="mt-0.5 shrink-0">
                      <TickBox {...tickFor([d])} label={`Done: ${dateLabel}, ${topic}`} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-bold text-[#254A9A] dark:text-blue-300">{dateLabel}</span>
                      <span className="text-[11px] text-gray-400">· {subject}</span>
                      {d.blockType !== 'teach' && (
                        <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">{d.blockType}</span>
                      )}
                    </div>
                    <p className="text-sm font-bold text-[#1B2A4E] dark:text-white mt-0.5 leading-snug">{topic}</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 pt-1 border-t border-gray-200/60 dark:border-white/10">
                <div className="grid grid-cols-3 gap-2 items-center">
                  <span className="text-[11px] font-semibold text-gray-500">Period</span>
                  <div className="col-span-2">
                    <EditableCell rows={1} value={d.periodLabel} readOnly={locked} placeholder="e.g. I" onSave={(v) => onSaveDay(d, { periodLabel: v })} />
                  </div>
                </div>
                <div>
                  <span className="block text-[11px] font-semibold text-gray-500 mb-1">Class-work</span>
                  <EditableCell rows={2} value={d.classWork} readOnly={locked} placeholder="Add class-work…" onSave={(v) => onSaveDay(d, { classWork: v })} />
                </div>
                <div>
                  <span className="block text-[11px] font-semibold text-gray-500 mb-1">Home-work</span>
                  <EditableCell rows={2} value={d.homeWork} readOnly={locked} placeholder="Add home-work…" onSave={(v) => onSaveDay(d, { homeWork: v })} />
                </div>
                <div>
                  <span className="block text-[11px] font-semibold text-gray-500 mb-1">Teaching Aid</span>
                  <EditableCell rows={1} value={d.teachingAid} readOnly={locked} placeholder="Add teaching aid…" onSave={(v) => onSaveDay(d, { teachingAid: v })} />
                </div>
                <div>
                  <span className="block text-[11px] font-semibold text-gray-500 mb-1">Remarks</span>
                  <EditableCell rows={1} value={d.remarks} readOnly={locked} placeholder="Add remarks…" onSave={(v) => onSaveDay(d, { remarks: v })} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop & Print notebook table */}
      <div className="hidden md:block print:block overflow-x-auto">
      <table className="w-full border-collapse min-w-[900px]">
        <thead>
          <tr>
            {['Done', 'Date / Day', 'Subject', 'Period', 'Topic', 'Class-work', 'Home-work', 'Teaching Aid', 'Remarks'].map((h) => (
              <th key={h} className={TH}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((cd) => {
            const dateLabel = cd.date.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: '2-digit' });
            const dayName = cd.date.toLocaleDateString(undefined, { weekday: 'long' });
            if (!cd.planDay) {
              return (
                <tr key={cd.dateKey} className="bg-gray-50 dark:bg-white/[0.03]">
                  <td className={TD} />
                  <td className={TD}><p className="font-semibold">{dateLabel}</p><p className="text-gray-500">{dayName}</p></td>
                  <td className={`${TD} text-gray-400 italic`} colSpan={7}>{cd.offLabel}</td>
                </tr>
              );
            }
            const d = cd.planDay;
            const locked = readOnly || d.blockType === 'assessment';
            const topic = [d.chapterName ?? d.examName, d.topicTitle].filter(Boolean).join(' — ') || (d.blockType === 'buffer' ? 'Buffer / free period' : '—');
            return (
              <tr key={cd.dateKey}>
                <td className={`${TD} text-center`}>
                  {d.blockType !== 'buffer' && (
                    <span className="inline-flex p-2"><TickBox {...tickFor([d])} label={`Done: ${dateLabel}, ${topic}`} /></span>
                  )}
                </td>
                <td className={TD}><p className="font-semibold">{dateLabel}</p><p className="text-gray-500">{dayName}</p></td>
                <td className={TD}>{subject}</td>
                <td className={TD}><EditableCell rows={1} value={d.periodLabel} readOnly={locked} placeholder="I" onSave={(v) => onSaveDay(d, { periodLabel: v })} /></td>
                <td className={TD}>
                  <p className="whitespace-pre-wrap">{topic}</p>
                  {d.blockType !== 'teach' && <p className="text-[10px] uppercase tracking-wide text-gray-400 mt-0.5">{d.blockType}</p>}
                </td>
                <td className={TD}><EditableCell value={d.classWork} readOnly={locked} placeholder="Class-work" onSave={(v) => onSaveDay(d, { classWork: v })} /></td>
                <td className={TD}><EditableCell value={d.homeWork} readOnly={locked} placeholder="Home-work" onSave={(v) => onSaveDay(d, { homeWork: v })} /></td>
                <td className={TD}><EditableCell value={d.teachingAid} readOnly={locked} placeholder="Teaching aid" onSave={(v) => onSaveDay(d, { teachingAid: v })} /></td>
                <td className={TD}><EditableCell value={d.remarks} readOnly={locked} placeholder="Remarks" onSave={(v) => onSaveDay(d, { remarks: v })} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </div>
  );
}

interface MonthChapterRow { chapterName: string; topics: string[]; days: AcademicPlanDay[]; }

/** Chapters taught in a month (in teaching order) with the topic titles scheduled for each. */
export function chaptersForMonth(days: AcademicPlanDay[], monthKey: string): MonthChapterRow[] {
  const rows = new Map<string, MonthChapterRow>();
  for (const d of days) {
    if (isoDay(new Date(d.date)).slice(0, 7) !== monthKey) continue;
    if (d.blockType !== 'teach' && d.blockType !== 'revision') continue;
    const name = d.chapterName ?? (d.blockType === 'revision' ? 'Revision' : undefined);
    if (!name) continue;
    const row = rows.get(name) ?? { chapterName: name, topics: [], days: [] };
    row.days.push(d);
    if (d.topicTitle && !row.topics.includes(d.topicTitle)) row.topics.push(d.topicTitle);
    rows.set(name, row);
  }
  return [...rows.values()];
}

/** Monthly Planner — Subject · Topic · Teaching Method · Teaching Aid · C/W · H/W. */
export function NotebookMonthlyView({
  title, subject, monthLabel, monthKey, days, monthlyRows, readOnly, onSaveRow, tickFor,
}: {
  title: string;
  subject: string;
  monthLabel: string;
  monthKey: string;
  days: AcademicPlanDay[];
  monthlyRows: AcademicPlanMonthlyRow[];
  readOnly?: boolean;
  onSaveRow: (row: AcademicPlanMonthlyRow) => void;
  tickFor: RowTick;
}) {
  const chapters = chaptersForMonth(days, monthKey);
  const saved = (name: string) => monthlyRows.find((r) => r.monthKey === monthKey && r.chapterName === name);
  const save = (name: string, patch: Partial<AcademicPlanMonthlyRow>) =>
    onSaveRow({ ...(saved(name) ?? {}), monthKey, chapterName: name, ...patch });

  return (
    <div id="planner-print" className="bg-white dark:bg-transparent rounded-2xl border border-gray-100 dark:border-white/10 p-3.5 sm:p-4">
      <style>{PRINT_CSS}</style>
      <div className="flex items-center justify-between mb-3 gap-3">
        <h2 className="text-sm font-bold text-[#1C2B4A] dark:text-white">Monthly Planner for {monthLabel} · {title}</h2>
        <PrintButton />
      </div>
      {chapters.length === 0 ? (
        <p className="text-sm text-gray-400 py-8 text-center">No lessons are scheduled in this month.</p>
      ) : (
        <>
          {/* Mobile card layout — easy to scan & edit without horizontal scrolling */}
          <div className="md:hidden print:hidden space-y-2.5">
            {chapters.map((c) => {
              const row = saved(c.chapterName);
              const doneCount = c.days.filter((d) => tickFor([d]).checked).length;
              return (
                <div key={c.chapterName} className="rounded-xl border border-gray-200/80 dark:border-white/10 bg-[#FAF9F6] dark:bg-white/[0.03] p-3 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 shrink-0">
                      <TickBox {...tickFor(c.days)} label={`Done: ${c.chapterName}`} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-bold text-[#254A9A] dark:text-blue-300">{subject}</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EEF1F8] text-[#1B2A4E] dark:bg-white/10 dark:text-white/80">
                          {doneCount}/{c.days.length} done
                        </span>
                      </div>
                      <p className="text-sm font-bold text-[#1B2A4E] dark:text-white mt-0.5 leading-snug">{c.chapterName}</p>
                      {c.topics.length > 0 && (
                        <ul className="list-disc pl-4 mt-1 text-xs text-gray-600 dark:text-white/60 space-y-0.5">
                          {c.topics.map((t) => <li key={t}>{t}</li>)}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 pt-2 border-t border-gray-200/60 dark:border-white/10">
                    <div>
                      <span className="block text-[11px] font-semibold text-gray-500 mb-1">Teaching Method</span>
                      <EditableCell rows={2} value={row?.teachingMethod} readOnly={readOnly} placeholder="Add teaching method…" onSave={(v) => save(c.chapterName, { teachingMethod: v })} />
                    </div>
                    <div>
                      <span className="block text-[11px] font-semibold text-gray-500 mb-1">Teaching Aid</span>
                      <EditableCell rows={2} value={row?.teachingAid} readOnly={readOnly} placeholder="Add teaching aid…" onSave={(v) => save(c.chapterName, { teachingAid: v })} />
                    </div>
                    <div>
                      <span className="block text-[11px] font-semibold text-gray-500 mb-1">Class-work (C/W)</span>
                      <EditableCell rows={2} value={row?.classWork} readOnly={readOnly} placeholder="Add class-work…" onSave={(v) => save(c.chapterName, { classWork: v })} />
                    </div>
                    <div>
                      <span className="block text-[11px] font-semibold text-gray-500 mb-1">Home-work (H/W)</span>
                      <EditableCell rows={2} value={row?.homeWork} readOnly={readOnly} placeholder="Add home-work…" onSave={(v) => save(c.chapterName, { homeWork: v })} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop & Print notebook table */}
          <div className="hidden md:block print:block overflow-x-auto">
          <table className="w-full border-collapse min-w-[860px]">
            <thead>
              <tr>
                {['Done', 'Subject', 'Topic', 'Teaching Method', 'Teaching Aid', 'C/W', 'H/W'].map((h) => <th key={h} className={TH}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {chapters.map((c) => {
                const row = saved(c.chapterName);
                return (
                  <tr key={c.chapterName}>
                    <td className={`${TD} text-center`}>
                      <span className="inline-flex p-2"><TickBox {...tickFor(c.days)} label={`Done: ${c.chapterName}`} /></span>
                      <p className="text-[10px] text-gray-500 mt-1">{c.days.filter((d) => tickFor([d]).checked).length}/{c.days.length}</p>
                    </td>
                    <td className={TD}>{subject}</td>
                    <td className={TD}>
                      <p className="font-semibold">{c.chapterName}</p>
                      {c.topics.length > 0 && (
                        <ul className="list-disc pl-4 mt-0.5 text-gray-600 dark:text-white/60">
                          {c.topics.map((t) => <li key={t}>{t}</li>)}
                        </ul>
                      )}
                    </td>
                    <td className={TD}><EditableCell rows={4} value={row?.teachingMethod} readOnly={readOnly} placeholder="Teaching method" onSave={(v) => save(c.chapterName, { teachingMethod: v })} /></td>
                    <td className={TD}><EditableCell rows={4} value={row?.teachingAid} readOnly={readOnly} placeholder="Teaching aid" onSave={(v) => save(c.chapterName, { teachingAid: v })} /></td>
                    <td className={TD}><EditableCell rows={4} value={row?.classWork} readOnly={readOnly} placeholder="Class-work" onSave={(v) => save(c.chapterName, { classWork: v })} /></td>
                    <td className={TD}><EditableCell rows={4} value={row?.homeWork} readOnly={readOnly} placeholder="Home-work" onSave={(v) => save(c.chapterName, { homeWork: v })} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </>
      )}
    </div>
  );
}
