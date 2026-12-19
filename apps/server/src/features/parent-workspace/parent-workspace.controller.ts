import { Request, Response, NextFunction } from 'express';
import { parentWorkspaceService } from './parent-workspace.service';
import { parentPaymentService } from './parent-payment.service';
import { sendSuccess } from '../../lib/response';
import { buildAuthContext } from '../../lib/auth-context';
import { ValidationError } from '../../middlewares/errorHandler';

export const parentWorkspaceController = {
  async getWorkspace(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const childId = typeof req.query.childId === 'string' ? req.query.childId : undefined;
      const data = await parentWorkspaceService.getWorkspace(ctx, childId);
      sendSuccess(res, data, 'Parent workspace loaded');
    } catch (err) {
      next(err);
    }
  },

  async askAI(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const { childId, question, language } = req.body as { childId?: string; question?: string; language?: string };
      if (!childId || !question) throw new ValidationError('childId and question are required');
      const text = await parentWorkspaceService.askAI(ctx, childId, question, language === 'en' ? 'en' : 'hi');
      sendSuccess(res, { text }, 'Answered');
    } catch (err) {
      next(err);
    }
  },

  async getAcademics(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const childId = typeof req.query.childId === 'string' ? req.query.childId : undefined;
      if (!childId) throw new ValidationError('childId is required');
      const data = await parentWorkspaceService.getAcademics(ctx, childId);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },

  async getAttendance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const childId = typeof req.query.childId === 'string' ? req.query.childId : undefined;
      const month = typeof req.query.month === 'string' ? req.query.month : undefined;
      if (!childId) throw new ValidationError('childId is required');
      const data = await parentWorkspaceService.getAttendance(ctx, childId, month);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },

  async getPersonality(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const childId = typeof req.query.childId === 'string' ? req.query.childId : undefined;
      if (!childId) throw new ValidationError('childId is required');
      sendSuccess(res, await parentWorkspaceService.getPersonality(ctx, childId));
    } catch (err) {
      next(err);
    }
  },

  async getFees(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      sendSuccess(res, await parentWorkspaceService.getFees(ctx));
    } catch (err) {
      next(err);
    }
  },

  async createPaymentOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      sendSuccess(res, await parentWorkspaceService.createPaymentOrder(ctx, req.body));
    } catch (err) {
      next(err);
    }
  },

  async verifyPayment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      sendSuccess(res, await parentPaymentService.verify(req.body, ctx));
    } catch (err) {
      next(err);
    }
  },

  async getReceiptPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const { buffer, filename } = await parentWorkspaceService.getReceiptPdf(ctx, String(req.params.paymentId));
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  },

  async getContacts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const childId = typeof req.query.childId === 'string' ? req.query.childId : undefined;
      if (!childId) throw new ValidationError('childId is required');
      sendSuccess(res, await parentWorkspaceService.getContacts(ctx, childId));
    } catch (err) {
      next(err);
    }
  },

  async setHomeworkDone(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const { childId, done } = req.body as { childId?: unknown; done?: unknown };
      if (typeof childId !== 'string' || typeof done !== 'boolean') throw new ValidationError('childId and done are required');
      await parentWorkspaceService.setHomeworkDone(ctx, childId, String(req.params.postId), done);
      sendSuccess(res, null, 'Saved');
    } catch (err) {
      next(err);
    }
  },

  async getFeed(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const childId = typeof req.query.childId === 'string' ? req.query.childId : undefined;
      if (!childId) throw new ValidationError('childId is required');
      const data = await parentWorkspaceService.getFeed(ctx, childId);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },

  async getReportCard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const childId = typeof req.query.childId === 'string' ? req.query.childId : undefined;
      if (!childId) throw new ValidationError('childId is required');
      const data = await parentWorkspaceService.getReportCard(ctx, childId);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },
};
