import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock4, Loader2, Plus, Trash2 } from 'lucide-react';
import type { StaffShift } from '@schoolos/types';
import { useSchoolSettings, useUpdateStaffShifts } from '../hooks/useSchoolSettings';

const cell = 'h-9 px-2 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#1B2A4E]/20 focus:border-[#1B2A4E]';

function slug(name: string, taken: Set<string>): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'shift';
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}-${i}`;
  return key;
}

/**
 * Working hours per staff type — teachers, after-school sports, guards,
 * helpers, office. Each person follows the shift for their role by default;
 * the principal can move someone to another shift from the dashboard's
 * "Who's in school" card (tap their name).
 */
export function StaffShiftsPanel() {
  const { data: settings, isLoading } = useSchoolSettings();
  const { mutateAsync, isPending, error, isSuccess, reset } = useUpdateStaffShifts();
  const [rows, setRows] = useState<StaffShift[]>([]);

  useEffect(() => {
    if (settings?.staffShifts) setRows(settings.staffShifts.map((s) => ({ ...s })));
  }, [settings]);

  const update = (i: number, patch: Partial<StaffShift>) => {
    reset();
    setRows((cur) => cur.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    reset();
    setRows((cur) => [...cur, {
      key: slug('New shift', new Set(cur.map((r) => r.key))), name: 'New shift',
      startTime: '09:00', lateAfter: '09:15', halfDayAfter: '10:30', endTime: '17:00',
    }]);
  };

  const errMsg = error instanceof Error ? error.message : null;

  if (isLoading) return <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 h-48 animate-pulse mt-5" />;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 mt-5">
      <div className="flex items-center gap-2 mb-1">
        <Clock4 className="w-4 h-4 text-gray-400" />
        <h2 className="text-sm font-bold text-gray-900">Staff Timings</h2>
      </div>
      <p className="text-xs text-gray-400 mb-4">
        Different staff work different hours. Arrival after “Late after” is marked late, after “Half day after” is a half day.
        The dashboard shows someone yellow until their own start time, then red if they haven't arrived. Guards are picked up
        by designation (Guard / Security); move anyone else — like an after-school sports teacher — by tapping their name on
        the dashboard.
      </p>

      <form onSubmit={(e) => { e.preventDefault(); void mutateAsync(rows); }} className="space-y-3">
        <div className="overflow-x-auto -mx-1">
          <table className="w-full min-w-[620px] text-left">
            <thead>
              <tr className="text-[11px] font-semibold text-gray-500">
                <th className="px-1 pb-1">Shift</th>
                <th className="px-1 pb-1">Starts</th>
                <th className="px-1 pb-1">Late after</th>
                <th className="px-1 pb-1">Half day after</th>
                <th className="px-1 pb-1">Ends</th>
                <th className="px-1 pb-1 w-8" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key}>
                  <td className="px-1 py-1"><input value={r.name} onChange={(e) => update(i, { name: e.target.value })} className={`${cell} w-full`} aria-label="Shift name" /></td>
                  <td className="px-1 py-1"><input type="time" value={r.startTime} onChange={(e) => update(i, { startTime: e.target.value })} className={cell} aria-label={`${r.name} start`} /></td>
                  <td className="px-1 py-1"><input type="time" value={r.lateAfter} onChange={(e) => update(i, { lateAfter: e.target.value })} className={cell} aria-label={`${r.name} late after`} /></td>
                  <td className="px-1 py-1"><input type="time" value={r.halfDayAfter} onChange={(e) => update(i, { halfDayAfter: e.target.value })} className={cell} aria-label={`${r.name} half day after`} /></td>
                  <td className="px-1 py-1"><input type="time" value={r.endTime} onChange={(e) => update(i, { endTime: e.target.value })} className={cell} aria-label={`${r.name} end`} /></td>
                  <td className="px-1 py-1">
                    <button
                      type="button"
                      disabled={rows.length <= 1}
                      onClick={() => { reset(); setRows((cur) => cur.filter((_, j) => j !== i)); }}
                      aria-label={`Remove ${r.name}`}
                      className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <button type="button" onClick={addRow} className="h-9 px-3 rounded-xl border border-dashed border-gray-300 text-xs font-semibold text-gray-600 flex items-center gap-1.5 hover:bg-gray-50">
          <Plus className="w-3.5 h-3.5" /> Add shift
        </button>

        {errMsg && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {errMsg}
          </div>
        )}
        {isSuccess && !errMsg && (
          <div className="flex items-center gap-2 text-sm text-emerald-700 bg-emerald-50 rounded-xl px-3 py-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> Staff timings saved.
          </div>
        )}

        <button
          type="submit"
          disabled={isPending}
          className="h-10 px-4 bg-[#1B2A4E] hover:bg-[#2C4177] disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center gap-2"
        >
          {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Save Timings
        </button>
      </form>
    </div>
  );
}
