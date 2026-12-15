import { Request, Response, NextFunction } from 'express';
import { teacherWorkspaceService } from './teacher-workspace.service';
import { sendSuccess } from '../../lib/response';
import { buildAuthContext } from '../../lib/auth-context';
import { fileToDataUri } from '../../lib/image-upload';
import { ValidationError } from '../../middlewares/errorHandler';

export const teacherWorkspaceController = {
  async uploadMyPhoto(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.file) throw new ValidationError('No file uploaded. Send the file in a "file" form field.');
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      sendSuccess(res, await teacherWorkspaceService.updateMyPhoto(fileToDataUri(req.file), ctx), 'Photo updated');
    } catch (err) { next(err); }
  },

  async removeMyPhoto(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      sendSuccess(res, await teacherWorkspaceService.updateMyPhoto(undefined, ctx), 'Photo removed');
    } catch (err) { next(err); }
  },

  async requestProfileChange(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      sendSuccess(res, await teacherWorkspaceService.requestProfileChange(req.body, ctx), 'Request sent to the principal');
    } catch (err) { next(err); }
  },

  async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx  = buildAuthContext(req.user!, req.ip ?? undefined);
      const data = await teacherWorkspaceService.getMe(ctx);
      sendSuccess(res, data, 'Workspace loaded');
    } catch (err) {
      next(err);
    }
  },
};
