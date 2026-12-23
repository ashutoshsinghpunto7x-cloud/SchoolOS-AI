import mongoose, { Document, Schema } from 'mongoose';

// ── Sub-document interfaces ───────────────────────────────────────────────────

/** HH:mm 24-hour strings, compared as strings against IST time-of-day
 *  (matches the convention already used in staff-attendance.service.ts). */
export interface IAttendanceRules {
  startTime: string;
  lateAfter: string;
  halfDayAfter: string;
  schoolEndTime: string;
}

/** School campus geofence for automatic staff check-in. Staff whose device
 *  reports a position within `radiusMeters` of (latitude, longitude) are
 *  checked in automatically. Disabled until an admin/principal sets the
 *  school's location in Settings. */
export interface IGeofence {
  enabled: boolean;
  latitude?: number;
  longitude?: number;
  radiusMeters: number;
  /** Human-readable place the coordinates refer to (shown in Settings). */
  label?: string;
  /** True while the coordinates are only the preset area centre, not yet
   *  confirmed on site with "Use my current location". */
  approximate?: boolean;
}

/** A named working-hours window (HH:mm, IST). Each employee follows one —
 *  by role by default (see staff-presence.ts resolveShift), or explicitly via
 *  Employee.shiftKey (e.g. an after-school sports teacher). Drives check-in
 *  status (present/late/half-day), the principal's presence dots and the
 *  auto check-in cutoff. */
export interface IStaffShift {
  key: string;
  name: string;
  startTime: string;
  lateAfter: string;
  halfDayAfter: string;
  endTime: string;
}

export interface IPayrollConfig {
  workingDaysPerMonth: number;
}

/** Daily window (HH:mm, IST) during which teachers may submit behaviour
 *  marks — same string-comparison convention as IAttendanceRules. */
export interface IBehaviorWindow {
  startTime: string;
  endTime: string;
}

/** Daily cutoff (HH:mm, IST) after which teachers can no longer edit today's
 *  attendance — undefined `cutoffTime` means no time restriction. Past dates
 *  are always view-only for teachers, independent of this setting (enforced
 *  in attendance.service.ts, not stored here). */
export interface IAttendanceEditPolicy {
  cutoffTime?: string;
}

/** Report-card / official-document branding — kept separate from the
 *  operational config above since it's edited far less often and only ever
 *  read (never used in scheduling/business logic). */
export interface IReportCardBranding {
  motto?: string;
  address?: string;
  phone?: string;
  website?: string;
  email?: string;
  principalName?: string;
  principalSignatureUrl?: string;
  schoolSealUrl?: string;
}

/** Admin-configurable knobs for the Communication & Notification Engine —
 *  channel on/off switches, auto-notify toggles, and send-safety limits.
 *  Per-notification-type/channel template text itself lives in the
 *  MessageTemplate collection (features/communication), not here. */
export interface ICommunicationSettings {
  whatsappEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  pushEnabled: boolean;
  attendanceAutoNotify: boolean;
  feeReminderAutoNotify: boolean;
  /** Day of the month (1–28) the automatic fee reminder goes out, 10:30 AM IST. */
  feeReminderDayOfMonth: number;
  /** HH:mm 24-hour, IST — outside this window, sends are queued as SKIPPED rather than fired immediately. */
  workingHoursStart: string;
  workingHoursEnd: string;
  /** Max notifications a single school may send per calendar day, across all channels. */
  dailyLimit: number;
  /** Automatic retry attempts for a failed send before it's left as FAILED. */
  retryCount: number;
  /** Meta-approved WhatsApp template name used for automatic fee-payment receipt
   *  delivery — configurable so a school can switch to a differently-named
   *  approved template later without a code change. */
  feeReceiptWhatsappTemplate: string;
}

/** Cash and bank balances the school brought forward, so the balance sheet can
 *  start from real figures instead of from zero at the first recorded entry. */
export interface IFinanceOpening {
  asOf: Date;
  cash: number;
  bank: number;
}

export interface ISchoolSettings extends Document {
  schoolId: string;
  schoolName: string;
  /** Seed/perf-test/internal tenants that share the DB but aren't a real
   *  customer school — Ops Center excludes these from its school list and
   *  aggregate counts. Defaults false for every real school. */
  isTestTenant: boolean;
  logoUrl?: string;
  /** Academic-year boundaries — principal-configurable, read by the Teacher
   *  Planner's teaching-week generation and pace tracker. Undefined until an
   *  admin/principal sets them (no planner features are usable until then). */
  academicYearStart?: Date;
  academicYearEnd?: Date;
  attendanceRules: IAttendanceRules;
  geofence: IGeofence;
  staffShifts: IStaffShift[];
  payrollConfig: IPayrollConfig;
  behaviorWindow: IBehaviorWindow;
  attendanceEditPolicy: IAttendanceEditPolicy;
  reportCardBranding: IReportCardBranding;
  communicationSettings: ICommunicationSettings;
  financeOpening?: IFinanceOpening;
  updatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

// Defaults match the values that were previously hardcoded in
// staff-attendance.service.ts, so behavior doesn't change until an admin edits them.
export const DEFAULT_ATTENDANCE_RULES: IAttendanceRules = {
  startTime: '09:00',
  lateAfter: '09:10',
  halfDayAfter: '09:30',
  schoolEndTime: '17:00',
};

export const DEFAULT_PAYROLL_CONFIG: IPayrollConfig = {
  workingDaysPerMonth: 26,
};

// School day, matching DEFAULT_ATTENDANCE_RULES.startTime/schoolEndTime, so
// behaviour marking is open whenever school is in session until an admin
// narrows it.
export const DEFAULT_BEHAVIOR_WINDOW: IBehaviorWindow = {
  startTime: '09:00',
  endTime: '15:00',
};

// WhatsApp on by default (the only channel with a real provider today); the
// others stay off until their providers are actually implemented, so enabling
// them can never silently no-op a send.
export const DEFAULT_COMMUNICATION_SETTINGS: ICommunicationSettings = {
  whatsappEnabled: true,
  emailEnabled: false,
  smsEnabled: false,
  pushEnabled: false,
  attendanceAutoNotify: false,
  feeReminderAutoNotify: false,
  feeReminderDayOfMonth: 5,
  workingHoursStart: '08:00',
  workingHoursEnd: '20:00',
  dailyLimit: 5000,
  retryCount: 3,
  feeReceiptWhatsappTemplate: 'fee_payment_receipt',
};

const attendanceRulesSchema = new Schema<IAttendanceRules>(
  {
    startTime:     { type: String, required: true, default: DEFAULT_ATTENDANCE_RULES.startTime },
    lateAfter:     { type: String, required: true, default: DEFAULT_ATTENDANCE_RULES.lateAfter },
    halfDayAfter:  { type: String, required: true, default: DEFAULT_ATTENDANCE_RULES.halfDayAfter },
    schoolEndTime: { type: String, required: true, default: DEFAULT_ATTENDANCE_RULES.schoolEndTime },
  },
  { _id: false },
);

// FNIC Triveni Nagar is the only campus. OpenStreetMap has no point for the
// school building itself, so the preset is the Triveni Nagar (226020) area
// centre and stays `approximate` + disabled until the principal confirms the
// exact spot at the gate in Settings → School Location.
export const FNIC_TRIVENI_NAGAR = {
  label: 'FNIC – Florence Nightingale Inter College, Tulsi Puram, Triveni Nagar-2, Lucknow 226020',
  latitude: 26.8870953,
  longitude: 80.9264283,
};

export const DEFAULT_GEOFENCE: IGeofence = {
  enabled: false,
  radiusMeters: 150,
  latitude: FNIC_TRIVENI_NAGAR.latitude,
  longitude: FNIC_TRIVENI_NAGAR.longitude,
  label: FNIC_TRIVENI_NAGAR.label,
  approximate: true,
};

export const DEFAULT_STAFF_SHIFTS: IStaffShift[] = [
  { key: 'teachers', name: 'Teachers',           startTime: '07:30', lateAfter: '08:00', halfDayAfter: '09:30', endTime: '15:00' },
  { key: 'sports',   name: 'After-school sports', startTime: '13:30', lateAfter: '13:45', halfDayAfter: '14:30', endTime: '18:00' },
  { key: 'guards',   name: 'Security guards',    startTime: '06:30', lateAfter: '06:45', halfDayAfter: '08:00', endTime: '20:00' },
  { key: 'helpers',  name: 'Helper staff',       startTime: '07:00', lateAfter: '07:15', halfDayAfter: '08:30', endTime: '15:30' },
  { key: 'office',   name: 'Office staff',       startTime: '08:30', lateAfter: '08:45', halfDayAfter: '10:00', endTime: '16:30' },
];

const staffShiftSchema = new Schema<IStaffShift>(
  {
    key:          { type: String, required: true, trim: true },
    name:         { type: String, required: true, trim: true },
    startTime:    { type: String, required: true },
    lateAfter:    { type: String, required: true },
    halfDayAfter: { type: String, required: true },
    endTime:      { type: String, required: true },
  },
  { _id: false },
);

const geofenceSchema = new Schema<IGeofence>(
  {
    enabled:      { type: Boolean, required: true, default: false },
    latitude:     { type: Number, min: -90, max: 90 },
    longitude:    { type: Number, min: -180, max: 180 },
    radiusMeters: { type: Number, required: true, min: 25, max: 2000, default: DEFAULT_GEOFENCE.radiusMeters },
    label:        { type: String, trim: true },
    approximate:  { type: Boolean },
  },
  { _id: false },
);

const payrollConfigSchema = new Schema<IPayrollConfig>(
  {
    workingDaysPerMonth: { type: Number, required: true, min: 1, max: 31, default: DEFAULT_PAYROLL_CONFIG.workingDaysPerMonth },
  },
  { _id: false },
);

const behaviorWindowSchema = new Schema<IBehaviorWindow>(
  {
    startTime: { type: String, required: true, default: DEFAULT_BEHAVIOR_WINDOW.startTime },
    endTime:   { type: String, required: true, default: DEFAULT_BEHAVIOR_WINDOW.endTime },
  },
  { _id: false },
);

const attendanceEditPolicySchema = new Schema<IAttendanceEditPolicy>(
  {
    cutoffTime: { type: String },
  },
  { _id: false },
);

const reportCardBrandingSchema = new Schema<IReportCardBranding>(
  {
    motto:                  { type: String, trim: true },
    address:                { type: String, trim: true },
    phone:                  { type: String, trim: true },
    website:                { type: String, trim: true },
    email:                  { type: String, trim: true, lowercase: true },
    principalName:          { type: String, trim: true },
    principalSignatureUrl:  { type: String },
    schoolSealUrl:          { type: String },
  },
  { _id: false },
);

const communicationSettingsSchema = new Schema<ICommunicationSettings>(
  {
    whatsappEnabled:       { type: Boolean, required: true, default: DEFAULT_COMMUNICATION_SETTINGS.whatsappEnabled },
    emailEnabled:          { type: Boolean, required: true, default: DEFAULT_COMMUNICATION_SETTINGS.emailEnabled },
    smsEnabled:            { type: Boolean, required: true, default: DEFAULT_COMMUNICATION_SETTINGS.smsEnabled },
    pushEnabled:           { type: Boolean, required: true, default: DEFAULT_COMMUNICATION_SETTINGS.pushEnabled },
    attendanceAutoNotify:  { type: Boolean, required: true, default: DEFAULT_COMMUNICATION_SETTINGS.attendanceAutoNotify },
    feeReminderAutoNotify: { type: Boolean, required: true, default: DEFAULT_COMMUNICATION_SETTINGS.feeReminderAutoNotify },
    feeReminderDayOfMonth: { type: Number, min: 1, max: 28, default: DEFAULT_COMMUNICATION_SETTINGS.feeReminderDayOfMonth },
    workingHoursStart:     { type: String, required: true, default: DEFAULT_COMMUNICATION_SETTINGS.workingHoursStart },
    workingHoursEnd:       { type: String, required: true, default: DEFAULT_COMMUNICATION_SETTINGS.workingHoursEnd },
    dailyLimit:            { type: Number, required: true, min: 1, default: DEFAULT_COMMUNICATION_SETTINGS.dailyLimit },
    retryCount:            { type: Number, required: true, min: 0, max: 10, default: DEFAULT_COMMUNICATION_SETTINGS.retryCount },
    feeReceiptWhatsappTemplate: { type: String, required: true, trim: true, default: DEFAULT_COMMUNICATION_SETTINGS.feeReceiptWhatsappTemplate },
  },
  { _id: false },
);

const schoolSettingsSchema = new Schema<ISchoolSettings>(
  {
    schoolId:          { type: String, required: true, unique: true },
    schoolName:        { type: String, required: true, trim: true, default: 'FNIC' },
    isTestTenant:      { type: Boolean, required: true, default: false },
    logoUrl:           { type: String },
    academicYearStart: { type: Date },
    academicYearEnd:   { type: Date },
    attendanceRules:   { type: attendanceRulesSchema, default: () => ({ ...DEFAULT_ATTENDANCE_RULES }) },
    geofence:          { type: geofenceSchema, default: () => ({ ...DEFAULT_GEOFENCE }) },
    staffShifts:       { type: [staffShiftSchema], default: () => DEFAULT_STAFF_SHIFTS.map((s) => ({ ...s })) },
    payrollConfig:     { type: payrollConfigSchema, default: () => ({ ...DEFAULT_PAYROLL_CONFIG }) },
    behaviorWindow:    { type: behaviorWindowSchema, default: () => ({ ...DEFAULT_BEHAVIOR_WINDOW }) },
    attendanceEditPolicy: { type: attendanceEditPolicySchema, default: () => ({}) },
    reportCardBranding:{ type: reportCardBrandingSchema, default: () => ({}) },
    communicationSettings: { type: communicationSettingsSchema, default: () => ({ ...DEFAULT_COMMUNICATION_SETTINGS }) },
    financeOpening: {
      type: new Schema<IFinanceOpening>(
        { asOf: { type: Date, required: true }, cash: { type: Number, required: true }, bank: { type: Number, required: true } },
        { _id: false },
      ),
    },
    updatedBy:         { type: String },
  },
  { timestamps: true, versionKey: false },
);

export const SchoolSettings = mongoose.model<ISchoolSettings>('SchoolSettings', schoolSettingsSchema);
