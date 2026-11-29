import { apiClient, extractErrorMessage } from '@/services/api';
import type {
  AcademicPlan,
  GenerateAcademicPlanPayload,
  AcademicPlanGenerationResult,
  SetPlanDayStatusPayload,
  SetPlanDaysStatusPayload,
  AcademicPlanChecklistItem,
  EditPlanDayPayload,
  AddPlanDayPayload,
  SetMonthlyRowPayload,
  MovePlanDayPayload,
  AcademicPlanPrincipalOverviewEntry,
  SyllabusChapter,
  ChapterDifficulty,
  ChapterPriority,
  PlanAlert,
} from '@schoolos/types';

const BASE = '/academic-plan';

export interface PlanTarget {
  class: string;
  section?: string;
  subject: string;
}

export interface ChapterSizingPayload {
  estimatedPeriods?: number;
  difficulty?: ChapterDifficulty;
  priority?: ChapterPriority;
  revisionWeight?: number;
}

export interface SyllabusDeadline {
  _id: string;
  class: string;
  subject: string; // '' = every subject of the class
  finishBy: string; // YYYY-MM-DD
  note?: string;
  setByName: string;
}

export interface ReflowResult {
  class: string;
  section?: string;
  subject: string;
  ok: boolean;
  shortBy?: number;
  error?: string;
}

export const academicPlanApi = {
  listDeadlines: async (): Promise<SyllabusDeadline[]> => {
    try {
      const res = await apiClient.get<{ data: SyllabusDeadline[] }>(`${BASE}/deadlines`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  setDeadline: async (payload: { class: string; subject?: string; finishBy: string; note?: string }): Promise<{ deadline: SyllabusDeadline; reflowed: ReflowResult[] }> => {
    try {
      const res = await apiClient.put<{ data: { deadline: SyllabusDeadline; reflowed: ReflowResult[] } }>(`${BASE}/deadlines`, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  removeDeadline: async (id: string): Promise<{ reflowed: ReflowResult[] }> => {
    try {
      const res = await apiClient.delete<{ data: { reflowed: ReflowResult[] } }>(`${BASE}/deadlines/${id}`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  generate: async (payload: GenerateAcademicPlanPayload): Promise<AcademicPlanGenerationResult> => {
    try {
      const res = await apiClient.post<{ data: AcademicPlanGenerationResult }>(`${BASE}/generate`, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  getMine: async (target: PlanTarget): Promise<AcademicPlan | null> => {
    try {
      const res = await apiClient.get<{ data: AcademicPlan | null }>(`${BASE}/mine`, {
        params: { class: target.class, section: target.section, subject: target.subject },
      });
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  setDayStatus: async (planId: string, payload: SetPlanDayStatusPayload): Promise<AcademicPlan> => {
    try {
      const res = await apiClient.patch<{ data: AcademicPlan }>(`${BASE}/${planId}/days`, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  setDaysStatus: async (planId: string, payload: SetPlanDaysStatusPayload): Promise<AcademicPlan> => {
    try {
      const res = await apiClient.patch<{ data: AcademicPlan }>(`${BASE}/${planId}/days/bulk`, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  getMyChecklist: async (from: string, to: string): Promise<AcademicPlanChecklistItem[]> => {
    try {
      const res = await apiClient.get<{ data: AcademicPlanChecklistItem[] }>(`${BASE}/mine/checklist`, { params: { from, to } });
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  editDay: async (planId: string, payload: EditPlanDayPayload): Promise<AcademicPlan> => {
    try {
      const res = await apiClient.patch<{ data: AcademicPlan }>(`${BASE}/${planId}/days/edit`, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  addDay: async (planId: string, payload: AddPlanDayPayload): Promise<AcademicPlan> => {
    try {
      const res = await apiClient.post<{ data: AcademicPlan }>(`${BASE}/${planId}/days/add`, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  setMonthlyRow: async (planId: string, payload: SetMonthlyRowPayload): Promise<AcademicPlan> => {
    try {
      const res = await apiClient.patch<{ data: AcademicPlan }>(`${BASE}/${planId}/monthly`, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  moveDay: async (planId: string, payload: MovePlanDayPayload): Promise<AcademicPlan> => {
    try {
      const res = await apiClient.patch<{ data: AcademicPlan }>(`${BASE}/${planId}/days/move`, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  // ── Principal (read-only) ────────────────────────────────────────────────

  getPrincipalOverview: async (): Promise<AcademicPlanPrincipalOverviewEntry[]> => {
    try {
      const res = await apiClient.get<{ data: AcademicPlanPrincipalOverviewEntry[] }>(`${BASE}/principal/overview`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  getForTeacher: async (teacherId: string, target: PlanTarget): Promise<AcademicPlan> => {
    try {
      const res = await apiClient.get<{ data: AcademicPlan }>(`${BASE}/principal/${teacherId}`, {
        params: { class: target.class, section: target.section, subject: target.subject },
      });
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  // ── Coordinator (syllabus sizing) ─────────────────────────────────────────

  updateChapterSizing: async (chapterId: string, payload: ChapterSizingPayload): Promise<SyllabusChapter> => {
    try {
      const res = await apiClient.patch<{ data: SyllabusChapter }>(`${BASE}/chapters/${chapterId}/sizing`, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  // ── Plan Alerts (automation) ──────────────────────────────────────────────

  listAlerts: async (): Promise<PlanAlert[]> => {
    try {
      const res = await apiClient.get<{ data: PlanAlert[] }>(`${BASE}/alerts`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  resolveAlert: async (alertId: string): Promise<PlanAlert> => {
    try {
      const res = await apiClient.patch<{ data: PlanAlert }>(`${BASE}/alerts/${alertId}/resolve`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },
};
