import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { schoolSettingsApi } from '../api/school-settings.api';
import type { AttendanceRules, SchoolGeofence, StaffShift, PayrollConfig, BehaviorWindow, AttendanceEditPolicy, UpdateAcademicYearPayload } from '@schoolos/types';

export const schoolSettingsKeys = {
  all: ['school-settings'] as const,
};

export const useSchoolSettings = () =>
  useQuery({
    queryKey: schoolSettingsKeys.all,
    queryFn: schoolSettingsApi.getSettings,
    staleTime: 5 * 60_000,
  });

export const useUploadSchoolLogo = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => schoolSettingsApi.uploadLogo(file),
    onSuccess: (data) => qc.setQueryData(schoolSettingsKeys.all, data),
  });
};

export const useRemoveSchoolLogo = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => schoolSettingsApi.removeLogo(),
    onSuccess: (data) => qc.setQueryData(schoolSettingsKeys.all, data),
  });
};

export const useUpdateAttendanceRules = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AttendanceRules) => schoolSettingsApi.updateAttendanceRules(payload),
    onSuccess: (data) => qc.setQueryData(schoolSettingsKeys.all, data),
  });
};

export const useUpdateGeofence = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: SchoolGeofence) => schoolSettingsApi.updateGeofence(payload),
    onSuccess: (data) => qc.setQueryData(schoolSettingsKeys.all, data),
  });
};

export const useUpdateStaffShifts = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (shifts: StaffShift[]) => schoolSettingsApi.updateStaffShifts(shifts),
    onSuccess: (data) => {
      qc.setQueryData(schoolSettingsKeys.all, data);
      void qc.invalidateQueries({ queryKey: ['staff-attendance'] });
    },
  });
};

export const useUpdatePayrollConfig = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: PayrollConfig) => schoolSettingsApi.updatePayrollConfig(payload),
    onSuccess: (data) => qc.setQueryData(schoolSettingsKeys.all, data),
  });
};

export const useUpdateBehaviorWindow = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: BehaviorWindow) => schoolSettingsApi.updateBehaviorWindow(payload),
    onSuccess: (data) => qc.setQueryData(schoolSettingsKeys.all, data),
  });
};

export const useUpdateAttendanceEditPolicy = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AttendanceEditPolicy) => schoolSettingsApi.updateAttendanceEditPolicy(payload),
    onSuccess: (data) => qc.setQueryData(schoolSettingsKeys.all, data),
  });
};

export const useUpdateSchoolName = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (schoolName: string) => schoolSettingsApi.updateSchoolName(schoolName),
    onSuccess: (data) => qc.setQueryData(schoolSettingsKeys.all, data),
  });
};

export const useUpdateAcademicYear = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateAcademicYearPayload) => schoolSettingsApi.updateAcademicYear(payload),
    onSuccess: (data) => qc.setQueryData(schoolSettingsKeys.all, data),
  });
};
