import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Search, ChevronDown } from 'lucide-react';
import { weakStudentsApi } from '../api/weak-students.api';

const classLabel = (s: { class: string; section: string }) => `${s.class}-${s.section}`;

function Select({ value, onChange, children, label }: { value: string; onChange: (v: string) => void; children: React.ReactNode; label: string }) {
  return (
    <div className="relative">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}
        className="appearance-none h-11 pl-4 pr-10 rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 dark:text-white text-sm font-semibold text-gray-800 cursor-pointer">
        {children}
      </select>
      <ChevronDown className="w-4 h-4 text-gray-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
    </div>
  );
}

function Tile({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex-1 min-w-[140px] rounded-2xl bg-white dark:bg-white/5 border border-gray-100 dark:border-white/10 px-4 py-3">
      <p className="text-xs text-gray-500 dark:text-white/50">{label}</p>
      <p className="text-2xl font-bold text-gray-900 dark:text-white mt-0.5">{value}</p>
    </div>
  );
}

/** School-wide view of every student a teacher has put on a weak list, grouped by
 *  student so children who need help in several subjects stand out first. Read-only:
 *  the lists belong to the teachers; leadership only watches and follows up. */
export function WeakStudentsOverviewPage({ backPath }: { backPath: string }) {
  const navigate = useNavigate();
  const { data, isLoading, isError, error } = useQuery({ queryKey: ['weak-students', 'overview'], queryFn: () => weakStudentsApi.getOverview() });
  const [search, setSearch] = useState('');
  const [cls, setCls] = useState('');
  const [subject, setSubject] = useState('');

  const classes = useMemo(
    () => [...new Set((data?.students ?? []).map(classLabel))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [data],
  );
  const subjects = useMemo(
    () => [...new Set((data?.students ?? []).flatMap((s) => s.subjects.map((x) => x.subject)))].sort(),
    [data],
  );

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.students ?? []).filter((s) =>
      (!term || s.name.toLowerCase().includes(term)) &&
      (!cls || classLabel(s) === cls) &&
      (!subject || s.subjects.some((x) => x.subject === subject)));
  }, [data, search, cls, subject]);

  const multi = (data?.students ?? []).filter((s) => s.subjects.length >= 2).length;

  return (
    <div className="min-h-screen bg-[#FDF8F3] dark:bg-transparent pb-24">
      <div className="px-5 sm:px-8 pt-6 max-w-5xl mx-auto">
        <button onClick={() => navigate(backPath)} type="button" className="flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-gray-900 mb-4 -ml-1 p-1">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>

        <h1 className="text-[30px] sm:text-[40px] font-extrabold text-gray-900 dark:text-white tracking-tight leading-none">Weak students</h1>
        <p className="text-base text-gray-500 dark:text-white/40 mt-2">
          Students teachers have marked as needing extra help. Each teacher keeps their own list; this is the whole school at a glance.
        </p>

        {isLoading && <Loader2 className="w-5 h-5 animate-spin text-gray-400 mt-8" />}
        {isError && <p role="alert" className="mt-6 text-sm font-semibold text-red-600">{error instanceof Error ? error.message : 'Could not load'}</p>}

        {data && (
          <>
            <div className="flex flex-wrap gap-3 mt-6">
              <Tile label="Students on a weak list" value={data.totalStudents} />
              <Tile label="Weak in 2 or more subjects" value={multi} />
              <Tile label="Subject flags in total" value={data.totalFlags} />
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-gray-500 absolute left-4 top-1/2 -translate-y-1/2" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search student…" aria-label="Search student"
                  className="w-full h-11 pl-11 pr-4 rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 dark:text-white text-sm" />
              </div>
              <Select label="Filter by class" value={cls} onChange={setCls}>
                <option value="">All classes</option>
                {classes.map((c) => <option key={c} value={c}>Class {c}</option>)}
              </Select>
              <Select label="Filter by subject" value={subject} onChange={setSubject}>
                <option value="">All subjects</option>
                {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </div>

            {data.totalStudents === 0 ? (
              <p className="mt-10 text-center text-sm text-gray-500 dark:text-white/50">
                No teacher has marked anyone yet. Suggestions appear to teachers for students averaging below {data.cutoffPercent}%.
              </p>
            ) : rows.length === 0 ? (
              <p className="mt-10 text-center text-sm text-gray-500 dark:text-white/50">No students match these filters.</p>
            ) : (
              <ul className="mt-5 divide-y divide-gray-100 dark:divide-white/10 rounded-2xl bg-white dark:bg-white/5 border border-gray-100 dark:border-white/10">
                {rows.map((s) => (
                  <li key={s.studentId} className="px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div>
                        <p className="text-sm font-bold text-gray-900 dark:text-white">{s.name}</p>
                        <p className="text-xs text-gray-500 dark:text-white/50">Class {classLabel(s)}{s.rollNumber ? ` · Roll ${s.rollNumber}` : ''}</p>
                      </div>
                      {s.subjects.length >= 2 && (
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-100">
                          {s.subjects.length} subjects
                        </span>
                      )}
                    </div>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {s.subjects.map((x) => (
                        <li key={x.subject} className="text-xs rounded-full bg-gray-50 dark:bg-white/10 border border-gray-100 dark:border-white/10 px-3 py-1 text-gray-700 dark:text-white/80">
                          <span className="font-semibold">{x.subject}</span>
                          {x.percentAtFlag != null ? ` · ${x.percentAtFlag}%` : ''}
                          {x.markedByName ? ` · by ${x.markedByName}` : ''}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
