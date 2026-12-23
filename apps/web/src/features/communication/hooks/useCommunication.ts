import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { communicationApi } from '../api/communication.api';
import { communicationEngineApi } from '../api/communication-engine.api';
import type { BroadcastTopic } from '../api/communication.api';
import type { CommStatus, CommunicationsQueryOptions, UpdateCommunicationPayload } from '@schoolos/types';

const TERMINAL: CommStatus[] = ['COMPLETED', 'DELIVERED', 'READ', 'FAILED', 'CANCELLED'];

export const communicationKeys = {
  all: ['communications'] as const,
  lists: () => [...communicationKeys.all, 'list'] as const,
  list: (opts: CommunicationsQueryOptions) => [...communicationKeys.lists(), opts] as const,
  byStudent: (id: string) => [...communicationKeys.all, 'student', id] as const,
  detail: (id: string) => [...communicationKeys.all, 'detail', id] as const,
};

// ── Queries ───────────────────────────────────────────────────────────────────

/** Global paginated list — for dashboard/history views. */
export const useCommList = (opts: CommunicationsQueryOptions = {}) =>
  useQuery({
    queryKey: communicationKeys.list(opts),
    queryFn: () => communicationApi.list(opts),
  });

export const useCommunicationList = (studentId: string | null) =>
  useQuery({
    queryKey: communicationKeys.byStudent(studentId ?? ''),
    queryFn: () => communicationApi.listByStudent(studentId!),
    enabled: Boolean(studentId),
  });

/** Polls every 2 s until the communication reaches a terminal status. */
export const useCommunicationById = (id: string | null) =>
  useQuery({
    queryKey: communicationKeys.detail(id ?? ''),
    queryFn: () => communicationApi.getById(id!),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && TERMINAL.includes(status) ? false : 2_000;
    },
  });

// ── Mutations ─────────────────────────────────────────────────────────────────

export const useInitiateCall = () =>
  useMutation({ mutationFn: (studentId: string) => communicationApi.initiateCall(studentId) });

export const useBulkWhatsApp = () =>
  useMutation({
    mutationFn: (payload: {
      audience: 'all_parents' | 'class_parents' | 'absent_today' | 'fee_defaulters' | 'specific_student';
      className?: string;
      section?: string;
      studentIds?: string[];
      message: string;
      topic?: BroadcastTopic;
      useTemplate?: boolean;
    }) => communicationApi.bulkWhatsApp(payload),
  });

export const useBulkCall = () =>
  useMutation({
    mutationFn: (payload: {
      audience: 'all_parents' | 'class_parents' | 'absent_today' | 'fee_defaulters' | 'specific_student';
      className?: string;
      section?: string;
      studentIds?: string[];
      script: string;
      voiceUrl?: string;
      voiceId?: string;
    }) => communicationApi.bulkCall(payload),
  });

export const useCreateNote = (studentId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (note: string) => communicationApi.createNote(studentId, note),
    onSuccess: () => qc.invalidateQueries({ queryKey: communicationKeys.byStudent(studentId) }),
  });
};

export const useSendWhatsApp = (studentId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (message: string) => communicationApi.sendWhatsApp(studentId, message),
    onSuccess: () => qc.invalidateQueries({ queryKey: communicationKeys.byStudent(studentId) }),
  });
};

/** Sends absent-notification WhatsApp reminders for every absentee matching
 *  date/class/section via the real Meta Cloud API notification engine. */
export const useSendAttendanceNotifications = () =>
  useMutation({
    mutationFn: (params: { date?: string; class?: string; section?: string }) =>
      communicationEngineApi.sendAttendanceNotifications(params),
  });

/** Polls a bulk-send job every 1.5s until it leaves PROCESSING, so callers can
 *  show the real sent/failed/skipped outcome instead of assuming success. */
export const useBulkSendJob = (jobId: string | null) =>
  useQuery({
    queryKey: ['communication', 'bulkSendJob', jobId ?? ''],
    queryFn: () => communicationEngineApi.getJob(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (query) => (query.state.data?.status === 'PROCESSING' ? 1_500 : false),
  });

/** Server-authoritative "has this class/section/date already been sent a
 *  reminder?" check — source of truth for locking the Send button, so the
 *  lock survives reloads, different devices/browsers, and even the teacher
 *  never having clicked send on this device at all (e.g. auto-notify fired
 *  it). See attendance-notification.service.ts#getSendStatus. */
export const useAttendanceSendStatus = (params: { date?: string; class?: string; section?: string }) =>
  useQuery({
    queryKey: ['communication', 'attendanceSendStatus', params.date ?? '', params.class ?? '', params.section ?? ''],
    queryFn: () => communicationEngineApi.getAttendanceSendStatus(params),
    enabled: Boolean(params.date && params.class && params.section),
    refetchInterval: (query) => (query.state.data?.status === 'PROCESSING' ? 1_500 : false),
  });

export const useUpdateCommunication = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateCommunicationPayload }) =>
      communicationApi.update(id, payload),
    onSuccess: (_data, { id }) => {
      qc.invalidateQueries({ queryKey: communicationKeys.detail(id) });
      qc.invalidateQueries({ queryKey: communicationKeys.lists() });
    },
  });
};
