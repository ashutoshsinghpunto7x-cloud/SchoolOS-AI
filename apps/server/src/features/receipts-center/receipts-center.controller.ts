import { Request, Response, NextFunction } from 'express';
import { receiptsCenterService } from './receipts-center.service';
import { sendSuccess, sendCreated } from '../../lib/response';
import { buildAuthContext } from '../../lib/auth-context';

const sendPdf = (res: Response, buffer: Buffer, filename: string): void => {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', String(buffer.length));
  res.send(buffer);
};

export const receiptsCenterController = {
  async createEntry(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      sendCreated(res, await receiptsCenterService.createEntry(req.body, ctx), 'Entry recorded');
    } catch (err) { next(err); }
  },

  async listEntries(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      sendSuccess(res, await receiptsCenterService.listEntries(req.query, ctx));
    } catch (err) { next(err); }
  },

  async entryReceiptPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const { buffer, filename } = await receiptsCenterService.getEntryReceiptPdf(req.params.id, ctx);
      sendPdf(res, buffer, filename);
    } catch (err) { next(err); }
  },

  async summary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      sendSuccess(res, await receiptsCenterService.getSummary(req.query, ctx));
    } catch (err) { next(err); }
  },

  async pack(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const { buffer, filename } = await receiptsCenterService.getPackPdf(req.query, ctx);
      sendPdf(res, buffer, filename);
    } catch (err) { next(err); }
  },
};
