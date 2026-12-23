import type { GeoCheckInPayload } from '@schoolos/types';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { staffAttendanceApi } from '../api/staff-attendance.api';
import type { ScanQrPayload, ManualMarkPayload } from '@schoolos/types';

export const staffAttendanceKeys = {
  all:      ['staff-attendance'] as const,
  today:    () => [...staffAttendanceKeys.all, 'today'] as const,
  employee: (employeeId: string, opts?: { from?: string; to?: string }) =>
    [...staffAttendanceKeys.all, 'employee', employeeId, opts ?? {}] as const,
};

export const useTodayStaffAttendance = () =>
  useQuery({
    queryKey: staffAttendanceKeys.today(),
    queryFn:  () => staffAttendanceApi.today(),
    refetchInterval: 30_000,
  });

export const useMyAttendanceToday = (opts: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: [...staffAttendanceKeys.all, 'me-today'] as const,
    queryFn:  () => staffAttendanceApi.selfToday(),
    enabled:  opts.enabled ?? true,
    retry:    false,
  });

export const useAssignShift = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ employeeId, shiftKey }: { employeeId: string; shiftKey: string | null }) =>
      staffAttendanceApi.assignShift(employeeId, shiftKey),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...staffAttendanceKeys.all, 'presence'] }),
  });
};

/** Principal dashboard: every active employee as a green / yellow / red dot. */
export const useStaffPresence = () =>
  useQuery({
    queryKey: [...staffAttendanceKeys.all, 'presence'] as const,
    queryFn:  () => staffAttendanceApi.presence(),
    // Live board: poll every 15 s while the tab is visible. A hidden tab
    // stops polling (one request per open tab every 15 s adds up across a
    // school) and catches up instantly on focus.
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
    placeholderData: (prev) => prev,
  });

export const useSelfPunch = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (location?: GeoCheckInPayload) => staffAttendanceApi.selfPunch(location),
    onSuccess: () => qc.invalidateQueries({ queryKey: staffAttendanceKeys.all }),
  });
};

export const useEmployeeAttendanceHistory = (employeeId: string, opts: { from?: string; to?: string } = {}) =>
  useQuery({
    queryKey: staffAttendanceKeys.employee(employeeId, opts),
    queryFn:  () => staffAttendanceApi.forEmployee(employeeId, opts),
    enabled:  Boolean(employeeId),
  });

export const useScanQr = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ScanQrPayload) => staffAttendanceApi.scan(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: staffAttendanceKeys.today() }),
  });
};

export const useMarkAttendanceManual = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ManualMarkPayload) => staffAttendanceApi.markManual(payload),
    // Today's list, the live presence board and the monthly register all change.
    onSuccess: () => qc.invalidateQueries({ queryKey: staffAttendanceKeys.all }),
  });
};
