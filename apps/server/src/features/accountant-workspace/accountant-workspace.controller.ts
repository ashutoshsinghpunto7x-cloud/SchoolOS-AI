import { Request, Response, NextFunction } from 'express';
import { accountantWorkspaceService } from './accountant-workspace.service';
import { accountantHomeService } from './accountant-home.service';
import { sendCreated, sendSuccess } from '../../lib/response';
import { buildAuthContext } from '../../lib/auth-context';

export const accountantWorkspaceController = {
  async getDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx  = buildAuthContext(req.user!, req.ip ?? undefined);
      const data = await accountantWorkspaceService.getDashboard(ctx);
      sendSuccess(res, data, 'Dashboard loaded');
    } catch (err) {
      next(err);
    }
  },

  async getHome(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      sendSuccess(res, await accountantHomeService.getHome(ctx));
    } catch (err) {
      next(err);
    }
  },

  async printReceipts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const pdf = await accountantHomeService.printReceipts(req.body, ctx);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Length', String(pdf.length));
      res.send(pdf);
    } catch (err) {
      next(err);
    }
  },

  async markReceiptsGiven(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      await accountantHomeService.markReceiptsGiven(req.body, ctx);
      sendSuccess(res, null);
    } catch (err) {
      next(err);
    }
  },

  async createFeeInvoice(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      sendCreated(res, await accountantHomeService.createFeeInvoice(req.body, ctx), 'Invoice created');
    } catch (err) {
      next(err);
    }
  },

  async getGroupedDefaulters(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx  = buildAuthContext(req.user!, req.ip ?? undefined);
      const data = await accountantWorkspaceService.getGroupedDefaulters(ctx);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },

  async sendDefaultersToTeacher(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      await accountantWorkspaceService.sendDefaultersToTeacher(req.body, ctx);
      sendSuccess(res, null, 'Defaulters list emailed to teacher');
    } catch (err) {
      next(err);
    }
  },

  async sendReceiptEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      await accountantWorkspaceService.sendReceiptEmail(req.body, ctx);
      sendSuccess(res, null, 'Receipt emailed');
    } catch (err) {
      next(err);
    }
  },

  async getClassFeeSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx  = buildAuthContext(req.user!, req.ip ?? undefined);
      const data = await accountantWorkspaceService.getClassFeeSummary(req.query, ctx);
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },
};
