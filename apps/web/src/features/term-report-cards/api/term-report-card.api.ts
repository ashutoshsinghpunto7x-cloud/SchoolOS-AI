import { apiClient, extractErrorMessage } from '@/services/api';
import type {
  TermReportCard,
  TermReportCardRoster,
  TermReportCardVerification,
  GenerateTermReportCardPayload,
  UpdateTermReportCardPayload,
  UpdateTermReportCardSkillsPayload,
} from '@schoolos/types';

const BASE = '/term-report-cards';

export const termReportCardApi = {
  generate: async (payload: GenerateTermReportCardPayload): Promise<TermReportCard> => {
    try {
      const res = await apiClient.post<{ data: TermReportCard }>(`${BASE}/generate`, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  getById: async (id: string): Promise<TermReportCard> => {
    try {
      const res = await apiClient.get<{ data: TermReportCard }>(`${BASE}/${id}`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  getByStudentYear: async (studentId: string, academicYear: string): Promise<TermReportCard | null> => {
    try {
      const res = await apiClient.get<{ data: TermReportCard | null }>(`${BASE}/by-student/${studentId}/year/${academicYear}`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  getRoster: async (cls: string, section: string, academicYear: string): Promise<TermReportCardRoster> => {
    try {
      const res = await apiClient.get<{ data: TermReportCardRoster }>(`${BASE}/roster`, { params: { class: cls, section, academicYear } });
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  update: async (id: string, payload: UpdateTermReportCardPayload): Promise<TermReportCard> => {
    try {
      const res = await apiClient.patch<{ data: TermReportCard }>(`${BASE}/${id}`, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  updateSkills: async (id: string, payload: UpdateTermReportCardSkillsPayload): Promise<TermReportCard> => {
    try {
      const res = await apiClient.patch<{ data: TermReportCard }>(`${BASE}/${id}/skills`, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  publish: async (id: string, body: { acknowledgeWarnings?: boolean; reason?: string } = {}): Promise<TermReportCard> => {
    try {
      const res = await apiClient.post<{ data: TermReportCard }>(`${BASE}/${id}/publish`, body);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  generateClass: async (body: { class: string; section: string; academicYear: string }): Promise<{ generated: number; skippedPublished: number; withWarnings: number; failed: Array<{ studentId: string; fullName: string; error: string }> }> => {
    try {
      const res = await apiClient.post(`${BASE}/generate-class`, body, { timeout: 180_000 });
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  publishClass: async (body: { class: string; section: string; academicYear: string; acknowledgeWarnings?: boolean; reason?: string }): Promise<{ published: number; skipped: Array<{ studentId: string; reason: string }> }> => {
    try {
      const res = await apiClient.post(`${BASE}/publish-class`, body, { timeout: 120_000 });
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  /** A published card is locked; this takes it back to draft (audited). */
  reopen: async (id: string, reason: string): Promise<TermReportCard> => {
    try {
      const res = await apiClient.post<{ data: TermReportCard }>(`${BASE}/${id}/reopen`, { reason });
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  getQrImage: async (id: string): Promise<{ dataUri: string; verifyUrl: string }> => {
    try {
      const res = await apiClient.get<{ data: { dataUri: string; verifyUrl: string } }>(`${BASE}/${id}/qr`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  verify: async (token: string): Promise<TermReportCardVerification> => {
    try {
      const res = await apiClient.get<{ data: TermReportCardVerification }>(`${BASE}/verify/${token}`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },
};
