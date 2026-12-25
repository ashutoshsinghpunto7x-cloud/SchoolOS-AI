import { useEffect, useState } from 'react';
import { MetricCard } from '../components/MetricCard';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { StatusBadge } from '../components/StatusBadge';
import { count, DailyBars, inr, percent, TestTag, usageInput, UsageFilters, UsageSection, UsageState, words } from '../components/UsageParts';
import { useOpsCommunications } from '../hooks/useOpsData';
import { useWhatsAppMessages, useWhatsAppUsage } from '../hooks/useUsage';
import { opsColors, type OpsStatus } from '../theme';
import type { UsageFilter, WhatsAppMessageRow, WhatsAppReport, WhatsAppStatus } from '../api/usageApi';

const STATUS: Record<WhatsAppStatus, { label: string; tone: OpsStatus }> = {
  READ: { label: 'Read', tone: 'healthy' }, DELIVERED: { label: 'Delivered', tone: 'healthy' }, SENT: { label: 'Sent', tone: 'info' },
  QUEUED: { label: 'Waiting', tone: 'warning' }, FAILED: { label: 'Failed', tone: 'critical' }, SKIPPED: { label: 'Not sent', tone: 'muted' },
};
const TYPES: Record<string, string> = { DIRECT_MESSAGE: 'Message to one parent', ATTENDANCE_ABSENT: 'Absent alert', FEE_PAYMENT_RECEIPT: 'Fee receipt', GENERAL_BROADCAST: 'Broadcast' };
const typeName = (key: string) => TYPES[key] ?? words(key);

type Counts = WhatsAppReport['types'][number] | WhatsAppReport['schools'][number];
const countColumns = <T extends Counts>(): DataTableColumn<T>[] => [
  { key: 'sent', header: 'Sent', align: 'right', render: (r) => count(r.sent) },
  { key: 'delivered', header: 'Delivered', align: 'right', render: (r) => count(r.delivered) },
  { key: 'read', header: 'Read', align: 'right', render: (r) => count(r.read) },
  { key: 'failed', header: 'Failed', align: 'right', render: (r) => count(r.failed) },
  { key: 'skipped', header: 'Not sent', align: 'right', render: (r) => count(r.skipped) },
  { key: 'cost', header: 'Cost', align: 'right', render: (r) => inr(r.costInr) },
];

const MESSAGE_COLUMNS: DataTableColumn<WhatsAppMessageRow>[] = [
  { key: 'at', header: 'Time', render: (r) => <span className="whitespace-nowrap">{new Date(r.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span> },
  { key: 'to', header: 'To', render: (r) => <><div>{r.name || r.phone || 'Unknown'}</div>{r.name && r.phone && <div className="text-xs text-[#98A2B3]">{r.phone}</div>}</> },
  {
    key: 'message', header: 'Message', render: (r) => (
      <div className="max-w-md">
        <div>{typeName(r.type)}</div>
        {r.text && (
          <details className="text-xs text-[#98A2B3]">
            <summary className="cursor-pointer py-1 hover:text-[#F4F6F8]">Show wording</summary>
            <p className="m-0 whitespace-pre-line break-words pb-1">{r.text}</p>
          </details>
        )}
      </div>
    ),
  },
  { key: 'school', header: 'School', render: (r) => r.schoolName },
  { key: 'status', header: 'Status', render: (r) => <><StatusBadge status={STATUS[r.status]?.tone ?? 'muted'} label={STATUS[r.status]?.label ?? r.status} />{r.error && <div className="mt-1 max-w-xs break-words text-xs text-[#98A2B3]">{r.error}</div>}</> },
  { key: 'cost', header: 'Cost', align: 'right', render: (r) => <>{inr(r.costInr)}{r.costInr > 0 && !r.confirmed && <div className="text-xs text-[#98A2B3]">estimate</div>}</> },
];

function MessageList({ filter, types }: { filter: UsageFilter; types: string[] }) {
  const [status, setStatus] = useState<WhatsAppStatus | ''>('');
  const [type, setType] = useState('');
  const [typed, setTyped] = useState('');
  const [phone, setPhone] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => setPhone(typed.replace(/\D/g, '')), 350); return () => clearTimeout(t); }, [typed]);
  useEffect(() => setPage(1), [filter, status, type, phone]);
  const { data, isPending, isError, isPlaceholderData, refetch } = useWhatsAppMessages({ ...filter, status: status || undefined, type: type || undefined, phone: phone || undefined, page });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const pager = 'rounded-md border border-[#232D38] bg-[#121922] px-3 py-1.5 text-sm text-[#F4F6F8] hover:bg-white/5 disabled:opacity-40';

  return (
    <UsageSection title="Messages">
      <div className="mb-3 flex flex-wrap gap-3">
        <select aria-label="Status" className={usageInput} value={status} onChange={(e) => setStatus(e.target.value as WhatsAppStatus | '')}>
          <option value="">Any status</option>
          {(Object.keys(STATUS) as WhatsAppStatus[]).map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
        </select>
        <select aria-label="Kind of message" className={usageInput} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Any kind</option>
          {types.map((t) => <option key={t} value={t}>{typeName(t)}</option>)}
        </select>
        <input aria-label="Phone number" type="search" inputMode="tel" placeholder="Phone number" className={`${usageInput} w-44`} value={typed} onChange={(e) => setTyped(e.target.value)} />
      </div>
      {!data || isError ? <UsageState loading={isPending} failed={isError} onRetry={() => void refetch()} /> : (
        <div className={isPlaceholderData ? 'opacity-60' : undefined} aria-busy={isPlaceholderData}>
          <DataTable columns={MESSAGE_COLUMNS} rows={data.rows} rowKey={(r) => r.id} emptyMessage={status || type || phone ? 'No messages match these filters.' : 'No WhatsApp messages in this period.'} />
          {data.total > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-[#98A2B3]">
              <span>{count((page - 1) * data.limit + 1)} to {count(Math.min(page * data.limit, data.total))} of {count(data.total)}</span>
              {pages > 1 && (
                <div className="flex gap-2">
                  <button className={pager} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                  <button className={pager} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </UsageSection>
  );
}

export function OpsCommunicationsPage() {
  const [filter, setFilter] = useState<UsageFilter>({ period: '30d' });
  const { data, isPending, isError, refetch } = useWhatsAppUsage(filter);
  const { data: others } = useOpsCommunications();
  if (!data) return <UsageState loading={isPending} failed={isError} onRetry={() => void refetch()} />;
  const t = data.totals;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#F4F6F8]">Communications</h1>
          <p className="mt-1 text-sm text-[#98A2B3]">Every WhatsApp message SchoolOS sent, whether it arrived, and what it cost.</p>
        </div>
        <UsageFilters value={filter} onChange={setFilter} schools={data.allSchools} />
      </div>
      {isError && <UsageState loading={false} failed onRetry={() => void refetch()} />}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <MetricCard label="Sent" value={count(t.sent)} sublabel="Accepted by WhatsApp" />
        <MetricCard label="Delivered" value={count(t.delivered)} sublabel={`${percent(t.delivered, t.sent)} of sent`} />
        <MetricCard label="Read" value={count(t.read)} sublabel={`${percent(t.read, t.sent)} of sent`} />
        <MetricCard label="Failed" value={count(t.failed)} sublabel={`${percent(t.failed, t.sent + t.failed)} of tried`} accent={t.failed > 0 ? opsColors.critical : undefined} />
        <MetricCard label="Not sent" value={count(t.skipped)} sublabel="Held back by a rule" />
        <MetricCard label="Cost" value={inr(t.costInr)} sublabel={`${inr(t.confirmedInr)} confirmed by Meta`} />
      </div>
      <p className="text-xs text-[#98A2B3]">
        Before GST, at {inr(data.rates.utilityInr)} for a school notice and {inr(data.rates.marketingInr)} for a marketing message. It is our estimate until Meta reports the charge. Meta charges only for messages that arrive.
      </p>

      <DailyBars rows={data.daily} field="sent" format={count} label="WhatsApp messages sent per day" detail={(r) => `${count(r.failed)} failed, ${inr(r.costInr)}`} />

      <UsageSection title="By school">
        <DataTable
          columns={[{ key: 'school', header: 'School', render: (r) => <span className="font-medium">{r.schoolName}{r.isTest && <TestTag />}</span> }, ...countColumns<WhatsAppReport['schools'][number]>()]}
          rows={data.schools} rowKey={(r) => r.schoolId} emptyMessage="No WhatsApp messages in this period."
        />
      </UsageSection>
      <UsageSection title="By kind of message">
        <DataTable columns={[{ key: 'type', header: 'Kind', render: (r) => typeName(r.key) }, ...countColumns<WhatsAppReport['types'][number]>()]} rows={data.types} rowKey={(r) => r.key} emptyMessage="No WhatsApp messages in this period." />
      </UsageSection>
      {data.reasons.length > 0 && (
        <UsageSection title="Why messages failed or were not sent">
          <DataTable
            columns={[
              { key: 'status', header: 'Result', render: (r) => <StatusBadge status={STATUS[r.status].tone} label={STATUS[r.status].label} /> },
              { key: 'why', header: 'Reason', render: (r) => r.error }, { key: 'n', header: 'Messages', align: 'right', render: (r) => count(r.count) },
            ]}
            rows={data.reasons} rowKey={(r) => `${r.status}${r.error}`}
          />
        </UsageSection>
      )}
      <MessageList filter={filter} types={data.types.map((x) => x.key)} />

      {others && (
        <UsageSection title="App notifications, last 30 days" note="All schools. Read means opened inside the app; arrival on the phone is not reported.">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            <MetricCard label="Sent" value={count(others.pushNotifications.last30dSent)} />
            <MetricCard label="Read" value={count(others.pushNotifications.last30dRead)} sublabel={`${others.pushNotifications.readRatePercent}% of sent`} />
          </div>
        </UsageSection>
      )}
    </div>
  );
}
