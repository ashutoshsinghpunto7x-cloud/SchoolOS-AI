import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Loader2, Save, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  PERSONALITY_DOMAINS,
  personalityCycleLabel,
  personalityQuestionsForBand,
  previousPersonalityCycleKey,
  type PersonalityBand,
  type PersonalityEvaluation,
  type PersonalityRosterEntry,
} from '@schoolos/types';
import { cn } from '@/lib/utils';
import { avatarColorFor } from '../utils/avatarColor';
import {
  fillName,
  firstName,
  personalityApi,
  usePersonalityLang,
  type PersonalityLang,
} from '@/features/personality-evaluation/personality.shared';
import { ParentNoteEditor } from '@/features/personality-evaluation/ParentNoteEditor';
import { PersonalityReport } from '@/features/personality-evaluation/PersonalityReport';

const keys = {
  cls: (c: string, s: string) => ['personality', 'class', c, s] as const,
  hist: (id: string) => ['personality', 'history', id] as const,
  profile: (id: string) => ['personality', 'profile', id] as const,
};

function LangToggle({ lang, onChange }: { lang: PersonalityLang; onChange: (l: PersonalityLang) => void }) {
  return (
    <div className="flex rounded-full border border-gray-200 bg-white p-0.5 text-xs font-semibold shrink-0">
      {(['hi', 'en'] as const).map((l) => (
        <button key={l} type="button" onClick={() => onChange(l)}
          className={cn('px-2.5 py-1 rounded-full', lang === l ? 'bg-[#1B2A4E] text-white' : 'text-gray-600')}>
          {l === 'hi' ? 'हिंदी' : 'EN'}
        </button>
      ))}
    </div>
  );
}

// ── One student's survey ──────────────────────────────────────────────────────

function SurveyForm({
  entry, cycleKey, band, cls, section, lang, onSubmitted,
}: {
  entry: PersonalityRosterEntry; cycleKey: string; band: PersonalityBand; cls: string; section: string;
  lang: PersonalityLang; onSubmitted: () => void;
}) {
  const qc = useQueryClient();
  const questions = useMemo(() => personalityQuestionsForBand(band), [band]);
  const name = firstName(entry.fullName);
  const { data: history } = useQuery({
    queryKey: keys.hist(entry.studentId),
    queryFn: () => personalityApi.getStudentHistory(entry.studentId),
  });
  const past = useMemo(() => (history ?? []).filter((h) => h.cycleKey !== cycleKey && h.status === 'submitted'), [history, cycleKey]);

  const [answers, setAnswers] = useState<Record<string, string[]>>(
    () => Object.fromEntries((entry.evaluation?.answers ?? []).map((a) => [a.questionId, a.values])),
  );
  const [note, setNote] = useState(entry.evaluation?.note ?? '');
  const submitted = entry.evaluation?.status === 'submitted';
  const answered = questions.filter((q) => (answers[q.id]?.length ?? 0) > 0).length;
  const needed = Math.ceil(questions.length * 0.6);

  const payloadAnswers = Object.entries(answers).filter(([, v]) => v.length > 0).map(([questionId, values]) => ({ questionId, values }));

  const save = useMutation({
    mutationFn: (submit: boolean) => personalityApi.save(entry.studentId, { answers: payloadAnswers, note, submit }),
    onSuccess: (_d: PersonalityEvaluation, submit) => {
      void qc.invalidateQueries({ queryKey: keys.cls(cls, section) });
      void qc.invalidateQueries({ queryKey: keys.hist(entry.studentId) });
      void qc.invalidateQueries({ queryKey: keys.profile(entry.studentId) });
      toast.success(submit ? `${name} — सर्वे जमा हो गया` : 'ड्राफ़्ट सेव हुआ');
      if (submit) onSubmitted();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function pick(qid: string, kind: string, optId: string) {
    setAnswers((a) => {
      const cur = a[qid] ?? [];
      if (kind === 'multi') return { ...a, [qid]: cur.includes(optId) ? cur.filter((x) => x !== optId) : [...cur, optId] };
      return { ...a, [qid]: cur[0] === optId ? [] : [optId] }; // tap again to clear
    });
  }

  function copyLast() {
    const prev = previousPersonalityCycleKey(cycleKey);
    const src = past.find((h) => h.cycleKey === prev) ?? past[0];
    if (!src) return toast.info('पिछला कोई सर्वे नहीं मिला');
    const next = { ...answers };
    for (const q of questions) {
      const a = src.answers.find((x) => x.questionId === q.id);
      if (a) next[q.id] = a.values;
    }
    setAnswers(next);
    toast.success('पिछले उत्तर भर दिए — जहाँ बदलाव हो वहाँ सुधारें');
  }

  const groups = PERSONALITY_DOMAINS.map((d) => ({ d, qs: questions.filter((q) => q.domain === d.id) })).filter((g) => g.qs.length);
  let n = 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" onClick={copyLast}
          className="h-9 px-3 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 flex items-center gap-1.5">
          <Undo2 className="w-3.5 h-3.5" /> {lang === 'hi' ? 'पिछले उत्तर से शुरू करें' : 'Start from last survey'}
        </button>
        <span className="text-xs text-gray-500">
          {answered}/{questions.length} {lang === 'hi' ? 'उत्तर' : 'answered'}
          {!submitted && answered < needed ? (lang === 'hi' ? ` · जमा करने के लिए कम से कम ${needed}` : ` · need ${needed} to submit`) : ''}
        </span>
      </div>
      <p className="text-xs text-gray-500 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
        {lang === 'hi'
          ? 'यह अवलोकन है, परीक्षा नहीं — कोई उत्तर अच्छा या बुरा नहीं। जो नहीं पता, उसे छोड़ सकते हैं।'
          : 'This is an observation, not a test — no answer is good or bad. Skip anything you have not noticed.'}
      </p>

      {groups.map(({ d, qs }) => (
        <section key={d.id} className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider pt-2" style={{ color: d.color }}>{lang === 'hi' ? d.hi : d.en}</h3>
          {qs.map((q) => {
            n += 1;
            const chosen = answers[q.id] ?? [];
            const lastAns = past.map((h) => ({ key: h.cycleKey, a: h.answers.find((x) => x.questionId === q.id) })).find((x) => x.a);
            const lastLabel = lastAns?.a?.values.map((v) => q.options.find((o) => o.id === v)?.[lang]).filter(Boolean).join(', ');
            return (
              <article key={q.id} className="rounded-2xl border bg-white p-4 shadow-sm"
                style={{ borderColor: chosen.length ? `${d.color}66` : undefined }}>
                <div className="flex items-start gap-3">
                  <span className="text-lg font-semibold text-gray-300 w-6 shrink-0">{String(n).padStart(2, '0')}</span>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-semibold text-gray-900 leading-snug">{fillName(lang === 'hi' ? q.hi : q.en, name)}</h4>
                    {lang === 'hi' && <p className="text-[11px] text-gray-400 mt-0.5">{fillName(q.en, name)}</p>}
                    {q.kind === 'multi' && <p className="text-[11px] text-gray-400 mt-0.5">{lang === 'hi' ? 'एक से अधिक चुन सकते हैं' : 'Pick any that apply'}</p>}
                  </div>
                </div>
                <div className={cn('mt-3 flex flex-wrap gap-2', q.kind === 'spectrum' && 'sm:flex-nowrap')}>
                  {q.options.map((o) => {
                    const on = chosen.includes(o.id);
                    return (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => pick(q.id, q.kind, o.id)}
                        aria-pressed={on}
                        className={cn(
                          'px-3 py-2 rounded-xl border text-sm font-medium text-left transition-colors',
                          q.kind === 'spectrum' && 'sm:flex-1 sm:text-center',
                          on ? 'text-white border-transparent shadow-sm' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50',
                        )}
                        style={on ? { background: d.color } : undefined}
                      >
                        {o[lang]}
                      </button>
                    );
                  })}
                </div>
                {q.kind === 'spectrum' && (
                  <p className="text-[10px] text-gray-400 mt-1.5 flex justify-between">
                    <span>← {q.options[0][lang]}</span><span>{q.options[q.options.length - 1][lang]} →</span>
                  </p>
                )}
                {lastLabel && (
                  <p className="text-[11px] text-gray-500 mt-2">
                    {lang === 'hi' ? 'पिछली बार' : 'Last time'} ({personalityCycleLabel(lastAns!.key)}): <b>{lastLabel}</b>
                  </p>
                )}
              </article>
            );
          })}
        </section>
      ))}

      <section className="space-y-1.5">
        <label className="text-xs font-semibold text-gray-700">
          {lang === 'hi' ? 'आपकी निजी टिप्पणी (वैकल्पिक — अभिभावकों को नहीं दिखेगी)' : 'Your private observation (optional — not shown to parents)'}
        </label>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={3}
          placeholder={lang === 'hi' ? `${name} के बारे में कुछ खास…` : `Anything worth noting about ${name}…`}
          className="w-full rounded-xl border border-gray-200 bg-white p-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#1B2A4E]/20" />
      </section>

      <div className="flex gap-2 sticky bottom-3">
        <button type="button" disabled={save.isPending || answered === 0} onClick={() => save.mutate(false)}
          className="h-12 px-4 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 flex items-center gap-1.5 disabled:opacity-40 shadow">
          <Save className="w-4 h-4" /> {lang === 'hi' ? 'ड्राफ़्ट' : 'Save draft'}
        </button>
        <button type="button" disabled={save.isPending || answered < needed} onClick={() => save.mutate(true)}
          className="flex-1 h-12 rounded-xl bg-[#1B2A4E] text-white text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 shadow">
          {save.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
          {submitted ? (lang === 'hi' ? 'सर्वे अपडेट करें' : 'Update survey') : (lang === 'hi' ? 'सर्वे जमा करें' : 'Submit survey')}
        </button>
      </div>
    </div>
  );
}

/** The staff report, or the note parents read. Both need a submitted survey. */
function ReportTab({ studentId, lang, view, onNoteSaved }: {
  studentId: string; lang: PersonalityLang; view: 'report' | 'parents'; onNoteSaved: () => void;
}) {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: keys.profile(studentId),
    queryFn: () => personalityApi.getProfile(studentId),
  });
  if (isLoading) return <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>;
  if (isError) return <p className="py-8 text-center text-sm text-red-600">{(error as Error).message}</p>;
  if (!data) {
    return <p className="py-10 text-center text-sm text-gray-500">
      {lang === 'hi' ? 'रिपोर्ट बनाने के लिए पहले सर्वे जमा करें।' : 'Submit the survey first to see the report.'}
    </p>;
  }
  return view === 'parents'
    ? <ParentNoteEditor key={data.submittedAt} profile={data} lang={lang} onSaved={onNoteSaved} />
    : <PersonalityReport profile={data} lang={lang} />;
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function TeacherPersonalityPage() {
  const { cls = '', section = '' } = useParams();
  const navigate = useNavigate();
  const [lang, setLang] = usePersonalityLang();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'survey' | 'parents' | 'report'>('survey');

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
    setTab('survey');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen pb-10">
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-gray-100 px-4 py-3">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <button onClick={() => navigate(-1)} aria-label="Back" className="w-9 h-9 rounded-xl hover:bg-gray-100 flex items-center justify-center">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-bold text-gray-900 truncate">
              {lang === 'hi' ? 'व्यक्तित्व सर्वे' : 'Personality survey'} · {cls}-{section}
            </h1>
            <p className="text-xs text-gray-500">
              {data ? `${data.cycleLabel} · ${done}/${roster.length} ${lang === 'hi' ? 'जमा' : 'submitted'}` : ''}
            </p>
          </div>
          <LangToggle lang={lang} onChange={setLang} />
        </div>
        {roster.length > 0 && (
          <div className="max-w-2xl mx-auto mt-3 flex gap-2 overflow-x-auto pb-1">
            {roster.map((r) => {
              const color = avatarColorFor(r.studentId);
              const st = r.evaluation?.status;
              const on = r.studentId === selected?.studentId;
              return (
                <button key={r.studentId} onClick={() => { setSelectedId(r.studentId); setTab('survey'); }}
                  className={cn('shrink-0 w-20 rounded-xl border p-2 flex flex-col items-center gap-1 transition-colors',
                    on ? 'border-amber-300 bg-amber-50' : 'border-transparent hover:bg-gray-50')}>
                  <span className={cn('w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs', color.bg, color.text)}>
                    {r.fullName.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
                  </span>
                  <span className="text-[11px] font-semibold text-gray-800 line-clamp-2 text-center leading-tight">{firstName(r.fullName)}</span>
                  <span className={cn('text-[10px] font-bold px-1.5 rounded-full',
                    st === 'submitted' ? 'bg-emerald-100 text-emerald-800' : st === 'draft' ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-500')}>
                    {st === 'submitted' ? (lang === 'hi' ? 'पूर्ण' : 'Done') : st === 'draft' ? (lang === 'hi' ? 'ड्राफ़्ट' : 'Draft') : (lang === 'hi' ? 'बाकी' : 'Pending')}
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
            <div className="mb-3">
              <h2 className="text-lg font-bold text-gray-900">{selected.fullName}</h2>
              <p className="text-xs text-gray-500">Class {cls}-{section}{selected.rollNumber ? ` · Roll ${selected.rollNumber}` : ''} · {data.cycleLabel}</p>
            </div>
            <div className="flex gap-6 border-b border-gray-200 mb-4">
              {(['survey', 'parents', 'report'] as const).map((t) => (
                <button key={t} onClick={() => setTab(t)}
                  className={cn('pb-2.5 text-sm font-semibold border-b-2 transition-colors',
                    tab === t ? 'border-[#1B2A4E] text-[#1B2A4E]' : 'border-transparent text-gray-500')}>
                  {t === 'survey' ? (lang === 'hi' ? 'सर्वे' : 'Survey')
                    : t === 'parents' ? (lang === 'hi' ? 'अभिभावक क्या पढ़ेंगे' : 'For parents') : (lang === 'hi' ? 'रिपोर्ट' : 'Report')}
                </button>
              ))}
            </div>
            {tab === 'survey' ? (
              <SurveyForm
                key={selected.studentId + (selected.evaluation?.updatedAt ?? '')}
                entry={selected} cycleKey={data.cycleKey} band={data.band} cls={cls} section={section} lang={lang}
                onSubmitted={() => { setSelectedId(selected.studentId); setTab('parents'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
              />
            ) : (
              <ReportTab key={selected.studentId + tab} studentId={selected.studentId} lang={lang} view={tab} onNoteSaved={() => goNext(selected.studentId)} />
            )}
          </>
        )}
      </div>
    </div>
  );
}
