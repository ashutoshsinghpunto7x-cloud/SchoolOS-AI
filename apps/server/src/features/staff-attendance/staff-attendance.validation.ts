import { z } from 'zod';

export const scanQrSchema = z.object({
  token: z.string({ required_error: 'QR token is required' }).min(1),
  device: z.string().max(100).optional(),
});

export const employeeHistoryQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

export const registerQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Must be YYYY-MM').optional(),
});

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm (24-hour)');

/**
 * The principal's fallback when a phone is missing or location fails: mark
 * anyone, with the real arrival / leaving time (IST) and why it was manual.
 */
export const manualMarkSchema = z.object({
  employeeId: z.string({ required_error: 'employeeId is required' }).min(1),
  status: z.enum(['present', 'late', 'half_day', 'absent'], { required_error: 'status is required' }),
  checkInTime: clock.optional(),
  checkOutTime: clock.optional(),
  reason: z.string().trim().max(200).optional(),
}).refine((v) => !(v.checkInTime && v.checkOutTime) || v.checkOutTime > v.checkInTime, {
  message: 'Leaving time must be after arrival time', path: ['checkOutTime'],
}).refine((v) => v.status !== 'absent' || (!v.checkInTime && !v.checkOutTime), {
  message: 'An absent mark has no arrival or leaving time', path: ['status'],
});

export const geoCheckInSchema = z.object({
  latitude: z.number({ required_error: 'latitude is required' }).min(-90).max(90),
  longitude: z.number({ required_error: 'longitude is required' }).min(-180).max(180),
  accuracy: z.number({ required_error: 'accuracy is required' }).min(0).max(100_000),
});

/** Check In / Check Out button: the device location is optional, but required while the school geofence is on. */
export const selfPunchSchema = geoCheckInSchema.partial().default({});

export const assignShiftSchema = z.object({
  shiftKey: z.string().trim().min(1).max(40).nullable(),
});

export type GeoCheckInInput        = z.infer<typeof geoCheckInSchema>;
export type ScanQrInput            = z.infer<typeof scanQrSchema>;
export type EmployeeHistoryQuery   = z.infer<typeof employeeHistoryQuerySchema>;
export type ManualMarkInput        = z.infer<typeof manualMarkSchema>;
