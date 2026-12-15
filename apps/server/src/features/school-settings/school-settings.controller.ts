import { Request, Response, NextFunction } from 'express';
import { schoolSettingsService } from './school-settings.service';
import { sendSuccess } from '../../lib/response';
import { buildAuthContext } from '../../lib/auth-context';
import { ValidationError } from '../../middlewares/errorHandler';
import { fileToDataUri } from '../../lib/image-upload';

export const schoolSettingsController = {
  async getSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!);
      const settings = await schoolSettingsService.getSettings(ctx.schoolId);
      sendSuccess(res, settings);
    } catch (err) { next(err); }
  },

  async uploadLogo(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.file) throw new ValidationError('No file uploaded. Send the file in a "file" form field.');
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const settings = await schoolSettingsService.updateLogo(fileToDataUri(req.file), ctx);
      sendSuccess(res, settings, 'Logo updated');
    } catch (err) { next(err); }
  },

  async removeLogo(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const settings = await schoolSettingsService.removeLogo(ctx);
      sendSuccess(res, settings, 'Logo removed');
    } catch (err) { next(err); }
  },

  async updateAttendanceRules(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const settings = await schoolSettingsService.updateAttendanceRules(req.body, ctx);
      sendSuccess(res, settings, 'Attendance rules updated');
    } catch (err) { next(err); }
  },

  async updateGeofence(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const settings = await schoolSettingsService.updateGeofence(req.body, ctx);
      sendSuccess(res, settings, 'School location updated');
    } catch (err) { next(err); }
  },

  async updateStaffShifts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const settings = await schoolSettingsService.updateStaffShifts(req.body, ctx);
      sendSuccess(res, settings, 'Staff timings updated');
    } catch (err) { next(err); }
  },

  async updateSchoolName(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const settings = await schoolSettingsService.updateSchoolName(req.body, ctx);
      sendSuccess(res, settings, 'School name updated');
    } catch (err) { next(err); }
  },

  async updateAcademicYear(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const settings = await schoolSettingsService.updateAcademicYear(req.body, ctx);
      sendSuccess(res, settings, 'Academic year updated');
    } catch (err) { next(err); }
  },

  async updatePayrollConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const settings = await schoolSettingsService.updatePayrollConfig(req.body, ctx);
      sendSuccess(res, settings, 'Payroll settings updated');
    } catch (err) { next(err); }
  },

  async updateBehaviorWindow(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const settings = await schoolSettingsService.updateBehaviorWindow(req.body, ctx);
      sendSuccess(res, settings, 'Behaviour marking window updated');
    } catch (err) { next(err); }
  },

  async updateAttendanceEditPolicy(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const settings = await schoolSettingsService.updateAttendanceEditPolicy(req.body, ctx);
      sendSuccess(res, settings, 'Attendance edit cutoff updated');
    } catch (err) { next(err); }
  },

  async updateReportCardBranding(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const settings = await schoolSettingsService.updateReportCardBranding(req.body, ctx);
      sendSuccess(res, settings, 'Report card branding updated');
    } catch (err) { next(err); }
  },

  async updateCommunicationSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const settings = await schoolSettingsService.updateCommunicationSettings(req.body, ctx);
      sendSuccess(res, settings, 'Communication settings updated');
    } catch (err) { next(err); }
  },
};
