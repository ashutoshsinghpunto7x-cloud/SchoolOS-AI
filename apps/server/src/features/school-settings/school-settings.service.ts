import { SchoolSettings, ISchoolSettings, IAttendanceRules, IPayrollConfig, IBehaviorWindow, IAttendanceEditPolicy, ICommunicationSettings, IGeofence, IStaffShift, DEFAULT_BEHAVIOR_WINDOW, DEFAULT_COMMUNICATION_SETTINGS, DEFAULT_GEOFENCE, DEFAULT_STAFF_SHIFTS } from './school-settings.model';
import { updateAttendanceRulesSchema, updatePayrollConfigSchema, updateBehaviorWindowSchema, updateAttendanceEditPolicySchema, updateReportCardBrandingSchema, updateCommunicationSettingsSchema, updateAcademicYearSchema, updateSchoolNameSchema, updateGeofenceSchema, updateStaffShiftsSchema } from './school-settings.validation';
import { AuthContext } from '../../lib/auth-context';
import { auditService } from '../audit/audit.service';
import { isKnownTestSchoolId } from '../../lib/test-tenant';

export const schoolSettingsService = {
  async getSettings(schoolId: string): Promise<ISchoolSettings> {
    const existing = await SchoolSettings.findOne({ schoolId });
    if (!existing) {
      return SchoolSettings.create({ schoolId, schoolName: 'FNIC', isTestTenant: isKnownTestSchoolId(schoolId) });
    }

    // Documents created before the behaviorWindow field existed on the schema
    // never got the default backfilled — heal it in place on first read.
    if (!existing.behaviorWindow) {
      existing.behaviorWindow = { ...DEFAULT_BEHAVIOR_WINDOW };
      await existing.save();
    }
    // Documents created before communicationSettings existed on the schema
    // never got the default backfilled — heal it in place on first read.
    if (!existing.communicationSettings) {
      existing.communicationSettings = { ...DEFAULT_COMMUNICATION_SETTINGS };
      await existing.save();
    }
    // Documents created before attendanceEditPolicy existed on the schema
    // never got the default backfilled — heal it in place on first read.
    if (!existing.attendanceEditPolicy) {
      existing.attendanceEditPolicy = {};
      await existing.save();
    }
    // Same backfill for geofence (auto check-in), added after launch.
    if (!existing.geofence) {
      existing.geofence = { ...DEFAULT_GEOFENCE };
      await existing.save();
    } else if (existing.geofence.latitude === undefined && !existing.geofence.enabled) {
      // Never configured — fill in the FNIC Triveni Nagar preset (still off).
      existing.geofence = { ...DEFAULT_GEOFENCE, radiusMeters: existing.geofence.radiusMeters };
      await existing.save();
    }
    if (!existing.staffShifts || existing.staffShifts.length === 0) {
      existing.staffShifts = DEFAULT_STAFF_SHIFTS.map((s) => ({ ...s }));
      await existing.save();
    }
    return existing;
  },

  async updateAttendanceRules(rawInput: unknown, ctx: AuthContext): Promise<ISchoolSettings> {
    const rules: IAttendanceRules = updateAttendanceRulesSchema.parse(rawInput);

    const updated = await SchoolSettings.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $set: { attendanceRules: rules, updatedBy: ctx.displayName }, $setOnInsert: { schoolName: 'FNIC' } },
      { new: true, upsert: true },
    );

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'school_settings.attendance_rules_updated', resource: 'school_settings', resourceId: ctx.schoolId,
      details: { ...rules }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated;
  },

  async updateGeofence(rawInput: unknown, ctx: AuthContext): Promise<ISchoolSettings> {
    const geofence: IGeofence = updateGeofenceSchema.parse(rawInput);

    const updated = await SchoolSettings.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $set: { geofence, updatedBy: ctx.displayName }, $setOnInsert: { schoolName: 'FNIC' } },
      { new: true, upsert: true },
    );

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'school_settings.geofence_updated', resource: 'school_settings', resourceId: ctx.schoolId,
      details: { ...geofence }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated;
  },

  async updateStaffShifts(rawInput: unknown, ctx: AuthContext): Promise<ISchoolSettings> {
    const { shifts } = updateStaffShiftsSchema.parse(rawInput);
    const staffShifts: IStaffShift[] = shifts;

    await schoolSettingsService.getSettings(ctx.schoolId); // ensure the doc exists
    const updated = await SchoolSettings.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $set: { staffShifts, updatedBy: ctx.displayName } },
      { new: true },
    );

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'school_settings.staff_shifts_updated', resource: 'school_settings', resourceId: ctx.schoolId,
      details: { shifts: staffShifts.map((s) => `${s.key} ${s.startTime}-${s.endTime}`) }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated!;
  },

  async updatePayrollConfig(rawInput: unknown, ctx: AuthContext): Promise<ISchoolSettings> {
    const config: IPayrollConfig = updatePayrollConfigSchema.parse(rawInput);

    const updated = await SchoolSettings.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $set: { payrollConfig: config, updatedBy: ctx.displayName }, $setOnInsert: { schoolName: 'FNIC' } },
      { new: true, upsert: true },
    );

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'school_settings.payroll_config_updated', resource: 'school_settings', resourceId: ctx.schoolId,
      details: { ...config }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated;
  },

  async updateBehaviorWindow(rawInput: unknown, ctx: AuthContext): Promise<ISchoolSettings> {
    const window: IBehaviorWindow = updateBehaviorWindowSchema.parse(rawInput);

    const updated = await SchoolSettings.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $set: { behaviorWindow: window, updatedBy: ctx.displayName }, $setOnInsert: { schoolName: 'FNIC' } },
      { new: true, upsert: true },
    );

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'school_settings.behavior_window_updated', resource: 'school_settings', resourceId: ctx.schoolId,
      details: { ...window }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated;
  },

  async updateAttendanceEditPolicy(rawInput: unknown, ctx: AuthContext): Promise<ISchoolSettings> {
    const policy: IAttendanceEditPolicy = updateAttendanceEditPolicySchema.parse(rawInput);

    const updated = await SchoolSettings.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $set: { attendanceEditPolicy: policy, updatedBy: ctx.displayName }, $setOnInsert: { schoolName: 'FNIC' } },
      { new: true, upsert: true },
    );

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'school_settings.attendance_edit_policy_updated', resource: 'school_settings', resourceId: ctx.schoolId,
      details: { ...policy }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated;
  },

  async updateReportCardBranding(rawInput: unknown, ctx: AuthContext): Promise<ISchoolSettings> {
    const branding = updateReportCardBrandingSchema.parse(rawInput);

    const updated = await SchoolSettings.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $set: { reportCardBranding: branding, updatedBy: ctx.displayName }, $setOnInsert: { schoolName: 'FNIC' } },
      { new: true, upsert: true },
    );

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'school_settings.report_card_branding_updated', resource: 'school_settings', resourceId: ctx.schoolId,
      details: { ...branding }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated;
  },

  async updateCommunicationSettings(rawInput: unknown, ctx: AuthContext): Promise<ISchoolSettings> {
    const settings: ICommunicationSettings = updateCommunicationSettingsSchema.parse(rawInput);

    const updated = await SchoolSettings.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $set: { communicationSettings: settings, updatedBy: ctx.displayName }, $setOnInsert: { schoolName: 'FNIC' } },
      { new: true, upsert: true },
    );

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'communication_settings.updated', resource: 'school_settings', resourceId: ctx.schoolId,
      details: { ...settings }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated;
  },

  /** Lets a school's own admin/principal set its display name. Always scoped to the caller's schoolId. */
  async updateSchoolName(rawInput: unknown, ctx: AuthContext): Promise<ISchoolSettings> {
    const { schoolName } = updateSchoolNameSchema.parse(rawInput);

    await schoolSettingsService.getSettings(ctx.schoolId); // ensure the settings doc exists
    const updated = await SchoolSettings.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $set: { schoolName, updatedBy: ctx.displayName } },
      { new: true },
    );

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'school_settings.name_updated', resource: 'school_settings', resourceId: ctx.schoolId,
      details: { schoolName }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated!;
  },

  async updateAcademicYear(rawInput: unknown, ctx: AuthContext): Promise<ISchoolSettings> {
    const { academicYearStart, academicYearEnd } = updateAcademicYearSchema.parse(rawInput);

    const updated = await SchoolSettings.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $set: { academicYearStart, academicYearEnd, updatedBy: ctx.displayName }, $setOnInsert: { schoolName: 'FNIC' } },
      { new: true, upsert: true },
    );

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'school_settings.academic_year_updated', resource: 'school_settings', resourceId: ctx.schoolId,
      details: { academicYearStart, academicYearEnd }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated;
  },

  async updateLogo(dataUri: string, ctx: AuthContext): Promise<ISchoolSettings> {
    const updated = await SchoolSettings.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $set: { logoUrl: dataUri, updatedBy: ctx.displayName }, $setOnInsert: { schoolName: 'FNIC' } },
      { new: true, upsert: true },
    );

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'school_settings.logo_updated', resource: 'school_settings', resourceId: ctx.schoolId,
      ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated;
  },

  async removeLogo(ctx: AuthContext): Promise<ISchoolSettings> {
    const updated = await SchoolSettings.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $unset: { logoUrl: '' }, $set: { updatedBy: ctx.displayName }, $setOnInsert: { schoolName: 'FNIC' } },
      { new: true, upsert: true },
    );
    return updated;
  },
};
