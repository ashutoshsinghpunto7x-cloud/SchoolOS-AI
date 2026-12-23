import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Loader2 } from 'lucide-react';
import { apiClient, extractErrorMessage } from '@/services/api';
import type { ApiResponse } from '@schoolos/types';

type Mark = 'P' | 'L' | 'H' | 'A' | 'LV' | 'OFF' | '';

interface StaffRegister {
  month: string;
  today: string;
  trackingSince: string | null;
  days: Array<{ date: string; schoolDay: boolean }>;
  staff: Array<{
    employeeId: string; fullName: string; role: string; designation: string; group: 'teachers' | 'staff' | 'helpers';
    marks: Record<string, Mark>;
    totals: { present: number; late: number; halfDay: number; absent: number; leave: number; workingDays: number; attendancePct: number | null };
    avgCheckIn: string | null; workedHours: number;
  }>;
  summary: { employees: number; schoolDaysSoFar: number; neverCheckedIn: number; absentDays: number; lateDays: number };
}

const MARK_STYLE: Record<Mark, string> = {
  P: 'bg-emerald-100 text-emerald-800',
  L: 'bg-amber-100 text-amber-800',
  H: 'bg-sky-100 text-sky-800',
  A: 'bg-red-100 text-red-700',
  LV: 'bg-gray-200 text-gray-600',
  OFF: 'text-gray-300',
  '': '',
};

const GROUP_LABEL = { teachers: 'Teachers', staff: 'Office staff', helpers: 'Helpers' } as const;

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function downloadCsv(r: StaffRegister) {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Employee ID', 'Name', 'Role', ...r.days.map((d) => d.date.slice(8)), 'Present', 'Late', 'Half day', 'Absent', 'Leave', 'Attendance %', 'Avg check-in', 'Hours'];
  const rows = r.staff.map((s) => [
    s.employeeId, s.fullName, s.designation || s.role,
    ...r.days.map((d) => s.marks[d.date] ?? ''),
    s.totals.present, s.totals.late, s.totals.halfDay, s.totals.absent, s.totals.leave,
    s.totals.attendancePct ?? '', s.avgCheckIn ?? '', s.workedHours,
  ].map(esc).join(','));
  const blob = new Blob([[head.map(esc).join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `staff-attendance-${r.month}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Month register of teacher and staff attendance (principal / admin). */
export function StaffAttendanceRegisterPage() {
  const navigate = useNavigate();
  const thisMonth = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [group, setGroup] = useState<'all' | 'teachers' | 'staff' | 'helpers'>('all');

  const q = useQuery({
    queryKey: ['staff-attendance', 'register', month],
    queryFn: async () => {
      try {
        const res = await apiClient.get<ApiResponse<StaffRegister>>('/attendance-qr/register', { params: { month } });
        return res.data.data!;
      } catch (err) {
        throw new Error(extractErrorMessage(err));
      }
    },
  });

  const staff = useMemo(() => (q.data?.staff ?? []).filter((s) => group === 'all' || s.group === group), [q.data, group]);
  const r = q.data;

  return (
    <div className="flex-1 w-full bg-[#FBF8F3]">
      <div className="w-full max-w-[1400px] mx-auto px-4 pt-5 pb-24 md:py-8 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="w-9 h-9 rounded-full bg-white border border-[#E8E2D6] flex items-center justify-center text-[#1B2A4E] hover:bg-[#EFEAE0] cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-xl md:text-2xl font-bold text-[#1B2A4E]">Staff Attendance Register</h1>
              <p className="text-xs md:text-sm text-[#55607A]">Every teacher and staff member, day by day. Sundays and holidays are off; approved leave is never counted as absent.</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} className="w-8 h-8 rounded-full bg-white border border-[#E8E2D6] flex items-center justify-center cursor-pointer hover:bg-[#EFEAE0]"><ChevronLeft className="w-4 h-4" /></button>
            <span className="text-sm font-bold text-[#1B2A4E] w-24 text-center">
              {new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' })}
            </span>
            <button type="button" aria-label="Next month" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))} className="w-8 h-8 rounded-full bg-white border border-[#E8E2D6] flex items-center justify-center cursor-pointer hover:bg-[#EFEAE0] disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
            <button type="button" disabled={!r} onClick={() => r && downloadCsv(r)} className="ml-2 h-8 px-3 rounded-full bg-white border border-[#E8E2D6] text-[#254A9A] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#EEF1F8] disabled:opacity-40">
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>
        </div>

        {r && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              ['Staff', r.summary.employees],
              ['School days so far', r.summary.schoolDaysSoFar],
              ['Never checked in', r.summary.neverCheckedIn],
              ['Absent days (all staff)', r.summary.absentDays],
              ['Late days (all staff)', r.summary.lateDays],
            ].map(([label, n]) => (
              <div key={label} className="bg-white rounded-[14px] border border-[#E8E2D6] px-4 py-3">
                <div className="text-[11px] text-[#55607A]">{label}</div>
                <div className="text-xl font-bold text-[#1B2A4E]">{n}</div>
              </div>
            ))}
          </div>
        )}

        {r && (
          <p className="text-[11px] text-[#55607A]">
            {r.trackingSince
              ? `Staff check-in has been recorded since ${new Date(`${r.trackingSince}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}. Blank days before that, or before someone joined, are not counted.`
              : 'No staff check-in has been recorded yet, so nothing is counted as absent.'}
          </p>
        )}

        <div className="flex flex-wrap gap-1.5 items-center">
          {(['all', 'teachers', 'staff', 'helpers'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroup(g)}
              className={`h-7 px-3 rounded-full text-[11px] font-semibold border cursor-pointer ${group === g ? 'bg-[#1B2A4E] text-white border-[#1B2A4E]' : 'bg-white text-[#55607A] border-[#E8E2D6] hover:bg-[#EFEAE0]'}`}
            >
              {g === 'all' ? 'Everyone' : GROUP_LABEL[g]}
            </button>
          ))}
          <span className="ml-auto text-[11px] text-[#55607A] flex gap-2 flex-wrap">
            {(['P', 'L', 'H', 'A', 'LV'] as const).map((m) => (
              <span key={m} className="inline-flex items-center gap-1">
                <span className={`px-1 rounded font-bold ${MARK_STYLE[m]}`}>{m}</span>
                {{ P: 'Present', L: 'Late', H: 'Half day', A: 'Absent', LV: 'Leave' }[m]}
              </span>
            ))}
          </span>
        </div>

        <div className="bg-white rounded-[18px] border border-[#E8E2D6] shadow-xs overflow-hidden">
          {q.isLoading ? (
            <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-[#254A9A]" /></div>
          ) : q.isError ? (
            <p className="p-5 text-sm text-red-600">{q.error.message}</p>
          ) : !r || staff.length === 0 ? (
            <p className="p-5 text-sm text-[#55607A]">No staff records for this view.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-[11px]">
                <thead className="bg-[#FBF8F3] text-[#55607A]">
                  <tr>
                    <th className="sticky left-0 bg-[#FBF8F3] text-left px-3 py-2 font-semibold min-w-[180px]">Name</th>
                    {r.days.map((d) => (
                      <th key={d.date} className={`px-0.5 py-2 font-semibold w-6 text-center ${d.schoolDay ? '' : 'text-gray-300'} ${d.date === r.today ? 'text-[#254A9A]' : ''}`}>
                        {Number(d.date.slice(8))}
                      </th>
                    ))}
                    <th className="px-2 py-2 font-semibold text-right">P</th>
                    <th className="px-2 py-2 font-semibold text-right">L</th>
                    <th className="px-2 py-2 font-semibold text-right">A</th>
                    <th className="px-2 py-2 font-semibold text-right">LV</th>
                    <th className="px-2 py-2 font-semibold text-right">%</th>
                    <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">Avg in</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E2D6]/60">
                  {staff.map((s) => (
                    <tr key={s.employeeId} className="hover:bg-[#FBF8F3]/60">
                      <td className="sticky left-0 bg-white px-3 py-1.5">
                        <div className="font-semibold text-[#1B2A4E] truncate max-w-[200px]">{s.fullName}</div>
                        <div className="text-[10px] text-[#7B859D] truncate max-w-[200px]">{s.designation || s.role} · {s.employeeId}</div>
                      </td>
                      {r.days.map((d) => {
                        const m = s.marks[d.date] ?? '';
                        return (
                          <td key={d.date} className="px-0.5 py-1.5 text-center">
                            {m && <span className={`inline-block min-w-[18px] rounded font-bold leading-[18px] ${MARK_STYLE[m]}`}>{m === 'OFF' ? '·' : m}</span>}
                          </td>
                        );
                      })}
                      <td className="px-2 text-right font-semibold text-emerald-700">{s.totals.present + s.totals.halfDay}</td>
                      <td className="px-2 text-right text-amber-700">{s.totals.late}</td>
                      <td className="px-2 text-right font-semibold text-red-600">{s.totals.absent}</td>
                      <td className="px-2 text-right text-gray-500">{s.totals.leave}</td>
                      <td className="px-2 text-right font-semibold text-[#1B2A4E]">{s.totals.attendancePct ?? '—'}</td>
                      <td className="px-3 text-right text-[#55607A]">{s.avgCheckIn ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
