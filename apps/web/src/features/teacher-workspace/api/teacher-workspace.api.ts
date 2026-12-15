import { apiClient, extractErrorMessage } from '@/services/api';
import type { ApiResponse, TeacherWorkspaceData } from '@schoolos/types';

export const teacherWorkspaceApi = {
  async getMe(): Promise<TeacherWorkspaceData> {
    try {
      const res = await apiClient.get<ApiResponse<TeacherWorkspaceData>>('/teacher-workspace/me');
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  /** The only self-editable profile field. */
  async uploadMyPhoto(file: File): Promise<{ photoUrl: string | null }> {
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await apiClient.post<ApiResponse<{ photoUrl: string | null }>>('/teacher-workspace/me/photo', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async removeMyPhoto(): Promise<{ photoUrl: string | null }> {
    try {
      const res = await apiClient.delete<ApiResponse<{ photoUrl: string | null }>>('/teacher-workspace/me/photo');
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  /** Everything else is a request to the principal. */
  async requestProfileChange(payload: { fields: string[]; details: string }): Promise<{ sent: number }> {
    try {
      const res = await apiClient.post<ApiResponse<{ sent: number }>>('/teacher-workspace/me/profile-change-request', payload);
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },
};
