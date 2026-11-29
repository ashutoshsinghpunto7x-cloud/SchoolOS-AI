import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, UserPlus, X, Check } from 'lucide-react';
import { useTeacherClassSectionSubjectOptions } from '@/features/academic-plan/hooks/useTeacherClassOptions';
import { weakStudentsApi, WeakTarget } from '../api/weak-students.api';

const keyOf = (t: WeakTarget) => ['weak-students', t.class, t.section, t.subject] as const;

/** The teacher's own list of students who need extra help, per class and subject.
 *  The system only suggests (from published marks below the principal's cutoff);
 *  nobody is flagged until the teacher says so. The list belongs to the class, so
 *  a new teacher inherits it. */
export function WeakStudentsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { options, isLoading: optionsLoading } = useTeacherClassSectionSubjectOptions();
  const [picked, setPicked] = useState('');

  const chosen = options.find((o) => `${o.cls}||${o.section}||${o.subjectName}` === picked);
  const target: WeakTarget | null = chosen ? { class: chosen.cls, section: chosen.section, subject: chosen.subjectName } : null;

  const { data, isLoading, isError, error } = useQuery({
    queryKey: target ? keyOf(target) : ['weak-students', 'none'],
    queryFn: () => weakStudentsApi.get(target as WeakTarget),
    enabled: !!target,
  });

  const [actionError, setActionError] = useState('');
  const setStatus = useMutation({
    mutationFn: (v: { studentId: string; status: 'weak' | 'not_weak' }) => weakStudentsApi.setStatus({ ...(target as WeakTarget), ...v }),
    onMutate: () => setActionError(''),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['weak-students'] }),
    onError: (e) => setActionError(e instanceof Error ? e.message : 'Could not save — please try again'),
  });
  const busyId = setStatus.isPending ? setStatus.variables?.studentId : undefined;

  return (
    <div className="min-h-screen bg-[#FBF8F3] dark:bg-transparent">
      <div className="px-5 pt-6 pb-24 max-w-3xl mx-auto">
        <button onClick={() => navigate('/teacher/academic-plan')} type="button"
          className="flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-900 mb-4 -ml-1 p-1">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>

        <h1 className="text-[28px] sm:text-[36px] font-bold text-gray-900 dark:text-white tracking-tight leading-none">Weak students</h1>
        <p className="text-base text-gray-500 dark:text-white/40 mt-2">
          Students who need extra help in your subject. You decide who is on the list — suggestions come from published marks and are never added without you.
        </p>

        <label className="block mt-6 text-xs font-semibold text-gray-600 dark:text-white/60">
          Class and subject
          <select value={picked} onChange={(e) => setPicked(e.target.value)} disabled={optionsLoading}
            className="mt-1 block w-full h-12 px-3 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 dark:text-white text-sm">
            <option value="">{optionsLoading ? 'Loading…' : 'Select…'}</option>
            {options.map((o) => (
              <option key={`${o.cls}||${o.section}||${o.subjectName}`} value={`${o.cls}||${o.section}||${o.subjectName}`}>
                Class {o.cls}-{o.section} · {o.subjectName}
              </option>
            ))}
          </select>
        </label>

        {actionError && <p role="alert" className="mt-4 text-sm font-medium text-red-600">{actionError}</p>}

        {target && isLoading && <Loader2 className="w-5 h-5 animate-spin text-gray-400 mt-8" />}
        {target && isError && <p role="alert" className="mt-6 text-sm font-semibold text-red-600">{error instanceof Error ? error.message : 'Could not load'}</p>}

        {data && (
          <>
            <section className="mt-8" aria-labelledby="weak-list">
              <h2 id="weak-list" className="text-base font-bold text-gray-900 dark:text-white">
                On your weak list <span className="text-gray-400 font-medium">({data.weak.length} of {data.rosterSize})</span>
              </h2>
              {data.weak.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-white/50 mt-2">No one yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-gray-100 dark:divide-white/10 rounded-2xl bg-white dark:bg-white/5 border border-gray-100 dark:border-white/10">
                  {data.weak.map((s) => (
                    <li key={s.studentId} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{s.name}{s.rollNumber ? ` · Roll ${s.rollNumber}` : ''}</p>
                        <p className="text-xs text-gray-500 dark:text-white/50">
                          {s.currentPercent != null ? `Now ${s.currentPercent}%` : 'No marks yet'}
                          {s.percentAtFlag != null && s.currentPercent !== s.percentAtFlag ? ` · was ${s.percentAtFlag}% when added` : ''}
                          {s.markedBy ? ` · added by ${s.markedBy}` : ''}
                        </p>
                      </div>
                      <button type="button" disabled={busyId === s.studentId}
                        onClick={() => setStatus.mutate({ studentId: s.studentId, status: 'not_weak' })}
                        aria-label={`Remove ${s.name} from weak list`}
                        className="h-10 px-3 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-100 disabled:opacity-50 flex items-center gap-1.5">
                        <X className="w-4 h-4" /> Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="mt-8" aria-labelledby="weak-suggest">
              <h2 id="weak-suggest" className="text-base font-bold text-gray-900 dark:text-white">Suggested for you to review</h2>
              <p className="text-xs text-gray-500 dark:text-white/50 mt-1">Average below {data.cutoffPercent}% in published exams this year. Absent students are not counted.</p>
              {data.suggestions.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-white/50 mt-3">Nothing to review.</p>
              ) : (
                <ul className="mt-3 divide-y divide-gray-100 dark:divide-white/10 rounded-2xl bg-white dark:bg-white/5 border border-gray-100 dark:border-white/10">
                  {data.suggestions.map((s) => (
                    <li key={s.studentId} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{s.name}{s.rollNumber ? ` · Roll ${s.rollNumber}` : ''}</p>
                        <p className="text-xs text-gray-500 dark:text-white/50">{s.percent}% across {s.examsCounted} exam{s.examsCounted === 1 ? '' : 's'}</p>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <button type="button" disabled={busyId === s.studentId}
                          onClick={() => setStatus.mutate({ studentId: s.studentId, status: 'weak' })}
                          aria-label={`Add ${s.name} to weak list`}
                          className="h-10 px-3 rounded-xl bg-orange-500 text-white text-sm font-semibold hover:bg-orange-600 disabled:opacity-50 flex items-center gap-1.5">
                          <UserPlus className="w-4 h-4" /> Add
                        </button>
                        <button type="button" disabled={busyId === s.studentId}
                          onClick={() => setStatus.mutate({ studentId: s.studentId, status: 'not_weak' })}
                          aria-label={`${s.name} is not weak`}
                          className="h-10 px-3 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 flex items-center gap-1.5">
                          <Check className="w-4 h-4" /> Not weak
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
