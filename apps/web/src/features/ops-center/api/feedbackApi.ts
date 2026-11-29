import { apiClient } from '@/services/api';

export type FeedbackStatus = 'new' | 'in_progress' | 'resolved';
export type FeedbackCategory = 'issue' | 'suggestion' | 'other';

export interface OpsFeedback {
  _id: string;
  schoolId: string;
  schoolName: string;
  userName: string;
  role: string;
  category: FeedbackCategory;
  message: string;
  page?: string;
  viaVoice: boolean;
  status: FeedbackStatus;
  opsNote?: string;
  reply?: string;
  repliedAt?: string;
  repliedBy?: string;
  createdAt: string;
}

export interface OpsFeedbackList {
  data: OpsFeedback[];
  newCount: number;
  meta: { page: number; limit: number; total: number };
}

export const opsFeedbackApi = {
  async list(params: { status?: FeedbackStatus; category?: FeedbackCategory; page?: number }): Promise<OpsFeedbackList> {
    const res = await apiClient.get<OpsFeedbackList>('/ops/feedback', { params });
    return res.data;
  },
  async reply(id: string, input: { reply: string; markResolved?: boolean }): Promise<void> {
    await apiClient.post(`/ops/feedback/${id}/reply`, input);
  },
  async update(id: string, input: { status?: FeedbackStatus; opsNote?: string }): Promise<void> {
    await apiClient.patch(`/ops/feedback/${id}`, input);
  },
};
