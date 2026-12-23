import { useNavigate } from 'react-router-dom';
import { CalendarCheck2, CheckCircle2 } from 'lucide-react';
import type { AttendanceDuty, AttendanceDutyReason } from '@schoolos/types';
import { cn } from '@/lib/utils';

const REASON: Record<AttendanceDutyReason, string> = {
  class_teacher: 'Your class',
  first_period_substitute: 'Covering first period today',
  appointed: 'Appointed by the principal',
};

/**
 * Classes this teacher must mark today besides (or as well as) their own: a
 * class whose first period they are covering, or one the principal appointed
 * them to. Shown only when there is such a duty, so a regular class teacher's
 * dashboard is unchanged.
 */
export function AttendanceDutiesCard({ duties, className = '' }: { duties: AttendanceDuty[]; className?: string }) {
  const navigate = useNavigate();
  if (!duties.some((d) => d.reason !== 'class_teacher')) return null;
  const pending = duties.filter((d) => !d.attendanceMarked).length;

  return (
    <div className={className}>
      <div className="flex items-center gap-2">
        <CalendarCheck2 className="w-5 h-5 text-[#D9822B]" />
        <div className="text-[16px] font-bold text-[#1B2A4E]">Attendance to mark today</div>
        {pending > 0 && <span className="ml-auto text-[12px] font-semibold text-red-600">{pending} pending</span>}
      </div>
      <ul className="mt-3 space-y-2">
        {duties.map((d) => (
          <li key={`${d.class}-${d.section}`} className="flex items-center gap-3 rounded-xl border border-[#E8E2D6] bg-white px-3 py-2">
            <div className="flex-1 min-w-0">
              <div className="text-[14px] font-bold text-[#1B2A4E]">Class {d.class}–{d.section}</div>
              <div className="text-[11px] text-[#55607A]">
                {REASON[d.reason]}
                {d.totalStudents > 0 && ` · ${d.attendanceCount}/${d.totalStudents} marked`}
              </div>
            </div>
            {d.attendanceMarked ? (
              <button type="button" onClick={() => navigate(`/teacher/attendance/${encodeURIComponent(d.class)}/${encodeURIComponent(d.section)}`)}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700 hover:underline">
                <CheckCircle2 className="w-4 h-4" /> Marked
              </button>
            ) : (
              <button type="button" onClick={() => navigate(`/teacher/attendance/${encodeURIComponent(d.class)}/${encodeURIComponent(d.section)}`)}
                className={cn('h-9 px-3 rounded-lg text-[12px] font-bold text-white bg-emerald-600 hover:bg-emerald-700')}>
                Mark attendance
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
