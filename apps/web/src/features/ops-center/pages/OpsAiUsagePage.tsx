import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { extractErrorMessage } from '@/services/api';
import { MetricCard } from '../components/MetricCard';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { count, DailyBars, percent, TestTag, usageInput, UsageFilters, UsageSection, UsageState, usd, words } from '../components/UsageParts';
import { useAiUsage, useSetAiLimit } from '../hooks/useUsage';
import { opsColors } from '../theme';
import type { AiSchoolRow, AiUsageReport, UsageFilter } from '../api/usageApi';

const FEATURES: Record<string, string> = {
  assistant_brain: 'Assistant (all dashboards)', principal_assistant: 'Assistant (principal, older steps)', assistant_routing: 'Assistant (search)', academic_plan_assistant: 'Academic plan assistant',
  marks_photo: 'Marks from a photo', marks_voice: 'Marks by voice', question_bank: 'Question Bank', worksheets: 'Worksheets', mock_tests: 'Mock tests',
  import_mapping: 'Excel import', call_summary: 'Call summaries', other: 'Recorded before features were named',
};
const FAILURES: Record<string, string> = {
  no_credits: 'OpenAI credits or key limit used up', bad_key: 'OpenAI key refused', busy: 'OpenAI busy', timeout: 'Took too long', model_gone: 'Model switched off by OpenAI', bad_request: 'Request not accepted', other: 'Other',
};

/** Today's spending against the limit, as a bar and as words. */
function TodayAgainstLimit({ row }: { row: AiSchoolRow }) {
  const share = row.limitUsd > 0 ? Math.min(1, row.todayUsd / row.limitUsd) : 1;
  const color = share >= 1 ? opsColors.critical : share >= 0.8 ? opsColors.warning : opsColors.info;
  return (
    <div className="min-w-[150px]">
      <div className="text-sm">{usd(row.todayUsd)} <span className="text-[#98A2B3]">of {usd(row.limitUsd)}</span></div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#232D38]" aria-hidden="true"><div className="h-full rounded-full" style={{ width: `${share * 100}%`, backgroundColor: color }} /></div>
      <div className="mt-1 text-xs text-[#98A2B3]">{row.limitUsd === 0 ? 'Assistant off' : share >= 1 ? 'Limit used' : row.ownLimit ? 'Own limit' : 'Shared limit'}</div>
    </div>
  );
}

function LimitForm({ scope, title, current, canReset, onClose }: { scope: string; title: string; current: number; canReset: boolean; onClose: () => void }) {
  const [value, setValue] = useState(String(current));
  const save = useSetAiLimit();
  const amount = Number(value);
  const valid = value.trim() !== '' && Number.isFinite(amount) && amount >= 0 && amount <= 100;
  const submit = (dailyUsd: number | null) => save.mutate({ scope, dailyUsd }, { onSuccess: onClose });
  return (
    <form
      className="mb-4 rounded-2xl border border-[#3B82F6]/50 bg-[#121922] p-4"
      onSubmit={(e: FormEvent) => { e.preventDefault(); if (valid) submit(amount); }}
    >
      <label className="block text-sm font-medium text-[#F4F6F8]" htmlFor="ai-limit">{title}</label>
      <p id="ai-limit-help" className="mt-0.5 text-xs text-[#98A2B3]">US dollars a day. 0 switches the assistant's AI off. Answers that need no AI always keep working.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          id="ai-limit" autoFocus type="number" inputMode="decimal" min={0} max={100} step="0.05" value={value} onChange={(e) => setValue(e.target.value)}
          aria-describedby="ai-limit-help" aria-invalid={!valid} className={`${usageInput} w-32`}
        />
        <button type="submit" disabled={!valid || save.isPending} className="rounded-md bg-[#2563EB] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-50">{save.isPending ? 'Saving…' : 'Save limit'}</button>
        {canReset && <button type="button" disabled={save.isPending} onClick={() => submit(null)} className="rounded-md border border-[#232D38] px-3 py-1.5 text-sm text-[#F4F6F8] hover:bg-white/5">{scope === '*' ? 'Use the built-in limit' : 'Use the shared limit'}</button>}
        <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-[#98A2B3] hover:text-[#F4F6F8]">Cancel</button>
      </div>
      {!valid && <p role="alert" className="mt-2 text-xs text-[#F59E0B]">Enter an amount from 0 to 100.</p>}
      {save.isError && <p role="alert" className="mt-2 text-xs text-[#EF4444]">{extractErrorMessage(save.error)}</p>}
    </form>
  );
}

const costColumns = (name: string, label: (key: string) => string): DataTableColumn<AiUsageReport['features'][number]>[] => [
  { key: 'name', header: name, render: (r) => label(r.key) },
  { key: 'cost', header: 'Cost', align: 'right', render: (r) => usd(r.costUsd) },
  { key: 'calls', header: 'AI calls', align: 'right', render: (r) => count(r.calls) },
  { key: 'failed', header: 'Failed', align: 'right', render: (r) => count(r.failed) },
];

export function OpsAiUsagePage() {
  const { user } = useAuth();
  const canManage = user?.role === 'owner' || user?.role === 'super_admin';
  const [filter, setFilter] = useState<UsageFilter>({ period: '30d' });
  const [editing, setEditing] = useState<string | null>(null);
  const { data, isPending, isError, refetch } = useAiUsage(filter);
  // The school list must not shrink to the one that is picked.
  const { data: everySchool } = useAiUsage({ period: filter.period });
  const editedSchool = data?.schools.find((s) => s.schoolId === editing);

  const schoolColumns = useMemo<DataTableColumn<AiSchoolRow>[]>(() => [
    { key: 'school', header: 'School', render: (r) => <span className="font-medium">{r.schoolName}{r.isTest && <TestTag />}</span> },
    { key: 'cost', header: 'Cost', align: 'right', render: (r) => usd(r.costUsd) },
    { key: 'questions', header: 'Questions', align: 'right', render: (r) => count(r.questions) },
    { key: 'refused', header: 'Turned away', align: 'right', render: (r) => count(r.refused) },
    { key: 'today', header: 'Assistant today', render: (r) => (r.schoolId === 'SHARED' ? '' : <TodayAgainstLimit row={r} />) },
    ...(canManage ? [{
      key: 'edit', header: 'Limit', align: 'right' as const,
      render: (r: AiSchoolRow) => (r.schoolId === 'SHARED' ? null : (
        <button onClick={() => setEditing(r.schoolId)} aria-label={`Change limit for ${r.schoolName}`} className="rounded-md border border-[#232D38] px-3 py-1.5 text-xs text-[#F4F6F8] hover:bg-white/5">Change</button>
      )),
    }] : []),
  ], [canManage]);

  if (!data) return <UsageState loading={isPending} failed={isError} onRetry={() => void refetch()} />;
  const { totals, assistant } = data;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#F4F6F8]">AI Usage</h1>
          <p className="mt-1 text-sm text-[#98A2B3]">What every AI feature costs, worked out from OpenAI's list prices. The final amount is on the OpenAI bill.</p>
        </div>
        <UsageFilters value={filter} onChange={setFilter} schools={(everySchool ?? data).schools.filter((s) => s.schoolId !== 'SHARED')} />
      </div>

      {isError && <UsageState loading={false} failed onRetry={() => void refetch()} />}
      {data.retiringModels.models.length > 0 && (
        <div className="flex gap-3 rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-4 text-sm text-[#F4F6F8]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
          <p className="m-0">
            OpenAI switches off {data.retiringModels.models.map((m) => m.model).join(', ')} on {new Date(`${data.retiringModels.on}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}.
            {' '}SchoolOS moves to {[...new Set(data.retiringModels.models.map((m) => m.replacement))].join(' and ')} by itself the day before. Test those models first.
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard label="Total cost" value={usd(totals.costUsd)} sublabel={`${count(totals.calls)} AI calls`} />
        <MetricCard label="Assistant questions" value={count(assistant.questions)} sublabel={assistant.questions ? `${usd(assistant.costUsd / assistant.questions)} each on average` : 'None used AI'} />
        <MetricCard label="Answered without AI" value={count(assistant.free)} sublabel="Free, never limited" />
        <MetricCard label="Failed AI calls" value={count(totals.failed)} sublabel={`${percent(totals.failed, totals.calls)} of all calls`} accent={totals.failed > 0 && totals.failed / totals.calls > 0.1 ? opsColors.critical : undefined} />
      </div>

      <DailyBars rows={data.daily} field="costUsd" format={usd} label="AI cost per day" detail={(r) => `${count(r.calls)} calls`} />

      <UsageSection title="How questions were answered" note="Simple questions go to the cheaper model. Hard ones, and answers the cheaper model was unsure of, go to the stronger one.">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <MetricCard label="Cheaper model" value={count(assistant.simple)} sublabel={percent(assistant.simple, assistant.questions)} />
          <MetricCard label="Stronger model" value={count(assistant.hard)} sublabel={percent(assistant.hard, assistant.questions)} />
          <MetricCard label="Handed up" value={count(assistant.escalated)} sublabel="Tried cheaper first" />
          <MetricCard label="Turned away" value={count(assistant.refused)} sublabel="Daily limit used" accent={assistant.refused > 0 ? opsColors.warning : undefined} />
        </div>
      </UsageSection>

      <UsageSection
        title="Schools and daily limits"
        note={`Every school may spend ${usd(data.limits.everyoneUsd)} a day on the assistant unless it has its own limit. It starts again at midnight.`}
        action={canManage && <button onClick={() => setEditing('*')} className="rounded-md border border-[#232D38] bg-[#121922] px-3 py-1.5 text-sm text-[#F4F6F8] hover:bg-white/5">Change shared limit</button>}
      >
        {canManage && editing && (
          <LimitForm
            key={editing} scope={editing} title={editing === '*' ? 'Daily limit for every school' : `Daily limit for ${editedSchool?.schoolName ?? editing}`}
            current={editing === '*' ? data.limits.everyoneUsd : editedSchool?.limitUsd ?? data.limits.everyoneUsd}
            canReset={editing === '*' ? !data.limits.everyoneIsBuiltIn : !!editedSchool?.ownLimit} onClose={() => setEditing(null)}
          />
        )}
        <DataTable columns={schoolColumns} rows={data.schools} rowKey={(r) => r.schoolId} emptyMessage="No schools yet." />
      </UsageSection>

      <UsageSection title="By feature">
        <DataTable columns={costColumns('Feature', (k) => FEATURES[k] ?? words(k))} rows={data.features} rowKey={(r) => r.key} emptyMessage="No AI was used in this period." />
      </UsageSection>
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <UsageSection title="By model"><DataTable columns={costColumns('Model', (k) => k)} rows={data.models} rowKey={(r) => r.key} emptyMessage="No AI was used in this period." /></UsageSection>
        <UsageSection title="Why calls failed">
          <DataTable
            columns={[{ key: 'why', header: 'Reason', render: (r) => FAILURES[r.key] ?? words(r.key) }, { key: 'n', header: 'Calls', align: 'right', render: (r) => count(r.calls) }]}
            rows={data.failures} rowKey={(r) => r.key} emptyMessage="No failed calls in this period."
          />
        </UsageSection>
      </div>
    </div>
  );
}
