import { useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRightLeft, FileText, Layers } from 'lucide-react';
import type { AdminOverviewData } from '@schoolos/types';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { cn } from '@/lib/utils';
import { BarsIcon, CardTitle, PhoneError, ViewAll, phoneDate, phoneGreeting } from './ui';

type Tone = 'good' | 'bad' | 'warn' | 'neutral';
const TONE: Record<Tone, string> = { good: 'text-[#12803f]', bad: 'text-[#d3201f]', warn: 'text-[#d9660a]', neutral: 'text-[#4a5a7d]' };
const MONEY_IN = '#0846a8';
const MONEY_OUT = '#f7921e';
const TILES = 8;
const DUES = 4;

export interface AdminPhoneHomeProps {
  data?: AdminOverviewData;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  links: { label: string; path: string; d: string }[];
  onGo: (path: string) => void;
  inr: (n: number) => string;
  inrShort: (n: number) => string;
  delta?: { text: string; tone: Tone };
}

/** The admin's phone home, as in the design picture. AdminDashboardPage adds the rest below it. */
export function AdminPhoneHome({ data, loading, error, onRetry, links, onGo, inr, inrShort, delta }: AdminPhoneHomeProps) {
  const { user } = useAuth();
  const [allLinks, setAllLinks] = useState(false);
  const [allDues, setAllDues] = useState(false);
  const m = data?.money;
  const dues = m?.topDefaulterClasses ?? [];
  const icon = 'w-[21px] h-[21px]';

  return (
    <div className="ph px-3 space-y-[9px]">
      <div className="px-[11px] pt-[7px] pb-[2px]">
        <h1 className="text-[18.5px] leading-[22px] font-bold truncate">{phoneGreeting()}{user?.firstName ? `, ${user.firstName}` : ''}</h1>
        <p className="text-[11.5px] leading-[14px]">{phoneDate()}</p>
      </div>
      {error && <PhoneError message={`Couldn't load the overview. ${error}`} onRetry={onRetry} />}

      <div className="grid grid-cols-2 gap-x-[10px] gap-y-[8px]">
        <Kpi icon={<Layers className={icon} strokeWidth={1.8} />} label="Collected this month" value={m && inrShort(m.collectedThisMonth)} sub={delta?.text} tone={delta?.tone} />
        <Kpi icon={<FileText className={icon} strokeWidth={1.8} />} label="Still to collect" value={m && inrShort(m.totalOutstanding)}
          sub={m && (m.overdueCount > 0 ? `${m.overdueCount} overdue` : 'Nothing overdue')} tone={m && m.overdueCount > 0 ? 'warn' : 'good'} />
        <Kpi icon={<ArrowRightLeft className={icon} strokeWidth={1.8} />} label="Left after salaries & expenses" value={m && inrShort(m.netThisMonth)}
          sub={m && (m.netThisMonth >= 0 ? 'This month so far' : 'Spending is ahead')} tone={m && m.netThisMonth < 0 ? 'bad' : 'good'} />
        <Kpi icon={<BarsIcon className={icon} strokeWidth={1.8} />} label="Fees collected overall" value={m && `${m.collectionRate}%`}
          sub={m && `${inrShort(m.totalCollected)} of ${inrShort(m.totalCharged)}`} tone={!m || m.collectionRate >= 80 ? 'good' : m.collectionRate >= 60 ? 'warn' : 'bad'} />
      </div>

      <section className="ph-card !bg-none !bg-[#eff5fe] pt-[9px] pb-[8px]">
        <div className="px-[15px]">
          <h2 className="text-[13px] leading-[17px] font-bold">Money in vs money out — last 6 months</h2>
          <p className="text-[11px] leading-[14px] text-[#33436a]">Money out = salaries paid + approved expenses</p>
        </div>
        {!m ? <div className="h-[116px] flex items-center justify-center text-[12px]">{loading ? 'Loading…' : ''}</div>
          : !m.trend.some((t) => t.collected > 0 || t.spent > 0) ? (
            <div className="h-[116px] px-6 flex items-center justify-center text-center text-[12.5px]">No payments or salaries recorded in the last 6 months yet.</div>
          ) : (
            <div className="h-[101px] mt-[7px] pr-[10px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={m.trend} margin={{ top: 5, right: 0, left: 0, bottom: 0 }} barGap={1.5} barCategoryGap="8%">
                  <CartesianGrid strokeDasharray="1.5 2.5" stroke="#c6cfde" vertical={false} />
                  <XAxis dataKey="label" height={18} tickSize={3} tickMargin={2} axisLine={{ stroke: '#7d879b' }} tickLine={{ stroke: '#7d879b' }} interval={0}
                    tick={{ fontSize: 10.5, fill: '#33436a' }} tickFormatter={(v: string) => v.split(' ')[0]} />
                  <YAxis width={54} tickSize={3} tickMargin={3} axisLine={{ stroke: '#7d879b' }} tickLine={{ stroke: '#7d879b' }} interval={0}
                    tick={{ fontSize: 10, fill: '#33436a' }} tickFormatter={inrShort} />
                  <Tooltip formatter={(v) => inr(Number(v))} contentStyle={{ borderRadius: 10, border: 'none', fontSize: 12, padding: '6px 10px' }} />
                  <Bar dataKey="collected" name="Fees collected" fill={MONEY_IN} radius={[3, 3, 0, 0]} maxBarSize={21} isAnimationActive={false} />
                  <Bar dataKey="spent" name="Salaries + expenses" fill={MONEY_OUT} radius={[3, 3, 0, 0]} maxBarSize={21} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        <div className="mt-[4px] flex justify-center gap-[19px] text-[11px] leading-[13px]">
          <span className="flex items-center gap-[4px]"><i className="w-[9px] h-[9px]" style={{ background: MONEY_IN }} />Fees collected</span>
          <span className="flex items-center gap-[4px] text-[#c96a06]"><i className="w-[9px] h-[9px]" style={{ background: MONEY_OUT }} />Salaries + expenses</span>
        </div>
      </section>

      <section className="ph-card px-[5px] pt-[5px] pb-[6px]">
        <div className="pl-[5px] pr-[7px] flex items-center justify-between">
          <CardTitle>Quick Actions</CardTitle>
          <ViewAll blue label={allLinks ? 'View Less' : 'View All'} expanded={allLinks} onClick={() => setAllLinks(!allLinks)} />
        </div>
        <div className="mt-[4px] grid grid-cols-4 gap-[5px]">
          {(allLinks ? links : links.slice(0, TILES)).map((q) => (
            <button key={q.label} type="button" onClick={() => onGo(q.path)} className="ph-tile h-[45px] flex flex-col items-center justify-center gap-[2px] text-[11px] leading-[13px] font-medium active:bg-white">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={q.d} /></svg>
              <span className="max-w-full truncate px-0.5">{q.label}</span>
            </button>
          ))}
        </div>
      </section>

      {m && (
        <section className="ph-card px-[7px] pt-[6px] pb-[8px]">
          <div className="pl-[6px] pr-[5px] flex items-center justify-between">
            <CardTitle className="text-[13px]">Classes with most dues</CardTitle>
            {dues.length > DUES
              ? <ViewAll blue label={allDues ? 'View Less' : 'View All'} expanded={allDues} onClick={() => setAllDues(!allDues)} />
              : <ViewAll blue onClick={() => onGo('/fees')} />}
          </div>
          <div className="ph-tile mt-[3px] px-[11px]">
            {dues.length === 0 ? <p className="py-5 text-center text-[13px] font-medium text-[#12803f]">No dues pending</p>
              : (allDues ? dues : dues.slice(0, DUES)).map((c) => (
                <div key={`${c.class}-${c.section}`} className="h-[31px] flex items-center justify-between border-b border-[#d6dfec] last:border-b-0">
                  <div>
                    <p className="text-[12px] leading-[14px] font-semibold">Class {c.class}{c.section ? `–${c.section}` : ''}</p>
                    <p className="text-[10.5px] leading-[12px] text-[#4a5a7d]">{c.students} student{c.students === 1 ? '' : 's'}</p>
                  </div>
                  <b className="text-[13px] text-[#d3201f] tabular-nums">{inr(c.balance)}</b>
                </div>
              ))}
          </div>
        </section>
      )}
    </div>
  );
}

const Kpi = ({ icon, label, value, sub, tone = 'neutral' }: { icon: ReactNode; label: string; value?: string; sub?: string; tone?: Tone }) => (
  <div className="ph-tile !rounded-[13px] min-h-[62px] px-[14px] py-[6px] flex gap-[14px]">
    <span className="pt-[4px] shrink-0">{icon}</span>
    <div className="min-w-0">
      <p className="text-[11px] leading-[13px]">{label}</p>
      <p className="text-[17.5px] leading-[21px] font-bold">{value ?? '…'}</p>
      <p className={cn('text-[11px] leading-[14px] font-semibold', TONE[tone])}>{sub ?? ' '}</p>
    </div>
  </div>
);
