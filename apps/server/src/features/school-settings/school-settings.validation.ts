import { z } from 'zod';

const hhmm = z
  .string()
  .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Must be a 24-hour HH:mm time (e.g. 09:00)');

export const updateAttendanceRulesSchema = z.object({
  startTime:     hhmm,
  lateAfter:     hhmm,
  halfDayAfter:  hhmm,
  schoolEndTime: hhmm,
});

export const updateGeofenceSchema = z
  .object({
    enabled:      z.boolean(),
    latitude:     z.coerce.number().min(-90).max(90).optional(),
    longitude:    z.coerce.number().min(-180).max(180).optional(),
    radiusMeters: z.coerce.number().int().min(25, 'Radius must be at least 25 m').max(2000, 'Radius must be at most 2000 m'),
    label:        z.string().trim().max(200).optional(),
    approximate:  z.boolean().optional(),
  })
  .refine((v) => !v.enabled || (v.latitude !== undefined && v.longitude !== undefined), {
    message: "Set the school's latitude and longitude before turning on auto check-in",
    path: ['latitude'],
  })
  .refine((v) => !v.enabled || !v.approximate, {
    message: 'Confirm the exact FNIC location first: stand at the school gate and tap "Use my current location"',
    path: ['latitude'],
  });

const staffShiftSchema = z
  .object({
    key:          z.string().trim().min(1).max(40).regex(/^[a-z0-9_-]+$/, 'Shift key may use a-z, 0-9, _ and - only'),
    name:         z.string().trim().min(1, 'Shift name is required').max(60),
    startTime:    hhmm,
    lateAfter:    hhmm,
    halfDayAfter: hhmm,
    endTime:      hhmm,
  })
  .refine((s) => s.startTime <= s.lateAfter && s.lateAfter <= s.halfDayAfter && s.halfDayAfter < s.endTime, {
    message: 'Times must be in order: start ≤ late after ≤ half-day after < end',
    path: ['endTime'],
  });

export const updateStaffShiftsSchema = z.object({
  shifts: z.array(staffShiftSchema).min(1, 'Keep at least one shift').max(12)
    .refine((arr) => new Set(arr.map((s) => s.key)).size === arr.length, { message: 'Each shift needs a unique key' }),
});

export const updatePayrollConfigSchema = z.object({
  workingDaysPerMonth: z.coerce.number().int().min(1).max(31),
});

export const updateBehaviorWindowSchema = z
  .object({
    startTime: hhmm,
    endTime:   hhmm,
  })
  .refine((v) => v.startTime < v.endTime, {
    message: 'startTime must be before endTime',
    path: ['endTime'],
  });

export const updateAttendanceEditPolicySchema = z.object({
  cutoffTime: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || /^([01]\d|2[0-3]):([0-5]\d)$/.test(v), {
      message: 'Must be a 24-hour HH:mm time (e.g. 18:00), or omitted to disable the cutoff',
    }),
});

export const updateReportCardBrandingSchema = z.object({
  motto:                 z.string().trim().max(200).optional(),
  address:               z.string().trim().max(300).optional(),
  phone:                 z.string().trim().max(30).optional(),
  website:               z.string().trim().max(200).optional(),
  email:                 z.string().trim().email().optional().or(z.literal('')),
  principalName:         z.string().trim().max(100).optional(),
});

export const updateCommunicationSettingsSchema = z
  .object({
    whatsappEnabled:       z.boolean(),
    emailEnabled:          z.boolean(),
    smsEnabled:            z.boolean(),
    pushEnabled:           z.boolean(),
    attendanceAutoNotify:  z.boolean(),
    feeReminderAutoNotify: z.boolean(),
    feeReminderDayOfMonth: z.coerce.number().int().min(1).max(28).default(5),
    workingHoursStart:     hhmm,
    workingHoursEnd:       hhmm,
    dailyLimit:            z.coerce.number().int().min(1).max(100000),
    retryCount:            z.coerce.number().int().min(0).max(10),
    feeReceiptWhatsappTemplate: z.string().trim().min(1).max(200).default('fee_payment_receipt'),
  })
  .refine((v) => v.workingHoursStart < v.workingHoursEnd, {
    message: 'workingHoursStart must be before workingHoursEnd',
    path: ['workingHoursEnd'],
  });

export const updateAcademicYearSchema = z
  .object({
    academicYearStart: z.coerce.date(),
    academicYearEnd:   z.coerce.date(),
  })
  .refine((v) => v.academicYearStart < v.academicYearEnd, {
    message: 'academicYearStart must be before academicYearEnd',
    path: ['academicYearEnd'],
  });

export type UpdateAttendanceRulesInput = z.infer<typeof updateAttendanceRulesSchema>;
export const updateSchoolNameSchema = z.object({
  schoolName: z.string().trim().min(2, 'School name is required').max(120),
});

export type UpdateAcademicYearInput = z.infer<typeof updateAcademicYearSchema>;
export type UpdateGeofenceInput = z.infer<typeof updateGeofenceSchema>;
export type UpdatePayrollConfigInput   = z.infer<typeof updatePayrollConfigSchema>;
export type UpdateBehaviorWindowInput  = z.infer<typeof updateBehaviorWindowSchema>;
export type UpdateAttendanceEditPolicyInput = z.infer<typeof updateAttendanceEditPolicySchema>;
export type UpdateReportCardBrandingInput = z.infer<typeof updateReportCardBrandingSchema>;
export type UpdateCommunicationSettingsInput = z.infer<typeof updateCommunicationSettingsSchema>;
