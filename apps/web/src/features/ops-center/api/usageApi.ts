import { apiClient } from '@/services/api';

export const USAGE_PERIODS = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
] as const;
export type UsagePeriod = (typeof USAGE_PERIODS)[number]['value'];
export interface UsageFilter { period: UsagePeriod; schoolId?: string }

interface AiRow { key: string; costUsd: number; calls: number; failed: number }
export interface AiSchoolRow {
  schoolId: string; schoolName: string; isTest: boolean; costUsd: number; calls: number;
  questions: number; free: number; refused: number; todayUsd: number; limitUsd: number; ownLimit: boolean;
}
export interface AiUsageReport {
  from: string; to: string;
  totals: { costUsd: number; calls: number; failed: number };
  assistant: { costUsd: number; questions: number; simple: number; hard: number; escalated: number; free: number; refused: number };
  daily: { day: string; costUsd: number; calls: number }[];
  schools: AiSchoolRow[]; features: AiRow[]; models: AiRow[]; failures: AiRow[];
  limits: { everyoneUsd: number; everyoneIsBuiltIn: boolean };
  retiringModels: { on: string; models: { model: string; replacement: string }[] };
}

export type WhatsAppStatus = 'QUEUED' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'SKIPPED';
interface MessageCounts { total: number; sent: number; delivered: number; read: number; failed: number; skipped: number; queued: number; costInr: number; confirmedInr: number }
export interface WhatsAppReport {
  from: string; to: string;
  totals: MessageCounts;
  daily: { day: string; sent: number; failed: number; costInr: number }[];
  schools: ({ schoolId: string; schoolName: string; isTest: boolean } & MessageCounts)[];
  types: ({ key: string } & MessageCounts)[];
  reasons: { status: 'FAILED' | 'SKIPPED'; error: string; count: number }[];
  allSchools: { schoolId: string; schoolName: string }[];
  rates: { utilityInr: number; marketingInr: number };
}
export interface WhatsAppMessageRow {
  id: string; at: string; status: WhatsAppStatus; type: string; schoolName: string; phone: string | null; error: string | null;
  category: string | null; costInr: number; confirmed: boolean;
  /** Only sent to owners. */
  name?: string | null; text?: string | null; by?: string;
}
export interface WhatsAppMessagePage { rows: WhatsAppMessageRow[]; page: number; limit: number; total: number }
export interface WhatsAppMessageFilter extends UsageFilter { status?: WhatsAppStatus; type?: string; phone?: string; page: number }

const get = async <T,>(path: string, params: object): Promise<T> => (await apiClient.get<{ data: T }>(`/ops/usage/${path}`, { params })).data.data;

export const usageApi = {
  ai: (f: UsageFilter) => get<AiUsageReport>('ai', f),
  whatsapp: (f: UsageFilter) => get<WhatsAppReport>('whatsapp', f),
  messages: (f: WhatsAppMessageFilter) => get<WhatsAppMessagePage>('whatsapp/messages', f),
  /** `scope` is a school id, or '*' for every school without its own limit. Null goes back to the shared limit. */
  setLimit: async (scope: string, dailyUsd: number | null): Promise<void> => { await apiClient.put(`/ops/usage/ai/limits/${encodeURIComponent(scope)}`, { dailyUsd }); },
};
