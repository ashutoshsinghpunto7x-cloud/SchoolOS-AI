import { useCallback, useSyncExternalStore } from 'react';
import { apiClient, extractErrorMessage } from '@/services/api';
import type {
  ParentPersonalityBundle,
  PersonalityClassBundle,
  PersonalityEvaluation,
  PersonalityProfile,
  SavePersonalityEvaluationPayload,
  SavePersonalityParentSummary,
  SubmitTeacherFeedbackPayload,
  TeacherFeedbackStatus,
  TeacherFeedbackSummary,
} from '@schoolos/types';

// ── API ───────────────────────────────────────────────────────────────────────

async function call<T>(p: Promise<{ data: { data: T } }>): Promise<T> {
  try { return (await p).data.data; } catch (err) { throw new Error(extractErrorMessage(err)); }
}

export const personalityApi = {
  getClass: (cls: string, section: string) =>
    call<PersonalityClassBundle>(apiClient.get(`/personality-evaluations/class/${encodeURIComponent(cls)}/${encodeURIComponent(section)}`)),
  getStudentHistory: (studentId: string) =>
    call<PersonalityEvaluation[]>(apiClient.get(`/personality-evaluations/student/${studentId}`)),
  getProfile: (studentId: string) =>
    call<PersonalityProfile | null>(apiClient.get(`/personality-evaluations/student/${studentId}/profile`)),
  save: (studentId: string, payload: SavePersonalityEvaluationPayload) =>
    call<PersonalityEvaluation>(apiClient.put(`/personality-evaluations/student/${studentId}`, payload)),
  draftParentSummary: (studentId: string) =>
    call<SavePersonalityParentSummary>(apiClient.post(`/personality-evaluations/student/${studentId}/parent-summary/draft`)),
  saveParentSummary: (studentId: string, note: SavePersonalityParentSummary) =>
    call<unknown>(apiClient.put(`/personality-evaluations/student/${studentId}/parent-summary`, note)),
  getForParent: (childId: string) =>
    call<ParentPersonalityBundle>(apiClient.get('/parent-workspace/personality', { params: { childId } })),
};

export const teacherFeedbackApi = {
  status: (childId: string) =>
    call<TeacherFeedbackStatus>(apiClient.get('/teacher-feedback/status', { params: { childId } })),
  submit: (payload: SubmitTeacherFeedbackPayload) =>
    call<TeacherFeedbackStatus>(apiClient.post('/teacher-feedback', payload)),
  summary: (year?: string) =>
    call<TeacherFeedbackSummary>(apiClient.get('/teacher-feedback/summary', { params: { year } })),
};

// ── Language (Hindi first, English on tap) ───────────────────────────────────

export type PersonalityLang = 'hi' | 'en';
const LANG_KEY = 'personality-lang-v1';
const langListeners = new Set<() => void>();

function readLang(): PersonalityLang {
  try { return window.localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'hi'; } catch { return 'hi'; }
}

export function usePersonalityLang(): [PersonalityLang, (l: PersonalityLang) => void] {
  const lang = useSyncExternalStore(
    (cb) => { langListeners.add(cb); return () => { langListeners.delete(cb); }; },
    readLang,
    () => 'hi' as PersonalityLang,
  );
  const set = useCallback((l: PersonalityLang) => {
    try { window.localStorage.setItem(LANG_KEY, l); } catch { /* blocked storage — just won't persist */ }
    langListeners.forEach((f) => f());
  }, []);
  return [lang, set];
}

export const firstName = (full: string) => full.trim().split(/\s+/)[0] ?? full;
export const fillName = (text: string, name: string) => text.replace(/\{n\}/g, name);
