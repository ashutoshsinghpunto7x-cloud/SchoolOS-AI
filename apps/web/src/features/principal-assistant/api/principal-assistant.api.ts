import { apiClient } from '@/services/api';
import { AssistantError, faultOf } from '../lib/plainError';
import type { ApiResponse } from '@schoolos/types';
import type { AcademicsBundle } from '@/features/parent-workspace/types';

/** A student's results as parents see them, plus the way to the full printed card. */
export interface ReportCardView {
  academics: AcademicsBundle;
  rollNumber?: string;
  detailPath?: string;
}

export interface PreviewField {
  key: string;
  label: string;
  value: unknown;
  /** `choice`: one of `options`, picked by tapping. */
  type: 'text' | 'date' | 'time' | 'multiselect' | 'textarea' | 'choice';
  editable: boolean;
  options?: { value: string; label: string }[];
}

export interface ActionPreview {
  title: string;
  fields: PreviewField[];
  warnings?: string[];
  /** Why it cannot be confirmed yet (also the first of the warnings). */
  blocked?: string;
  /** Fingerprint of this card; the server refuses to save if the records have changed since. */
  stamp?: string;
}

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** `lang` is the language the person used, which the reply is written in. */
export type ChatReply = { lang?: 'en' | 'hi' } & (
  | { type: 'text'; reply: string; quickReplies?: string[]; reportCard?: ReportCardView }
  | { type: 'navigate'; reply: string; path: string; label: string }
  | { type: 'substitution_plan'; reply: string; date: string }
  | { type: 'action_preview'; actionId: string; params: Record<string, unknown>; preview: ActionPreview }
);

export interface ActionPreviewResponse {
  actionId: string;
  params: Record<string, unknown>;
  preview: ActionPreview;
}

export interface ActionExecuteResponse {
  actionId: string;
  summary: string;
  notifiedCount?: number;
}

export const principalAssistantApi = {
  async sendMessage(message: string, history?: ChatHistoryTurn[], signal?: AbortSignal, cardWaiting?: boolean): Promise<ChatReply> {
    const ask = () => apiClient.post<ApiResponse<ChatReply>>('/principal-assistant/chat', { message: message.slice(0, 1000), history, cardWaiting }, { signal });
    try {
      // Asking changes nothing, so a dropped connection or a restarting server is worth one more try.
      const res = await ask().catch(async (err) => {
        const status = (err as { response?: { status?: number } }).response?.status ?? 0;
        if (signal?.aborted || !(faultOf(err) === 'offline' || [502, 503, 504].includes(status))) throw err;
        await new Promise((r) => setTimeout(r, 1500));
        if (signal?.aborted) throw err;
        return ask();
      });
      return res.data.data!;
    } catch (err) {
      throw new AssistantError(err);
    }
  },

  /** Makes the server forget the student / class / teacher it was keeping for follow-ups. */
  async resetConversation(): Promise<void> {
    try {
      await apiClient.post('/principal-assistant/reset');
    } catch (err) {
      throw new AssistantError(err);
    }
  },

  /** Downloads an assistant answer as a PDF or Excel file. */
  async exportAnswer(title: string, text: string, format: 'pdf' | 'xlsx'): Promise<void> {
    try {
      const res = await apiClient.post('/principal-assistant/export', { title, text, format }, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${title.replace(/[^a-z0-9]+/gi, '_').slice(0, 40) || 'answer'}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      throw new AssistantError(err);
    }
  },

  async previewAction(actionId: string, params: Record<string, unknown>): Promise<ActionPreviewResponse> {
    try {
      const res = await apiClient.post<ApiResponse<ActionPreviewResponse>>('/principal-assistant/action/preview', {
        actionId,
        params,
      });
      return res.data.data!;
    } catch (err) {
      throw new AssistantError(err);
    }
  },

  /** `requestId` belongs to one card: sending it again never does the work twice. */
  async executeAction(actionId: string, params: Record<string, unknown>, requestId: string, stamp?: string): Promise<ActionExecuteResponse> {
    try {
      const res = await apiClient.post<ApiResponse<ActionExecuteResponse>>('/principal-assistant/action/execute', {
        actionId,
        params,
        requestId,
        stamp,
        confirmed: true,
      });
      return res.data.data!;
    } catch (err) {
      throw new AssistantError(err);
    }
  },
};
