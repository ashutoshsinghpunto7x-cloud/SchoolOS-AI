import { apiClient } from '@/services/api';
import type { ApiResponse } from '@schoolos/types';

export interface AskPayload {
  message: string;
  /** The chat was just opened, so nothing said before counts. */
  fresh?: boolean;
  /** Turns this screen answered by itself since the last question sent. */
  recent?: { question: string; reply: string }[];
}

export type StaffReply = { lang: 'en' | 'hi'; screens?: { path: string; label: string }[] } & (
  | { type: 'text'; reply: string; quickReplies?: string[] }
  | { type: 'navigate'; reply: string; path: string; label: string }
);

export const staffAssistantApi = {
  async ask(payload: AskPayload, signal?: AbortSignal): Promise<StaffReply> {
    const res = await apiClient.post<ApiResponse<StaffReply>>('/assistant/ask', payload, { signal });
    return res.data.data!;
  },
};
