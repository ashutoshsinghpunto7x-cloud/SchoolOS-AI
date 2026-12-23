import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useTeacherWorkspace } from '../hooks/useTeacherWorkspace';

/**
 * `/teacher/attendance` and `/teacher/behavior` without a class: links from the
 * help page, the assistant and the companion land here. Opens the teacher's
 * own class register when there is one obvious class (the class they are
 * class teacher of, or the only class they can mark today), otherwise the
 * class list to pick from. These links used to show Not Found.
 */
export function TeacherClassShortcutPage({ kind }: { kind: 'attendance' | 'behavior' }) {
  const { data, isLoading, isError } = useTeacherWorkspace();
  if (isLoading) {
    return <div className="min-h-[40vh] flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-gray-400" /></div>;
  }
  if (isError || !data) return <Navigate to="/teacher/classes" replace />;

  const own = data.classTeacherOf ?? [];
  const markable = (data.todayClasses ?? []).filter((c) => c.canMarkAttendance);
  const uniqueMarkable = [...new Map([...markable, ...(data.attendanceDuties ?? [])].map((c) => [`${c.class}|${c.section}`, c])).values()];
  // Attendance: a single class still to mark today wins (e.g. a first-period cover).
  const openDuties = kind === 'attendance' ? (data.attendanceDuties ?? []).filter((d) => !d.attendanceMarked) : [];
  const target = openDuties.length === 1 ? openDuties[0]
    : own.length === 1 ? own[0] : uniqueMarkable.length === 1 ? uniqueMarkable[0] : null;

  return <Navigate to={target ? `/teacher/${kind}/${target.class}/${target.section}` : '/teacher/classes'} replace />;
}
