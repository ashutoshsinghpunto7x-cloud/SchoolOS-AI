import { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import type { ClassAttendanceOverviewRow, Student } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useCalmDashboardUi } from '@/hooks/useCalmDashboardUi';
import { useStudentsPaginated } from '@/features/students/hooks/useStudents';
import { useTeachersPaginated } from '@/features/teachers/hooks/useTeachers';
import { formatPhone, compareStudents } from '../../lib';
import { PrintTable } from './PrintTable';
import { Note, Panel, PanelTitle, Segmented } from './ui';

const CALM_PRINT = 'rounded-[12px] bg-white hover:bg-[#F2FBF4] text-[#1B2A4E]';
const greenButton = 'mt-2.5 w-full h-11 shrink-0 rounded-full bg-[#14603A] hover:bg-[#0F4C2D] text-white text-[14px] font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors';

interface ClassListsProps {
  classes: ClassAttendanceOverviewRow[];
  classesLoading: boolean;
  classLabel: (cls: string, section: string) => string;
  school: string;
  onPickStudent: (s: Student) => void;
  onNavigate: (path: string) => void;
}

export function ClassListsPanel(props: ClassListsProps) {
  const [tab, setTab] = useState<'students' | 'teachers'>('students');
  return (
    <Panel color="#D3F0DC" label="Class lists" className="pt-4 pb-[18px] px-[21px]">
      <div className="flex items-center justify-between gap-3 mb-2.5 shrink-0">
        <PanelTitle>Class lists</PanelTitle>
        <Segmented label="Show" trackColor="#A6D7BA" value={tab} onChange={setTab}
          options={[{ value: 'students', label: 'Students' }, { value: 'teachers', label: 'Teachers' }]} />
      </div>
      {tab === 'students' ? <StudentsTab {...props} /> : <TeachersTab school={props.school} onNavigate={props.onNavigate} />}
    </Panel>
  );
}

const classKey = (c: ClassAttendanceOverviewRow) => `${c.class}|${c.section}`;

function StudentsTab({ classes, classesLoading, classLabel, school, onPickStudent }: ClassListsProps) {
  const calm = useCalmDashboardUi();
  const [chosen, setChosen] = useState<string | null>(null);
  const current = classes.find((c) => classKey(c) === chosen) ?? classes[0];

  if (!current) return <Note>{classesLoading ? 'Loading classes…' : 'No classes have been set up yet.'}</Note>;

  return (
    <>
      <div className="grid grid-cols-8 gap-1.5 max-h-[82px] shrink-0 overflow-y-auto">
        {classes.map((c) => {
          const text = classLabel(c.class, c.section);
          const on = c === current;
          return (
            <button key={classKey(c)} type="button" aria-pressed={on} aria-label={`Class ${text}`} title={`Class ${text}`} onClick={() => setChosen(classKey(c))}
              className={cn('h-[38px] px-1 rounded-[11px] text-[14px] font-bold truncate cursor-pointer transition-colors', text.length > 4 && 'col-span-2', calm && 'max-[1399px]:text-[12px] max-[1399px]:px-0.5',
                calm ? (on ? 'bg-[#1B2A4E] text-white' : 'bg-white text-[#1B2A4E] hover:bg-[#F2FBF4]')
                  : on ? 'bg-[#146039] text-white' : 'bg-white text-[#14512F] hover:bg-[#EEFAF2]')}>
              {text}
            </button>
          );
        })}
      </div>
      <ClassStudents key={classKey(current)} row={current} label={classLabel(current.class, current.section)} school={school} onPick={onPickStudent} />
    </>
  );
}

function ClassStudents({ row, label, school, onPick }: {
  row: ClassAttendanceOverviewRow; label: string; school: string; onPick: (s: Student) => void;
}) {
  const calm = useCalmDashboardUi();
  const [printing, setPrinting] = useState(false);
  const { data, isLoading, isError, isPlaceholderData } = useStudentsPaginated({ class: row.class, section: row.section, status: 'active', limit: 200 });
  const waiting = isLoading || isPlaceholderData;
  const students = useMemo(
    () => [...(data?.data ?? [])].sort(compareStudents),
    [data],
  );

  return (
    <>
      <p className="m-0 mt-2 mb-1.5 shrink-0 text-[15px] leading-[22px] text-[#1B2A4E] truncate">
        <b>Class {label}</b>, {row.classTeacherName ? `class teacher ${row.classTeacherName}` : 'no class teacher yet'}
      </p>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {waiting ? <Note className="py-4">Loading students…</Note>
          : isError ? <Note className="py-4">Students could not be loaded.</Note>
          : students.length === 0 ? <Note className="py-4">No students in this class yet.</Note>
          : (
            <ol className="m-0 p-0 list-none grid grid-cols-2 gap-x-3">
              {students.map((s, i) => (
                <li key={s._id} className="min-w-0">
                  <button type="button" onClick={() => onPick(s)} title={`Show ${s.fullName} above`}
                    className="w-full h-[31px] flex items-center text-left text-[15px] text-[#1B2A4E] cursor-pointer rounded-lg hover:bg-white/55">
                    <span className="min-w-[23px] pr-1 text-[#2F5A43] tabular-nums">{s.rollNumber || i + 1}</span>
                    <span className="truncate">{s.fullName}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
      </div>
      <button type="button" disabled={waiting || students.length === 0} onClick={() => setPrinting(true)} className={cn(greenButton, calm && CALM_PRINT)}>
        <Printer className="w-4 h-4" /> {waiting || students.length === 0 ? 'Print class list' : `Print all ${students.length} students`}
      </button>
      {printing && (
        <PrintTable
          school={school}
          title={`Class ${label}`}
          subtitle={[row.classTeacherName && `Class teacher: ${row.classTeacherName}`, `${students.length} students`].filter(Boolean).join('. ')}
          columns={['Roll', 'Student', 'Father', 'Mother', 'Parent’s phone']}
          rows={students.map((s, i) => [s.rollNumber || i + 1, s.fullName, s.fatherName, s.motherName, formatPhone(s.parentPhone)])}
          onDone={() => setPrinting(false)}
        />
      )}
    </>
  );
}

function TeachersTab({ school, onNavigate }: { school: string; onNavigate: (path: string) => void }) {
  const { data, isLoading, isError } = useTeachersPaginated({ status: 'active', limit: 100, sortBy: 'fullName', sortOrder: 'asc' });
  const calm = useCalmDashboardUi();
  const [printing, setPrinting] = useState(false);
  const teachers = data?.data ?? [];
  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {isLoading ? <Note>Loading teachers…</Note>
          : isError ? <Note>Teachers could not be loaded.</Note>
          : teachers.length === 0 ? <Note>No teachers have been added yet.</Note>
          : (
            <ul className="m-0 p-0 list-none">
              {teachers.map((t) => (
                <li key={t._id}>
                  <button type="button" onClick={() => onNavigate(`/teachers/${t._id}`)}
                    className="w-full py-1.5 px-1 flex items-center justify-between gap-3 text-left rounded-lg cursor-pointer hover:bg-white/55">
                    <span className="min-w-0">
                      <span className="block text-[15px] leading-5 font-semibold text-[#1B2A4E] truncate">{t.fullName}</span>
                      <span className="block text-[13px] leading-[17px] text-[#2F5A43] truncate">{t.subjects.join(', ') || t.department || 'Teacher'}</span>
                    </span>
                    <span className="text-[14px] font-semibold text-[#1B2A4E] tabular-nums shrink-0">{formatPhone(t.phone)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
      </div>
      <button type="button" disabled={teachers.length === 0} onClick={() => setPrinting(true)} className={cn(greenButton, calm && CALM_PRINT)}>
        <Printer className="w-4 h-4" /> {teachers.length ? `Print all ${teachers.length} teachers` : 'Print teacher list'}
      </button>
      {printing && (
        <PrintTable school={school} title="Teachers" subtitle={`${teachers.length} teachers`} columns={['No.', 'Teacher', 'Subjects', 'Phone']}
          rows={teachers.map((t, i) => [i + 1, t.fullName, t.subjects.join(', '), formatPhone(t.phone)])} onDone={() => setPrinting(false)} />
      )}
    </>
  );
}
