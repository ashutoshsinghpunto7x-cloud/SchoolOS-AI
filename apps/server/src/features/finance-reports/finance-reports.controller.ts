import { Request, Response, NextFunction } from 'express';
import { buildAuthContext } from '../../lib/auth-context';
import { sendSuccess } from '../../lib/response';
import { financeReportsService } from './finance-reports.service';

const ctxOf = (req: Request) => buildAuthContext(req.user!, req.ip ?? undefined);

export const financeReportsController = {
  async incomeExpenditure(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { sendSuccess(res, await financeReportsService.incomeExpenditure(req.query, ctxOf(req))); } catch (err) { next(err); }
  },
  async monthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { sendSuccess(res, await financeReportsService.monthly(req.query, ctxOf(req))); } catch (err) { next(err); }
  },
  async balanceSheet(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { sendSuccess(res, await financeReportsService.balanceSheet(req.query, ctxOf(req))); } catch (err) { next(err); }
  },
  async getOpening(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { sendSuccess(res, await financeReportsService.getOpening(ctxOf(req))); } catch (err) { next(err); }
  },
  async setOpening(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { sendSuccess(res, await financeReportsService.setOpening(req.body, ctxOf(req)), 'Opening balance saved'); } catch (err) { next(err); }
  },
};
