import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Loader2, Save, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  PERSONALITY_DOMAINS,
  personalityCycleLabel,
  personalityQuestionsForCycle,
  previousPersonalityCycleKey,
  type PersonalityEvaluation,
  type PersonalityRosterEntry,
} from '@schoolos/types';
import { cn } from '@/lib/utils';
import { avatarColorFor } from '../utils/avatarColor';
import {
  domainAverages,
  firstName,
  fmt,
  overallOf,
  personalityApi,
  scoreBand,
} from '@/features/personality-evaluation/personality.shared';

const keys = {
  cls: (c: string, s: string) => ['personality', 'class', c, s] as const,
  hist: (id: string) => ['personality', 'history', id] as const,
};

// ── One student's form ────────────────────────────────────────────────────────

function EvaluationForm({
  entry, cycleKey, cls, section, onSubmitted,
}: {
  entry: PersonalityRosterEntry; cycleKey: string; cls: string; section: string; onSubmitted: () => void;
}) {
  const qc = useQueryClient();
  const questions = useMemo(() => personalityQuestionsForCycle(cycleKey), [cycleKey]);
  const { data: history } = useQuery({
    queryKey: keys.hist(entry.studentId),
    queryFn: () => personalityApi.getStudentHistory(entry.studentId),
  });
  // Past cycles only (newest first) — shown as markers under each slider.
  const past = useMemo(() => (history ?? []).filter((h) => h.cycleKey !== cycleKey && h.status === 'submitted'), [history, cycleKey]);
  const pastFor = (qid: string) =>
    past.flatMap((h) => {
      const s = h.scores.find((x) => x.questionId === qid);
      return s ? [{ cycleKey: h.cycleKey, v: s.score }] : [];
    });

  const [scores, setScores] = useState<Record<string, number>>(
    () => Object.fromEntries((entry.evaluation?.scores ?? []).map((s) => [s.questionId, s.score])),
  );
  const [note, setNote] = useState(entry.evaluation?.note ?? '');
  const submitted = entry.evaluation?.status === 'submitted';
  const rated = Object.keys(scores).length;

  const scoreList = Object.entries(scores).map(([questionId, score]) => ({ questionId, score }));
  const overall = overallOf(scoreList);
  const domains = domainAverages(cycleKey, scoreList);

  const save = useMutation({
    mutationFn: (submit: boolean) => personalityApi.save(entry.studentId, { scores: scoreList, note, submit }),
    onSuccess: (_d: PersonalityEvaluation, submit) => {
      void qc.invalidateQueries({ queryKey: keys.cls(cls, section) });
      void qc.invalidateQueries({ queryKey: keys.hist(entry.studentId) });
      toast.success(submit ? `${firstName(entry.fullName)}'s evaluation submitted` : 'Draft saved');
      if (submit) onSubmitted();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function copyLast() {
    const prev = previousPersonalityCycleKey(cycleKey);
    const src = past.find((h) => h.cycleKey === prev) ?? past[0];
    if (!src) return toast.info('No earlier evaluation to copy');
    const next = { ...scores };
    for (const q of questions) {
      const s = src.scores.find((x) => x.questionId === q.id);
      if (s) next[q.id] = s.score;
    }
    setScores(next);
    toast.success('Copied last scores. Adjust where things changed.');
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={copyLast}
          className="h-9 px-3 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-xs font-semibold text-gray-700 dark:text-white/70 flex items-center gap-1.5">
          <Undo2 className="w-3.5 h-3.5" /> Start from last cycle
        </button>
        <span className="text-xs text-gray-500 dark:text-white/40">
          {submitted ? 'Submitted — editing updates what parents see.' : `${rated}/${questions.length} rated`}
        </span>
      </div>

      {questions.map((q, i) => {
        const v = scores[q.id];
        const band = v != null ? scoreBand(v) : null;
        const color = band?.color ?? '#b8b2a0';
        const prev = pastFor(q.id);
        const delta = v != null && prev.length ? v - prev[0].v : null;
        return (
          <article key={q.id} className="rounded-2xl border bg-white dark:bg-white/5 p-4 shadow-sm"
            style={{ borderColor: band ? `${color}66` : undefined }}>
            <div className="flex items-start gap-3">
              <span className="text-lg font-semibold text-gray-300 dark:text-white/20 w-6 shrink-0">{String(i + 1).padStart(2, '0')}</span>
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-semibold text-gray-900 dark:text-white leading-snug">
                  {q.text.replace('{n}', firstName(entry.fullName))}
                </h4>
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">{q.domain}</span>
                  <span className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-full',
                    q.core ? 'bg-gray-100 text-gray-600' : prev.length ? 'bg-purple-50 text-purple-700' : 'bg-emerald-50 text-emerald-700')}>
                    {q.core ? 'Core' : prev.length ? 'Repeated' : 'New this cycle'}
                  </span>
                </div>
              </div>
              <div className="min-w-[52px] text-center rounded-xl px-2 py-1 text-xl font-bold text-white"
                style={{ background: color, color: band?.darkText ? '#3b2a00' : '#fff' }}>
                {v ?? '–'}
              </div>
            </div>

            <input
              type="range" min={1} max={10} step={1} value={v ?? 5}
              aria-label={`Score for question ${i + 1}`}
              onChange={(e) => setScores((s) => ({ ...s, [q.id]: Number(e.target.value) }))}
              onPointerUp={(e) => { if (v == null) setScores((s) => ({ ...s, [q.id]: Number((e.target as HTMLInputElement).value) })); }}
              className="w-full mt-4 h-8"
              style={{ accentColor: color, opacity: v == null ? 0.55 : 1 }}
            />
            <div className="flex justify-between text-[10px] text-gray-400 px-1">
              {Array.from({ length: 10 }, (_, k) => <span key={k}>{k + 1}</span>)}
            </div>

            <div className="flex items-center gap-2 flex-wrap mt-2">
              <span className="text-xs font-bold" style={{ color: band ? color : '#6a7080' }}>{band?.label ?? 'Drag to rate'}</span>
              <div className="ml-auto flex items-center gap-1.5 flex-wrap">
                {delta != null && (
                  <span className={cn('text-xs font-bold px-2 py-0.5 rounded-full',
                    delta > 0 ? 'bg-emerald-50 text-emerald-700' : delta < 0 ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-500')}>
                    {delta > 0 ? `▲ +${delta}` : delta < 0 ? `▼ ${delta}` : '● no change'} vs {personalityCycleLabel(prev[0].cycleKey)}
                  </span>
                )}
                {prev.map((p) => (
                  <span key={p.cycleKey} className="inline-flex items-center gap-1.5 text-xs pl-2 pr-1 py-0.5 rounded-full bg-gray-100 text-gray-500">
                    {personalityCycleLabel(p.cycleKey)}
                    <b className="min-w-[20px] text-center rounded-full px-1.5 text-white" style={{ background: scoreBand(p.v).color, color: scoreBand(p.v).darkText ? '#3b2a00' : '#fff' }}>{p.v}</b>
                  </span>
                ))}
              </div>
            </div>
          </article>
        );
      })}

      {/* Live summary */}
      <section className="rounded-2xl border border-gray-100 dark:border-white/10 bg-white dark:bg-white/5 p-4 space-y-3">
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-bold" style={{ color: overall != null ? scoreBand(Math.round(overall)).color : '#a29c8a' }}>{fmt(overall)}</span>
          <span className="text-xs text-gray-500 dark:text-white/40">overall · {rated}/{questions.length} rated</span>
        </div>
        {PERSONALITY_DOMAINS.map((d) => (
          <div key={d} className="flex items-center gap-3 text-xs">
            <span className="w-20 text-gray-600 dark:text-white/60 font-medium">{d}</span>
            <div className="flex-1 h-2 rounded-full bg-gray-100 dark:bg-white/10 overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${domains[d] != null ? ((domains[d]! - 1) / 9) * 100 : 0}%`, background: domains[d] != null ? scoreBand(Math.round(domains[d]!)).color : 'transparent' }} />
            </div>
            <span className="w-7 text-right font-bold text-gray-800 dark:text-white">{fmt(domains[d])}</span>
          </div>
        ))}
      </section>

      <section className="space-y-1.5">
        <label className="text-xs font-semibold text-gray-700 dark:text-white/70">Your private observation (optional — not shown to parents)</label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3}
          placeholder={`Anything worth noting about ${firstName(entry.fullName)} this cycle…`}
          className="w-full rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 p-3 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1B2A4E]/20" />
      </section>

      <div className="flex gap-2 sticky bottom-3">
        <button type="button" disabled={save.isPending || rated === 0} onClick={() => save.mutate(false)}
          className="h-12 px-4 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 flex items-center gap-1.5 disabled:opacity-40 shadow">
          <Save className="w-4 h-4" /> Save draft
        </button>
        <button type="button" disabled={save.isPending || rated < questions.length} onClick={() => save.mutate(true)}
          className="flex-1 h-12 rounded-xl bg-[#1B2A4E] text-white text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 shadow">
          {save.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
          {submitted ? 'Update evaluation' : 'Submit evaluation'}
        </button>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function TeacherPersonalityPage() {
  const { cls = '', section = '' } = useParams();
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: keys.cls(cls, section),
    queryFn: () => personalityApi.getClass(cls, section),
  });

  const roster = data?.roster ?? [];
  const done = roster.filter((r) => r.evaluation?.status === 'submitted').length;
  const selected = roster.find((r) => r.studentId === (selectedId ?? roster.find((r2) => r2.evaluation?.status !== 'submitted')?.studentId ?? roster[0]?.studentId));

  function goNext(currentId: string) {
    const next = roster.find((r) => r.studentId !== currentId && r.evaluation?.status !== 'submitted');
    setSelectedId(next?.studentId ?? currentId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen pb-10">
      <div className="sticky top-0 z-20 bg-white/95 dark:bg-[#0f1a33]/95 backdrop-blur border-b border-gray-100 dark:border-white/10 px-4 py-3">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <button onClick={() => navigate(-1)} aria-label="Back" className="w-9 h-9 rounded-xl hover:bg-gray-100 dark:hover:bg-white/10 flex items-center justify-center">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-bold text-gray-900 dark:text-white truncate">Personality Evaluation · {cls}-{section}</h1>
            <p className="text-xs text-gray-500 dark:text-white/40">{data ? `${data.cycleLabel} · ${done}/${roster.length} submitted` : 'Bi-monthly'}</p>
          </div>
        </div>
        {roster.length > 0 && (
          <div className="max-w-2xl mx-auto mt-3 flex gap-2 overflow-x-auto pb-1">
            {roster.map((r) => {
              const color = avatarColorFor(r.studentId);
              const st = r.evaluation?.status;
              const on = r.studentId === selected?.studentId;
              return (
                <button key={r.studentId} onClick={() => setSelectedId(r.studentId)}
                  className={cn('shrink-0 w-20 rounded-xl border p-2 flex flex-col items-center gap-1 transition-colors',
                    on ? 'border-amber-300 bg-amber-50 dark:bg-amber-500/10' : 'border-transparent hover:bg-gray-50 dark:hover:bg-white/5')}>
                  <span className={cn('w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs', color.bg, color.text)}>
                    {r.fullName.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
                  </span>
                  <span className="text-[11px] font-semibold text-gray-800 dark:text-white line-clamp-2 text-center leading-tight">{firstName(r.fullName)}</span>
                  <span className={cn('text-[10px] font-bold px-1.5 rounded-full',
                    st === 'submitted' ? 'bg-emerald-100 text-emerald-800' : st === 'draft' ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-500')}>
                    {st === 'submitted' ? `Done ${fmt(overallOf(r.evaluation!.scores))}` : st === 'draft' ? 'Draft' : 'Pending'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="max-w-2xl mx-auto px-4 pt-4">
        {isLoading && <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}
        {isError && <p className="py-10 text-center text-sm text-red-600">{(error as Error).message}</p>}
        {data && roster.length === 0 && <p className="py-10 text-center text-sm text-gray-500">No active students in this class.</p>}
        {data && selected && (
          <>
            <div className="mb-4">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">{selected.fullName}</h2>
              <p className="text-xs text-gray-500 dark:text-white/40">Class {cls}-{section}{selected.rollNumber ? ` · Roll ${selected.rollNumber}` : ''} · {data.cycleLabel}</p>
            </div>
            <EvaluationForm
              key={selected.studentId + (selected.evaluation?.updatedAt ?? '')}
              entry={selected} cycleKey={data.cycleKey} cls={cls} section={section}
              onSubmitted={() => goNext(selected.studentId)}
            />
          </>
        )}
      </div>
    </div>
  );
}
