import {
  PERSONALITY_DOMAINS,
  personalityQuestionsForCycle,
  type PersonalityDomain,
  type PersonalityScore,
} from '@schoolos/types';
import { apiClient, extractErrorMessage } from '@/services/api';
import type {
  ParentPersonalityBundle,
  PersonalityClassBundle,
  PersonalityEvaluation,
  SavePersonalityEvaluationPayload,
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
  save: (studentId: string, payload: SavePersonalityEvaluationPayload) =>
    call<PersonalityEvaluation>(apiClient.put(`/personality-evaluations/student/${studentId}`, payload)),
  getForParent: (childId: string) =>
    call<ParentPersonalityBundle>(apiClient.get('/parent-workspace/personality', { params: { childId } })),
};

// ── Scoring helpers ───────────────────────────────────────────────────────────

export interface ScoreBand { label: string; color: string; darkText: boolean }

export function scoreBand(v: number): ScoreBand {
  if (v <= 2) return { label: 'Needs significant support', color: '#d1495b', darkText: false };
  if (v <= 4) return { label: 'Developing', color: '#e8873d', darkText: false };
  if (v <= 6) return { label: 'Meeting expectations', color: '#e9b949', darkText: true };
  if (v <= 8) return { label: 'Strong', color: '#4fa37f', darkText: false };
  return { label: 'Exceptional', color: '#1f7a63', darkText: false };
}

export const average = (nums: number[]): number | null =>
  nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;

export const fmt = (v: number | null | undefined): string => (v == null ? '–' : String(Math.round(v * 10) / 10));

export function overallOf(scores: PersonalityScore[]): number | null {
  return average(scores.map((s) => s.score));
}

/** Average per domain for a cycle; null where the cycle asked nothing in that domain. */
export function domainAverages(cycleKey: string, scores: PersonalityScore[]): Record<PersonalityDomain, number | null> {
  const byId = new Map(scores.map((s) => [s.questionId, s.score]));
  const qs = personalityQuestionsForCycle(cycleKey);
  const out = {} as Record<PersonalityDomain, number | null>;
  for (const d of PERSONALITY_DOMAINS) {
    out[d] = average(qs.filter((q) => q.domain === d && byId.has(q.id)).map((q) => byId.get(q.id)!));
  }
  return out;
}

export const firstName = (full: string) => full.trim().split(/\s+/)[0] ?? full;
