import { Router, type Request, type Response, type NextFunction } from 'express';
import { isValidObjectId } from 'mongoose';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { NotFoundError } from '../../middlewares/errorHandler';
import { buildAuthContext, type AuthContext } from '../../lib/auth-context';
import { sendCreated, sendPaginated, sendSuccess } from '../../lib/response';
import { frontOfficeService } from './front-office.service';
import { registerKindSchema } from './front-office.validation';

const router = Router();
router.use(authenticate);
router.use(authorize('admin', 'principal', 'incharge', 'reception'));

// A mistyped id is a missing record, not a server error.
router.param('id', (_req, _res, next, id: string) => next(isValidObjectId(id) ? undefined : new NotFoundError('Record')));

const handle = (fn: (req: Request, res: Response, ctx: AuthContext) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, buildAuthContext(req.user!, req.ip ?? undefined)).catch(next);
  };

// Contacts
router.get('/contacts',        handle(async (_req, res, ctx) => sendSuccess(res, await frontOfficeService.listContacts(ctx))));
router.post('/contacts',       handle(async (req, res, ctx) => sendCreated(res, await frontOfficeService.createContact(req.body, ctx), 'Contact added')));
router.patch('/contacts/:id',  handle(async (req, res, ctx) => sendSuccess(res, await frontOfficeService.updateContact(req.params.id, req.body, ctx), 'Contact updated')));
router.delete('/contacts/:id', handle(async (req, res, ctx) => { await frontOfficeService.deleteContact(req.params.id, ctx); sendSuccess(res, null, 'Contact removed'); }));

// Registers: calls, parcels, lost and found, certificates
router.get('/register/:kind', handle(async (req, res, ctx) => {
  const { entries, ...meta } = await frontOfficeService.listRegister(registerKindSchema.parse(req.params.kind), req.query, ctx);
  sendPaginated(res, entries, meta);
}));
router.post('/register/:kind', handle(async (req, res, ctx) =>
  sendCreated(res, await frontOfficeService.createRegisterEntry(registerKindSchema.parse(req.params.kind), req.body, ctx), 'Saved')));
router.patch('/register/:kind/:id/done', handle(async (req, res, ctx) =>
  sendSuccess(res, await frontOfficeService.markRegisterEntryDone(registerKindSchema.parse(req.params.kind), req.params.id, req.body, ctx), 'Marked as done')));
router.delete('/register/:kind/:id', handle(async (req, res, ctx) => {
  await frontOfficeService.deleteRegisterEntry(registerKindSchema.parse(req.params.kind), req.params.id, ctx);
  sendSuccess(res, null, 'Removed');
}));

// Student card and bus list
router.get('/students/:id/summary', handle(async (req, res, ctx) => sendSuccess(res, await frontOfficeService.getStudentSummary(req.params.id, ctx))));
router.get('/bus-routes',           handle(async (_req, res, ctx) => sendSuccess(res, await frontOfficeService.listBusRoutes(ctx))));

export default router;
