import { useState } from 'react';
import { CalendarCheck, Trash2, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useSyllabusDeadlines, useSetSyllabusDeadline, useRemoveSyllabusDeadline } from '../hooks/useAcademicPlan';
import type { ReflowResult } from '../api/academic-plan.api';
import { localDateString } from '@/lib/date';

const todayKey = () => localDateString();
const prettyDate = (k: string) => new Date(`${k}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

interface Props {
  /** Only the principal/admin may set dates; coordinators see them read-only. */
  canEdit: boolean;
  classes: string[];
  subjects: string[];
}

/** Principal-set "finish syllabus by" dates. Teachers never enter dates: when one
 *  is saved, every affected teaching plan re-adjusts itself automatically. */
export function SyllabusDeadlinesCard({ canEdit, classes, subjects }: Props) {
  const { data: deadlines, isLoading } = useSyllabusDeadlines();
  const save = useSetSyllabusDeadline();
  const remove = useRemoveSyllabusDeadline();
  const [cls, setCls] = useState('');
  const [subject, setSubject] = useState('');
  const [finishBy, setFinishBy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<ReflowResult[] | null>(null);

  const onSave = () => {
    setError('');
    setResult(null);
    if (!cls) return setError('Choose a class.');
    if (!finishBy) return setError('Choose the finish-by date.');
    save.mutate(
      { class: cls, subject: subject || undefined, finishBy },
      {
        onSuccess: (r) => { setResult(r.reflowed); setFinishBy(''); },
        onError: (e) => setError(e instanceof Error ? e.message : 'Could not save'),
      },
    );
  };

  const onRemove = (id: string) => {
    setError('');
    setResult(null);
    remove.mutate(id, {
      onSuccess: (r) => setResult(r.reflowed),
      onError: (e) => setError(e instanceof Error ? e.message : 'Could not remove'),
    });
  };

  const shortPlans = (result ?? []).filter((r) => r.ok && (r.shortBy ?? 0) > 0);
  const failedPlans = (result ?? []).filter((r) => !r.ok);

  return (
    <section className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 p-5 mt-4" aria-labelledby="deadlines-title">
      <div className="flex items-center gap-2 mb-1">
        <CalendarCheck className="w-5 h-5 text-orange-500" />
        <h2 id="deadlines-title" className="text-base font-bold text-gray-900 dark:text-white">Syllabus finish-by dates</h2>
      </div>
      <p className="text-sm text-gray-500 dark:text-white/50 mb-4">
        Set the date a subject's syllabus must be complete. Every teacher's plan for it adjusts automatically — lessons already taught or edited by hand are kept.
      </p>

      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
      ) : (deadlines ?? []).length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-white/50 mb-4">No dates set yet — plans spread the syllabus across the whole year.</p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-white/10 mb-4">
          {(deadlines ?? []).map((d) => (
            <li key={d._id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900 dark:text-white">Class {d.class} · {d.subject || 'All subjects'}</p>
                <p className="text-xs text-gray-500 dark:text-white/50">Finish by {prettyDate(d.finishBy)} · set by {d.setByName}</p>
              </div>
              {canEdit && (
                <button type="button" onClick={() => onRemove(d._id)} disabled={remove.isPending}
                  aria-label={`Remove date for Class ${d.class} ${d.subject || 'all subjects'}`}
                  className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-50">
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-gray-600 dark:text-white/60">
            Class
            <select value={cls} onChange={(e) => setCls(e.target.value)}
              className="mt-1 block h-11 min-w-[7rem] px-3 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 dark:text-white text-sm">
              <option value="">Select…</option>
              {classes.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-gray-600 dark:text-white/60">
            Subject
            <select value={subject} onChange={(e) => setSubject(e.target.value)}
              className="mt-1 block h-11 min-w-[9rem] px-3 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 dark:text-white text-sm">
              <option value="">All subjects</option>
              {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-gray-600 dark:text-white/60">
            Finish by
            <input type="date" value={finishBy} min={todayKey()} onChange={(e) => setFinishBy(e.target.value)}
              className="mt-1 block h-11 px-3 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 dark:text-white text-sm" />
          </label>
          <button type="button" onClick={onSave} disabled={save.isPending}
            className="h-11 px-5 rounded-xl bg-orange-500 text-white text-sm font-semibold hover:bg-orange-600 disabled:opacity-60 flex items-center gap-2">
            {save.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            Save and adjust plans
          </button>
        </div>
      )}

      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-600">{error}</p>}

      {result && (
        <div className="mt-4 space-y-2" role="status">
          <p className="flex items-center gap-2 text-sm font-semibold text-green-700">
            <CheckCircle2 className="w-4 h-4" /> {result.filter((r) => r.ok).length} plan(s) adjusted.
          </p>
          {shortPlans.map((r, i) => (
            <p key={i} className="flex items-start gap-2 text-sm text-amber-700">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              Class {r.class}{r.section ? `-${r.section}` : ''} {r.subject} cannot finish in time — short by {r.shortBy} period(s). Consider a later date.
            </p>
          ))}
          {failedPlans.map((r, i) => (
            <p key={i} className="flex items-start gap-2 text-sm text-red-600">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              Class {r.class}{r.section ? `-${r.section}` : ''} {r.subject} was not adjusted: {r.error}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
