import { apiClient, extractErrorMessage } from '@/services/api';

const BASE = '/weak-students';

export interface WeakTarget { class: string; section: string; subject: string }

export interface WeakStudentRow {
  studentId: string;
  name: string;
  rollNumber?: string;
  currentPercent: number | null;
  percentAtFlag: number | null;
  markedBy?: string;
}

export interface WeakSuggestionRow {
  studentId: string;
  name: string;
  rollNumber?: string;
  percent: number;
  examsCounted: number;
}

export interface WeakView {
  cutoffPercent: number;
  rosterSize: number;
  weak: WeakStudentRow[];
  suggestions: WeakSuggestionRow[];
}

export interface WeakOverviewStudent {
  studentId: string;
  name: string;
  class: string;
  section: string;
  rollNumber?: string;
  subjects: { subject: string; markedByName?: string; markedAt?: string; percentAtFlag?: number }[];
}

export interface WeakOverview {
  cutoffPercent: number;
  totalStudents: number;
  totalFlags: number;
  students: WeakOverviewStudent[];
}

export const weakStudentsApi = {
  getOverview: async (): Promise<WeakOverview> => {
    try {
      const res = await apiClient.get<{ data: WeakOverview }>(`${BASE}/overview`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  getCutoff: async (): Promise<{ cutoffPercent: number }> => {
    try {
      const res = await apiClient.get<{ data: { cutoffPercent: number } }>(`${BASE}/cutoff`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  setCutoff: async (cutoffPercent: number): Promise<{ cutoffPercent: number }> => {
    try {
      const res = await apiClient.put<{ data: { cutoffPercent: number } }>(`${BASE}/cutoff`, { cutoffPercent });
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  get: async (t: WeakTarget): Promise<WeakView> => {
    try {
      const res = await apiClient.get<{ data: WeakView }>(BASE, { params: t });
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  setStatus: async (t: WeakTarget & { studentId: string; status: 'weak' | 'not_weak' }) => {
    try {
      const res = await apiClient.put<{ data: { studentId: string; status: string } }>(`${BASE}/status`, t);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },
};
