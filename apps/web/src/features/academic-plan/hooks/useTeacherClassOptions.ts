import { useMemo } from 'react';
import { useTeacherWorkspace } from '@/features/teacher-workspace/hooks/useTeacherWorkspace';

/** Class + section + subject triples straight from the Timetable-derived
 *  weekly schedule — same source Teacher Planner v2's hub used, but keeping
 *  section (v2's dedup dropped it since it never needed real period counts;
 *  the Academic Planning Engine does, to size teaching capacity correctly). */
export function useTeacherClassSectionSubjectOptions() {
  const { data, isLoading, isError } = useTeacherWorkspace();

  const options = useMemo(() => {
    if (!data) return [];
    const seen = new Map<string, { cls: string; section: string; subjectName: string }>();
    for (const day of data.weekSchedule) {
      for (const e of day.entries) {
        if (!e.subjectName) continue;
        seen.set(`${e.class}||${e.section}||${e.subjectName}`, { cls: e.class, section: e.section, subjectName: e.subjectName });
      }
    }
    return Array.from(seen.values()).sort((a, b) => `${a.cls}${a.section}${a.subjectName}`.localeCompare(`${b.cls}${b.section}${b.subjectName}`));
  }, [data]);

  return { options, isLoading, isError };
}
