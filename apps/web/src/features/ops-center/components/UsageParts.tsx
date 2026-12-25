import type { ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Loader2 } from 'lucide-react';
import { opsColors } from '../theme';
import { USAGE_PERIODS, type UsageFilter, type UsagePeriod } from '../api/usageApi';

export const usageInput =
  'rounded-md border border-[#232D38] bg-[#121922] px-3 py-1.5 text-sm text-[#F4F6F8] placeholder:text-[#98A2B3] focus:outline-none focus:ring-1 focus:ring-[#3B82F6]';

/** Small amounts keep a third decimal: one question costs a fraction of a cent. */
export const usd = (n: number): string => `$${n.toFixed(n > 0 && n < 0.1 ? 3 : 2)}`;
export const inr = (n: number): string => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 1 ? 3 : 2 })}`;
export const count = (n: number): string => n.toLocaleString('en-IN');
export const percent = (part: number, whole: number): string => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '0%');
export const dayLabel = (day: string): string => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** "FEE_PAYMENT_RECEIPT" and "marks_photo" as words. */
export const words = (key: string): string => {
  const s = key.replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function UsageFilters({ value, onChange, schools }: { value: UsageFilter; onChange: (f: UsageFilter) => void; schools: { schoolId: string; schoolName: string }[] }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="w-full text-xs text-[#98A2B3] sm:w-auto">
        Period
        <select className={`${usageInput} mt-1 block w-full`} value={value.period} onChange={(e) => onChange({ ...value, period: e.target.value as UsagePeriod })}>
          {USAGE_PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </label>
      <label className="w-full text-xs text-[#98A2B3] sm:w-auto">
        School
        <select className={`${usageInput} mt-1 block w-full sm:max-w-xs`} value={value.schoolId ?? ''} onChange={(e) => onChange({ ...value, schoolId: e.target.value || undefined })}>
          <option value="">All schools</option>
          {schools.map((s) => <option key={s.schoolId} value={s.schoolId}>{s.schoolName}</option>)}
        </select>
      </label>
    </div>
  );
}

export function UsageSection({ title, note, action, children }: { title: string; note?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium text-[#F4F6F8]">{title}</h2>
          {note && <p className="mt-0.5 text-xs text-[#98A2B3]">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** One figure per day. A single colour: the title says what it is. */
export function DailyBars<T extends { day: string }>({ rows, field, format, label, detail }: {
  rows: T[]; field: keyof T & string; format: (n: number) => string; label: string; detail?: (row: T) => string;
}) {
  if (rows.length < 2) return null;
  return (
    <div className="rounded-2xl border border-[#232D38] bg-[#121922] p-4">
      <div className="mb-3 text-xs text-[#98A2B3]">{label}</div>
      <div className="h-52" role="img" aria-label={`${label}, ${dayLabel(rows[0].day)} to ${dayLabel(rows[rows.length - 1].day)}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
            <CartesianGrid stroke={opsColors.border} vertical={false} />
            <XAxis dataKey="day" tickFormatter={dayLabel} stroke={opsColors.textSecondary} fontSize={11} tickLine={false} axisLine={{ stroke: opsColors.border }} minTickGap={28} />
            <YAxis tickFormatter={(v: number) => format(v)} stroke={opsColors.textSecondary} fontSize={11} tickLine={false} axisLine={false} width={62} />
            <Tooltip
              cursor={{ fill: 'rgba(255,255,255,0.05)' }}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as T | undefined;
                return active && row ? (
                  <div className="rounded-lg border border-[#232D38] bg-[#0B0F14] px-3 py-2 text-xs text-[#98A2B3]">
                    <div>{dayLabel(row.day)}</div>
                    <div className="mt-0.5 text-sm font-semibold text-[#F4F6F8]">{format(Number(row[field]))}</div>
                    {detail && <div className="mt-0.5">{detail(row)}</div>}
                  </div>
                ) : null;
              }}
            />
            <Bar dataKey={field as string} fill={opsColors.info} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function UsageState({ loading, failed, onRetry }: { loading: boolean; failed: boolean; onRetry: () => void }) {
  if (loading) {
    return <div role="status" aria-label="Loading" className="flex justify-center py-24"><Loader2 className="h-7 w-7 animate-spin text-[#3B82F6]" /></div>;
  }
  return failed ? (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-4 text-sm text-[#F4F6F8]">
      These figures could not be loaded.
      <button onClick={onRetry} className="rounded-md border border-[#232D38] bg-[#121922] px-3 py-1.5 text-sm hover:bg-white/5">Try again</button>
    </div>
  ) : null;
}

export const TestTag = () => <span className="ml-2 rounded border border-[#232D38] px-1.5 py-0.5 text-[10px] text-[#98A2B3]">test</span>;
