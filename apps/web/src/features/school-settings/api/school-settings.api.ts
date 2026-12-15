import { apiClient, extractErrorMessage } from '@/services/api';
import type { ApiResponse, SchoolSettings, SchoolGeofence, StaffShift, AttendanceRules, PayrollConfig, BehaviorWindow, AttendanceEditPolicy, UpdateAcademicYearPayload } from '@schoolos/types';

export const schoolSettingsApi = {
  async getSettings(): Promise<SchoolSettings> {
    try {
      const res = await apiClient.get<ApiResponse<SchoolSettings>>('/school-settings');
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async uploadLogo(file: File): Promise<SchoolSettings> {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiClient.post<ApiResponse<SchoolSettings>>('/school-settings/logo', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async removeLogo(): Promise<SchoolSettings> {
    try {
      const res = await apiClient.delete<ApiResponse<SchoolSettings>>('/school-settings/logo');
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async updateAttendanceRules(payload: AttendanceRules): Promise<SchoolSettings> {
    try {
      const res = await apiClient.patch<ApiResponse<SchoolSettings>>('/school-settings/attendance-rules', payload);
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async updateGeofence(payload: SchoolGeofence): Promise<SchoolSettings> {
    try {
      const res = await apiClient.patch<ApiResponse<SchoolSettings>>('/school-settings/geofence', payload);
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async updateStaffShifts(shifts: StaffShift[]): Promise<SchoolSettings> {
    try {
      const res = await apiClient.patch<ApiResponse<SchoolSettings>>('/school-settings/staff-shifts', { shifts });
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async updatePayrollConfig(payload: PayrollConfig): Promise<SchoolSettings> {
    try {
      const res = await apiClient.patch<ApiResponse<SchoolSettings>>('/school-settings/payroll-config', payload);
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async updateBehaviorWindow(payload: BehaviorWindow): Promise<SchoolSettings> {
    try {
      const res = await apiClient.patch<ApiResponse<SchoolSettings>>('/school-settings/behavior-window', payload);
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async updateAttendanceEditPolicy(payload: AttendanceEditPolicy): Promise<SchoolSettings> {
    try {
      const res = await apiClient.patch<ApiResponse<SchoolSettings>>('/school-settings/attendance-edit-policy', payload);
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async updateSchoolName(schoolName: string): Promise<SchoolSettings> {
    try {
      const res = await apiClient.patch<ApiResponse<SchoolSettings>>('/school-settings/name', { schoolName });
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async updateAcademicYear(payload: UpdateAcademicYearPayload): Promise<SchoolSettings> {
    try {
      const res = await apiClient.patch<ApiResponse<SchoolSettings>>('/school-settings/academic-year', payload);
      return res.data.data!;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },
};
