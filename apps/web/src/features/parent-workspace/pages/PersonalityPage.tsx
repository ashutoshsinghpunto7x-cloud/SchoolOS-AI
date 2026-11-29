import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Sparkles } from 'lucide-react';
import {
  PERSONALITY_DOMAINS,
  personalityCycleLabel,
  personalityQuestionsForCycle,
  type ParentPersonalityCycle,
} from '@schoolos/types';
import { EmptyState } from '@/components/ui/EmptyState';
import { ParentScreenHeader } from '../components/ParentScreenHeader';
import { useParentWorkspace } from '../hooks/useParentWorkspace';
import {
  domainAverages,
  firstName,
  fmt,
  overallOf,
  personalityApi,
  scoreBand,
} from '@/features/personality-evaluation/personality.shared';

function Trend({ cycles }: { cycles: ParentPersonalityCycle[] }) {
  // oldest → newest, max 6 points
  const pts = [...cycles].reverse().slice(-6).map((c) => ({ key: c.cycleKey, v: overallOf(c.scores) ?? 0 }));
  if (pts.length < 2) return null;
  const x = (i: number) => 30 + (i * 240) / (pts.length - 1);
  const y = (v: number) => 90 - ((v - 1) / 9) * 70;
  return (
    <svg viewBox="0 0 300 120" className="w-full max-w-md" role="img" aria-label="Overall score trend">
      <line x1="20" x2="290" y1="90" y2="90" stroke="#e5e7eb" />
      <polyline points={pts.map((p, i) => `${x(i)},${y(p.v)}`).join(' ')} fill="none" stroke="#1B2A4E" strokeWidth="3" strokeLinejoin="round" />
      {pts.map((p, i) => (
        <g key={p.key}>
          <circle cx={x(i)} cy={y(p.v)} r="6" fill="#f2a444" stroke="#1B2A4E" strokeWidth="2" />
          <text x={x(i)} y={y(p.v) - 12} textAnchor="middle" fontSize="12" fontWeight="700" fill="#1B2A4E">{fmt(p.v)}</text>
          <text x={x(i)} y="110" textAnchor="middle" fontSize="10" fill="#6b7280">{personalityCycleLabel(p.key)}</text>
        </g>
      ))}
    </svg>
  );
}

export function PersonalityPage() {
  const { data: workspace, activeChild, setActiveChildId } = useParentWorkspace();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['parent-personality', activeChild?._id],
    queryFn: () => personalityApi.getForParent(activeChild!._id),
    enabled: Boolean(activeChild?._id),
  });

  const latest = data?.cycles[0];
  const previous = data?.cycles[1];
  const name = activeChild ? firstName(activeChild.name) : 'Your child';

  const latestView = useMemo(() => {
    if (!latest) return null;
    const qs = personalityQuestionsForCycle(latest.cycleKey);
    const byId = new Map(latest.scores.map((s) => [s.questionId, s.score]));
    const prevById = new Map((previous?.scores ?? []).map((s) => [s.questionId, s.score]));
    return {
      overall: overallOf(latest.scores),
      prevOverall: previous ? overallOf(previous.scores) : null,
      domains: domainAverages(latest.cycleKey, latest.scores),
      prevDomains: previous ? domainAverages(previous.cycleKey, previous.scores) : null,
      rows: qs.filter((q) => byId.has(q.id)).map((q) => ({
        q, v: byId.get(q.id)!, prev: prevById.get(q.id),
      })),
    };
  }, [latest, previous]);

  return (
    <div className="min-h-screen bg-[#FBF8F3]">
      <ParentScreenHeader
        title="Personality & growth"
        subtitle="Bi-monthly teacher evaluation"
        children={workspace?.children}
        activeChild={activeChild}
        onSelectChild={setActiveChildId}
      />
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {isLoading && <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}
        {isError && <p className="text-center text-sm text-red-600 py-10">Couldn&apos;t load the evaluation. Please try again.</p>}
        {data && !latest && (
          <EmptyState icon={Sparkles} title="No evaluation yet"
            description={`${name}'s class teacher rates personality every two months. It will appear here once submitted.`} />
        )}

        {latest && latestView && (
          <>
            <section className="rounded-2xl bg-white border border-gray-100 shadow-sm p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{personalityCycleLabel(latest.cycleKey, true)}</p>
              <div className="flex items-end gap-3 mt-1">
                <span className="text-5xl font-bold" style={{ color: scoreBand(Math.round(latestView.overall ?? 1)).color }}>{fmt(latestView.overall)}</span>
                <span className="text-sm text-gray-500 pb-1.5">/ 10 overall · {scoreBand(Math.round(latestView.overall ?? 1)).label}</span>
              </div>
              {latestView.prevOverall != null && latestView.overall != null && (() => {
                const d = Math.round((latestView.overall - latestView.prevOverall) * 10) / 10;
                return (
                  <p className={`text-sm font-semibold mt-1 ${d > 0 ? 'text-emerald-700' : d < 0 ? 'text-red-600' : 'text-gray-500'}`}>
                    {d > 0 ? `▲ +${d}` : d < 0 ? `▼ ${d}` : '● No change'} since {personalityCycleLabel(previous!.cycleKey)}
                  </p>
                );
              })()}
            </section>

            <section className="rounded-2xl bg-white border border-gray-100 shadow-sm p-5 space-y-3">
              <h2 className="text-lg font-bold text-gray-900">Balance across areas</h2>
              {PERSONALITY_DOMAINS.map((d) => {
                const v = latestView.domains[d];
                const pv = latestView.prevDomains?.[d] ?? null;
                return (
                  <div key={d} className="flex items-center gap-3">
                    <span className="w-24 text-sm font-medium text-gray-700">{d}</span>
                    <div className="flex-1 h-3 rounded-full bg-gray-100 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${v != null ? ((v - 1) / 9) * 100 : 0}%`, background: v != null ? scoreBand(Math.round(v)).color : 'transparent' }} />
                    </div>
                    <span className="w-9 text-right text-sm font-bold text-gray-900">{fmt(v)}</span>
                    <span className="w-10 text-xs text-gray-400">{pv != null && v != null ? (v - pv > 0.05 ? '▲' : v - pv < -0.05 ? '▼' : '●') : ''}</span>
                  </div>
                );
              })}
            </section>

            {data!.cycles.length > 1 && (
              <section className="rounded-2xl bg-white border border-gray-100 shadow-sm p-5">
                <h2 className="text-lg font-bold text-gray-900 mb-2">Overall trend</h2>
                <Trend cycles={data!.cycles} />
              </section>
            )}

            <section className="rounded-2xl bg-white border border-gray-100 shadow-sm p-5">
              <h2 className="text-lg font-bold text-gray-900 mb-3">What the teacher rated</h2>
              <ul className="divide-y divide-gray-100">
                {latestView.rows.map(({ q, v, prev }) => (
                  <li key={q.id} className="py-3 flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-900">{q.text.replace('{n}', name)}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{q.domain} · {scoreBand(v).label}</p>
                    </div>
                    {prev != null && (
                      <span className={`text-xs font-bold ${v > prev ? 'text-emerald-700' : v < prev ? 'text-red-600' : 'text-gray-400'}`}>
                        {v > prev ? `▲ +${v - prev}` : v < prev ? `▼ ${v - prev}` : '●'}
                      </span>
                    )}
                    <span className="min-w-[36px] text-center rounded-full px-2 py-0.5 text-sm font-bold text-white"
                      style={{ background: scoreBand(v).color, color: scoreBand(v).darkText ? '#3b2a00' : '#fff' }}>{v}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
