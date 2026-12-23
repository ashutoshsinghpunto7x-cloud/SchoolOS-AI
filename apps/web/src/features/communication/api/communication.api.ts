import { apiClient, extractErrorMessage } from '@/services/api';
import type {
  ApiResponse,
  PaginatedResponse,
  Communication,
  CommunicationsQueryOptions,
  UpdateCommunicationPayload,
} from '@schoolos/types';

const handle = async <T>(promise: Promise<{ data: ApiResponse<T> }>): Promise<T> => {
  try {
    const res = await promise;
    return res.data.data!;
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
};

export type BroadcastTopic = 'absent' | 'fees_due' | 'weather_holiday' | 'custom';

export interface BulkWhatsAppResult {
  /** The WhatsApp engine's job — poll with useBulkSendJob for sent/failed/skipped. */
  jobId: string | null;
  totalRecipients: number;
  provider: string;
  delivery: 'template' | 'text';
  templateName?: string;
  note: string;
  alreadyTold?: number;
}

export interface BroadcastTopicPlan {
  topic: BroadcastTopic;
  delivery: 'template' | 'text';
  templateName?: string;
  note: string;
}

export type CallOutcome = 'answered' | 'not_reached' | 'pending' | 'test';

export interface CallReportRow {
  communicationId: string;
  studentId: string;
  studentName: string;
  className: string;
  parentName: string;
  phone: string;
  outcome: CallOutcome;
  status: string;
  durationSeconds?: number;
  endedReason?: string;
  summary: string;
  hasTranscript: boolean;
  campaignId?: string;
  calledBy: string;
  calledAt: string;
}

export interface CallReport {
  from: string;
  to: string;
  totals: { placed: number; answered: number; notReached: number; pending: number; test: number };
  rows: CallReportRow[];
}

export const communicationApi = {
  list: async (opts: CommunicationsQueryOptions = {}): Promise<PaginatedResponse<Communication>> => {
    try {
      const params = new URLSearchParams();
      if (opts.page) params.set('page', String(opts.page));
      if (opts.limit) params.set('limit', String(opts.limit));
      if (opts.search) params.set('search', opts.search);
      if (opts.type) params.set('type', opts.type);
      if (opts.status) params.set('status', opts.status);
      if (opts.sortOrder) params.set('sortOrder', opts.sortOrder);
      const query = params.toString();
      const res = await apiClient.get<PaginatedResponse<Communication>>(
        `/communications${query ? `?${query}` : ''}`
      );
      return res.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  listByStudent: (studentId: string) =>
    handle(apiClient.get<ApiResponse<Communication[]>>(`/communications/student/${studentId}`))
      .then((data) => data ?? ([] as Communication[])),

  getById: (id: string) =>
    handle(apiClient.get<ApiResponse<Communication>>(`/communications/${id}`)),

  update: (id: string, payload: UpdateCommunicationPayload) =>
    handle(apiClient.patch<ApiResponse<Communication>>(`/communications/${id}`, payload)),

  initiateCall: (studentId: string) =>
    handle(apiClient.post<ApiResponse<Communication>>('/communications/call', { studentId })),

  createNote: (studentId: string, note: string) =>
    handle(apiClient.post<ApiResponse<Communication>>('/communications/note', { studentId, note })),

  sendWhatsApp: (studentId: string, message: string) =>
    handle(
      apiClient.post<ApiResponse<Communication>>('/communications/whatsapp', { studentId, message })
    ),

  bulkWhatsApp: (payload: {
    audience: 'all_parents' | 'class_parents' | 'absent_today' | 'fee_defaulters' | 'specific_student';
    className?: string;
    section?: string;
    studentIds?: string[];
    message: string;
    topic?: BroadcastTopic;
    useTemplate?: boolean;
  }) =>
    handle(
      apiClient.post<ApiResponse<BulkWhatsAppResult>>(
        '/communications/bulk-whatsapp',
        payload,
      ),
    ),

  bulkCall: (payload: {
    audience: 'all_parents' | 'class_parents' | 'absent_today' | 'fee_defaulters' | 'specific_student';
    className?: string;
    section?: string;
    studentIds?: string[];
    script: string;
    voiceUrl?: string;
    voiceId?: string;
  }) =>
    handle(
      apiClient.post<ApiResponse<{ jobId: string; totalRecipients: number; provider: string }>>(
        '/communications/bulk-call',
        payload,
      ),
    ),

  getFeeDefaulters: () =>
    handle(
      apiClient.get<
        ApiResponse<{
          defaulters: Array<{
            studentId: string;
            studentName: string;
            className: string;
            section: string;
            parentName: string;
            parentPhone: string;
            totalDue: number;
          }>;
        }>
      >('/communications/fee-defaulters'),
    ),

  getAbsentToday: () =>
    handle(
      apiClient.get<
        ApiResponse<{
          date: string;
          absentStudents: Array<{
            studentId: string;
            studentName: string;
            className: string;
            section: string;
            parentName: string;
            parentPhone: string;
          }>;
        }>
      >('/communications/absent-today'),
    ),

  getCredits: () =>
    handle(
      apiClient.get<
        ApiResponse<{
          elevenLabs: {
            configured: boolean;
            tier?: string;
            characterCount?: number;
            characterLimit?: number;
            remainingCharacters?: number;
            estimatedMinutesLeft?: number;
          };
          providers: {
            n8n: boolean;
            whatsappCloud: boolean;
            vapi: boolean;
            exotel: boolean;
            retell: boolean;
          };
          usage: {
            voiceBroadcasts: number;
            whatsappBroadcasts: number;
          };
        }>
      >('/communications/credits'),
    ),

  getBroadcastTopics: () =>
    handle(apiClient.get<ApiResponse<{ topics: BroadcastTopicPlan[]; templates: Array<{ name: string; notificationType: string; label: string; approved: boolean }> }>>('/communications/broadcast-topics')),

  getCallReport: (params: { from?: string; to?: string; outcome?: CallOutcome }) =>
    handle(apiClient.get<ApiResponse<CallReport>>('/communications/call-report', { params })),

  getBroadcastJobs: () =>
    handle(
      apiClient.get<
        ApiResponse<{
          jobs: Array<{
            _id: string;
            type: string;
            provider: string;
            status: string;
            payload: Record<string, unknown>;
            createdAt: string;
          }>;
        }>
      >('/communications/broadcast-jobs'),
    ),

  getProactiveInsights: () =>
    handle(
      apiClient.get<
        ApiResponse<{
          insights: Array<{
            id: string;
            severity: 'urgent' | 'info';
            title: string;
            message: string;
            allowedRoles: string[];
            suggestedActions: Array<{
              id: string;
              label: string;
              channel?: 'whatsapp' | 'call' | 'navigate';
              path?: string;
            }>;
            items?: Array<{ label: string; meta: string }>;
          }>;
        }>
      >('/principal-assistant/proactive-insights'),
    ),
};
