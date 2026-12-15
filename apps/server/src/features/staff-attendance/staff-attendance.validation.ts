import { z } from 'zod';

export const scanQrSchema = z.object({
  token: z.string({ required_error: 'QR token is required' }).min(1),
  device: z.string().max(100).optional(),
});

export const employeeHistoryQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

export const manualMarkSchema = z.object({
  employeeId: z.string({ required_error: 'employeeId is required' }).min(1),
  status: z.enum(['present', 'late', 'half_day', 'absent'], { required_error: 'status is required' }),
});

export const geoCheckInSchema = z.object({
  latitude: z.number({ required_error: 'latitude is required' }).min(-90).max(90),
  longitude: z.number({ required_error: 'longitude is required' }).min(-180).max(180),
  accuracy: z.number({ required_error: 'accuracy is required' }).min(0).max(100_000),
});

export const assignShiftSchema = z.object({
  shiftKey: z.string().trim().min(1).max(40).nullable(),
});

export type GeoCheckInInput        = z.infer<typeof geoCheckInSchema>;
export type ScanQrInput            = z.infer<typeof scanQrSchema>;
export type EmployeeHistoryQuery   = z.infer<typeof employeeHistoryQuerySchema>;
export type ManualMarkInput        = z.infer<typeof manualMarkSchema>;
