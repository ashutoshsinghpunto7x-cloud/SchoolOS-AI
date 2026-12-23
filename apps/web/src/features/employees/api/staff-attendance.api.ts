import { apiClient, extractErrorMessage } from '@/services/api';
import type {
  ApiResponse,
  ScanQrPayload,
  ManualMarkPayload,
  StaffAttendanceScanResult,
  StaffAttendanceRecord,
  GeoCheckInPayload,
  GeoCheckInResult,
  StaffPresenceBoard,
} from '@schoolos/types';

const BASE = '/attendance-qr';

export const staffAttendanceApi = {
  async scan(payload: ScanQrPayload): Promise<StaffAttendanceScanResult> {
    try {
      const res = await apiClient.post<ApiResponse<StaffAttendanceScanResult>>(`${BASE}/scan`, payload);
      return res.data.data!;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  async markManual(payload: ManualMarkPayload): Promise<StaffAttendanceScanResult> {
    try {
      const res = await apiClient.post<ApiResponse<StaffAttendanceScanResult>>(`${BASE}/manual`, payload);
      return res.data.data!;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  /** Check In / Check Out. Pass the device location while the school geofence is on — the server requires it then. */
  async selfPunch(location?: GeoCheckInPayload): Promise<StaffAttendanceScanResult> {
    try {
      const res = await apiClient.post<ApiResponse<StaffAttendanceScanResult>>(`${BASE}/me/punch`, location ?? {});
      return res.data.data!;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  async geoCheckIn(payload: GeoCheckInPayload): Promise<GeoCheckInResult> {
    try {
      const res = await apiClient.post<ApiResponse<GeoCheckInResult>>(`${BASE}/me/geo-checkin`, payload);
      return res.data.data!;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  async assignShift(employeeId: string, shiftKey: string | null): Promise<{ employeeId: string; shiftKey: string | null }> {
    try {
      const res = await apiClient.patch<ApiResponse<{ employeeId: string; shiftKey: string | null }>>(
        `${BASE}/employee/${encodeURIComponent(employeeId)}/shift`, { shiftKey },
      );
      return res.data.data!;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  async presence(): Promise<StaffPresenceBoard> {
    try {
      const res = await apiClient.get<ApiResponse<StaffPresenceBoard>>(`${BASE}/presence`);
      return res.data.data!;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  async selfToday(): Promise<StaffAttendanceRecord | null> {
    try {
      const res = await apiClient.get<ApiResponse<StaffAttendanceRecord | null>>(`${BASE}/me/today`);
      return res.data.data ?? null;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  async today():Promise<StaffAttendanceRecord[]> {
    try {
      const res = await apiClient.get<ApiResponse<StaffAttendanceRecord[]>>(`${BASE}/today`);
      return res.data.data!;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  async forEmployee(employeeId: string, opts: { from?: string; to?: string } = {}): Promise<StaffAttendanceRecord[]> {
    try {
      const res = await apiClient.get<ApiResponse<StaffAttendanceRecord[]>>(`${BASE}/employee/${employeeId}`, { params: opts });
      return res.data.data!;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },
};
