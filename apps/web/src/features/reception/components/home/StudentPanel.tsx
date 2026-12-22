import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { AttendanceStatus, ClassAttendanceOverviewRow, FrontOfficeStudentSummary, Student } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useCalmDashboardUi } from '@/hooks/useCalmDashboardUi';
import { localDateString } from '@/lib/date';
import { useStudentAttendanceHistory } from '@/features/attendance/hooks/useAttendance';
import { useStudentsPaginated } from '@/features/students/hooks/useStudents';
import { useStudentSummary } from '../../hooks/useFrontOffice';
import { HEADING_FONT, formatPhone, matchClassQuery, telHref } from '../../lib';
import { ReportCardDialog } from './ReportCardDialog';
import { StudentFace } from './StudentFace';
import { Note, Panel, useDebounced } from './ui';

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** Find a student, then see attendance, results and the parent's number without leaving the desk. */
export function StudentPanel({ firstName, classes, classLabel, picked, onPick, school, onNavigate }: {
  firstName: string;
  classes: ClassAttendanceOverviewRow[];
  classLabel: (cls: string, section: string) => string;
  /** Chosen here or from the class list below. */
  picked: Student | null;
  onPick: (s: Student) => void;
  school: string;
  onNavigate: (path: string) => void;
}) {
  const calm = useCalmDashboardUi();
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim());
  const classHit = useMemo(() => matchClassQuery(search, classes), [search, classes]);
  // Phone numbers are stored without spaces but often typed with them.
  const term = /^[\d\s+-]+$/.test(search) ? search.replace(/[\s+-]/g, '') : search;
  const { data, isLoading, isError } = useStudentsPaginated({
    status: 'active', limit: 20,
    ...(classHit ?? { search: term || undefined }),
  });

  const results = useMemo(() => {
    // Before anything is typed, four students fit without a scrollbar.
    const list = (data?.data ?? []).slice(0, search ? undefined : 4);
    // A student opened from the class list moves to the top of the default list.
    return picked && !search && !list.some((s) => s._id === picked._id)
      ? [picked, ...list.slice(0, 3)]
      : list;
  }, [data, picked, search]);
  const selected = results.find((s) => s._id === picked?._id) ?? results[0];

  return (
    <Panel color="#E2D3FE" label="Find a student" className="pt-[17px] pb-5 px-6">
      <div className={cn('flex items-center gap-6', !calm && 'pl-0.5')}>
        {/* The standard look has the date in the page header instead. */}
        {!calm && <div className="min-w-0 shrink-0 max-w-[46%]">
          <h1 className={cn('m-0 text-[28px] min-[1400px]:text-[34px] leading-[40px] font-bold text-[#1B2A4E] truncate', HEADING_FONT)}>
            {greeting()}{firstName ? `, ${firstName}` : ''}
          </h1>
          <p className="m-0 text-[16px] leading-[22px] text-[#2F3E60]">
            {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>}
        <label className={cn('flex-1 min-w-0 px-6 flex items-center gap-3.5 bg-white border-[#8E70D6] focus-within:border-[#5B3BB0]',
          calm ? 'h-[54px] rounded-[15px] border-2' : 'ml-auto max-w-[460px] h-[62px] rounded-full border-[3px]')}>
          <Search className="w-5 h-5 text-[#4B36A0] shrink-0" strokeWidth={2.4} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Student, class or parent’s phone"
            aria-label="Search by student, class or parent’s phone"
            className="w-full min-w-0 bg-transparent text-[17px] text-[#1B2A4E] placeholder:text-[#5F6880] outline-none focus-visible:outline-none"
          />
        </label>
      </div>

      <div className="mt-3 flex-1 min-h-0 grid grid-cols-[minmax(150px,196px)_minmax(0,1fr)] gap-3.5">
        <ul className="m-0 p-0 list-none min-h-0 overflow-y-auto space-y-1">
          {results.map((s) => (
            <li key={s._id}>
              <button type="button" onClick={() => onPick(s)} aria-pressed={selected?._id === s._id}
                className={cn('w-full h-[68px] px-2.5 flex items-center gap-3 rounded-[18px] text-left cursor-pointer transition-colors',
                  selected?._id === s._id ? 'bg-white' : 'hover:bg-white/45')}>
                <StudentFace student={s} size={48} />
                <span className="min-w-0">
                  <span className="block text-[15px] leading-5 font-semibold text-[#1B2A4E] truncate" title={s.fullName}>{s.fullName}</span>
                  <span className="block text-[14px] leading-[19px] text-[#3F4B68] truncate">Class {classLabel(s.class, s.section)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <div className="min-h-0 rounded-[20px] bg-white px-5 py-4 overflow-y-auto">
          {selected ? (
            <StudentDetail key={selected._id} student={selected} classLabel={classLabel(selected.class, selected.section)} school={school} onNavigate={onNavigate} />
          ) : (
            <Note className="py-24">
              {isLoading ? 'Loading students…'
                : isError ? 'Students could not be loaded. Check the internet and try again.'
                : search ? `No student found for “${search}”.`
                : 'No students have been added yet.'}
            </Note>
          )}
        </div>
      </div>
    </Panel>
  );
}

function StudentDetail({ student, classLabel, school, onNavigate }: {
  student: Student; classLabel: string; school: string; onNavigate: (path: string) => void;
}) {
  const calm = useCalmDashboardUi();
  const { data: summary, isLoading, isError } = useStudentSummary(student._id);
  const [reportOpen, setReportOpen] = useState(false);
  const exams = summary?.exams ?? [];

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-4">
        <StudentFace student={student} size={74} />
        <button type="button" onClick={() => onNavigate(`/students/${student._id}`)} title="Open full profile" className="min-w-0 flex-1 text-left cursor-pointer group">
          <span className={cn('block text-[24px] leading-[30px] font-bold text-[#1B2A4E] truncate group-hover:underline', HEADING_FONT)}>{student.fullName}</span>
          <span className="block text-[15px] text-[#3F4B68] truncate">Class {classLabel}{student.rollNumber ? `, roll number ${student.rollNumber}` : ''}</span>
        </button>
        <dl className="m-0 shrink-0 max-w-[42%] text-[14px] leading-[21px] text-[#3F4B68] [&>div]:flex [&>div]:gap-1 [&_dd]:m-0 [&_dd]:min-w-0 [&_dd]:truncate [&_dd]:font-semibold [&_dd]:text-[#1B2A4E]">
          <div><dt>Parent:</dt><dd>{student.fatherName || student.motherName || 'Not added'}</dd></div>
          <div><dt>Phone:</dt><dd>{student.parentPhone ? <a className="hover:underline" href={telHref(student.parentPhone)}>{formatPhone(student.parentPhone)}</a> : 'Not added'}</dd></div>
          <div><dt>Bus:</dt><dd title={summary?.busRoute}>{isLoading ? '…' : isError ? 'Not loaded' : summary?.busRoute ?? 'Not on a bus'}</dd></div>
        </dl>
      </div>

      <div className="mt-2.5 flex-1 grid grid-cols-2 gap-5">
        <MonthAttendance studentId={student._id} />
        <LatestResult exam={exams[0]} loading={isLoading} failed={isError} />
      </div>

      <div className={cn(calm ? '[&>button]:rounded-[12px] [&>button]:whitespace-nowrap max-[1399px]:[&>button]:text-[13px]' : '[&>button]:rounded-full', 'mt-2.5 grid grid-cols-3 gap-2 [&>button]:h-11 [&>button]:px-2 [&>button]:text-[14px] [&>button]:font-bold [&>button]:cursor-pointer [&>button]:transition-colors')}>
        <button type="button" disabled={!summary} onClick={() => setReportOpen(true)} className="bg-[#1B2A4E] hover:bg-[#2A3D6E] text-white disabled:opacity-50">Full report card</button>
        <button type="button" onClick={() => onNavigate(`/students/${student._id}/communications`)} className="bg-[#14703F] hover:bg-[#0F5A32] text-white">Message parent</button>
        <button type="button" onClick={() => onNavigate(`/reception/gate-pass?student=${student._id}`)} className={calm ? 'bg-[#ECE9F8] hover:bg-[#DFDFF3] text-[#1B2A4E]' : 'bg-[#E8DDFD] hover:bg-[#DACBFA] text-[#33265F]'}>Early leave pass</button>
      </div>

      {reportOpen && <ReportCardDialog student={student} classLabel={classLabel} exams={exams} school={school} onClose={() => setReportOpen(false)} />}
    </div>
  );
}

const DAY_STYLE: Record<AttendanceStatus, { className: string; label: string }> = {
  present:        { className: 'bg-[#D1F4E0] text-[#0F5A32]', label: 'Present' },
  late:           { className: 'bg-[#FEE9A8] text-[#6B4A00]', label: 'Late' },
  half_day:       { className: 'bg-[#FEE9A8] text-[#6B4A00]', label: 'Half day' },
  absent:         { className: 'bg-[#CA3224] text-white',     label: 'Absent' },
  leave_approved: { className: 'bg-[#E4E6EE] text-[#3F4B68]', label: 'On leave' },
};

function MonthAttendance({ studentId }: { studentId: string }) {
  const calm = useCalmDashboardUi();
  const now = new Date();
  const { data, isLoading, isError } = useStudentAttendanceHistory(studentId, {
    dateFrom: localDateString(new Date(now.getFullYear(), now.getMonth(), 1)), dateTo: localDateString(now), limit: 31,
  });
  const month = now.toLocaleDateString('en-GB', { month: 'long' });
  const days = [...(data?.data ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const came = days.filter((d) => d.status === 'present' || d.status === 'late' || d.status === 'half_day').length;
  const absent = days.filter((d) => d.status === 'absent').map((d) => Number(d.date.slice(8, 10)));

  return (
    <div className="min-w-0">
      <h3 className="m-0 text-[16px] leading-6 font-semibold text-[#1B2A4E] whitespace-nowrap">
        Attendance {days.length > 0 && (
          <span className={cn('ml-1 text-[22px] font-bold', calm ? 'text-[#1B2A4E]' : 'text-[#14703F]', HEADING_FONT)}>{Math.round((came / days.length) * 100)}%</span>
        )}
      </h3>
      {days.length === 0 ? (
        <p className="m-0 mt-1 text-[14px] text-[#3F4B68]">
          {isLoading ? 'Loading…' : isError ? 'Attendance could not be loaded.' : `Not marked yet in ${month}.`}
        </p>
      ) : (
        <>
          <p className="m-0 mb-1.5 text-[14px] leading-5 text-[#3F4B68]">
            {came} of {days.length} days{calm && absent.length > 0 ? `, absent on ${absent.length > 3 ? `${absent.length} days` : absent.join(', ')}` : ` in ${month}`}
          </p>
          <ul className="m-0 p-0 list-none flex flex-wrap gap-1 max-w-[266px]">
            {days.map((d) => (
              <li key={d._id} title={DAY_STYLE[d.status].label} aria-label={`${Number(d.date.slice(8, 10))} ${month}: ${DAY_STYLE[d.status].label}`}
                className={cn('w-[26px] h-[26px] rounded-[8px] flex items-center justify-center text-[12px] font-bold tabular-nums', DAY_STYLE[d.status].className)}>
                {Number(d.date.slice(8, 10))}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const SHORT_SUBJECT: [RegExp, string][] = [
  [/^math/i, 'Maths'], [/^social/i, 'Social'], [/^computer/i, 'Computer'], [/^(general knowledge|g\.?k)/i, 'G.K.'],
  [/^environment/i, 'EVS'], [/^physical/i, 'P.E.'],
];
const shortSubject = (s: string) => SHORT_SUBJECT.find(([re]) => re.test(s))?.[1] ?? s;

function LatestResult({ exam, loading, failed }: { exam?: FrontOfficeStudentSummary['exams'][number]; loading: boolean; failed: boolean }) {
  const calm = useCalmDashboardUi();
  const scored = (exam?.subjects ?? []).filter((s) => typeof s.percentage === 'number').slice(0, 6);
  return (
    <div className="min-w-0">
      <h3 className="m-0 text-[16px] leading-6 font-semibold text-[#1B2A4E] whitespace-nowrap">
        Report card {typeof exam?.overallPercentage === 'number' && (
          <span className={cn('ml-1 text-[22px] font-bold', calm ? 'text-[#1B2A4E]' : 'text-[#5B3BB0]', HEADING_FONT)}>{exam.overallPercentage}%</span>
        )}
      </h3>
      {scored.length === 0 ? (
        <p className="m-0 mt-1 text-[14px] text-[#3F4B68]">
          {loading ? 'Loading…' : failed ? 'Results could not be loaded.' : 'No results published yet.'}
        </p>
      ) : (
        <ul title={exam?.examName} aria-label={`Percent in each subject, ${exam?.examName}`} className="m-0 p-0 list-none flex items-end gap-1">
          {scored.map((s) => (
            <li key={s.subject} className="flex-1 min-w-0 flex flex-col items-center">
              <span className="text-[13px] leading-[18px] font-semibold text-[#1B2A4E] tabular-nums">{Math.round(s.percentage!)}</span>
              <span className={cn('w-[27px] max-w-full rounded-[7px]', calm ? 'bg-[#A98FE6]' : 'bg-[#6A4AB9]')} style={{ height: Math.max(4, s.percentage! * 0.8) }} />
              <span className="mt-1 w-full text-center text-[13px] leading-[17px] text-[#3F4B68] truncate" title={s.subject}>{shortSubject(s.subject)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
