import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { buildAuthContext } from '../../lib/auth-context';
import { sendSuccess, sendCreated } from '../../lib/response';
import { printRequestService, createPrintRequestSchema, listPrintRequestsSchema } from './print-request.service';

const router = Router();
router.use(authenticate);
router.use(authorize('admin', 'principal', 'teacher', 'reception'));

// Teachers send; the front desk (reception, with admin/principal as oversight)
// works the queue. Per-request ownership is enforced in the service.
const send = authorize('admin', 'principal', 'teacher');

router.post('/', send, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = createPrintRequestSchema.parse(req.body);
    sendCreated(res, await printRequestService.create(input, buildAuthContext(req.user!)), 'Sent to the front desk');
  } catch (err) { next(err); }
});

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = listPrintRequestsSchema.parse(req.query);
    const result = await printRequestService.list(query, buildAuthContext(req.user!));
    res.json({
      success: true,
      data: result.data,
      pending: result.pending,
      meta: { page: result.page, limit: result.limit, total: result.total },
    });
  } catch (err) { next(err); }
});

router.get('/:id/document', async (req: Request, res: Response, next: NextFunction) => {
  try {
    sendSuccess(res, await printRequestService.getDocument(req.params.id, buildAuthContext(req.user!)));
  } catch (err) { next(err); }
});

router.patch('/:id/printed', authorize('admin', 'principal', 'reception'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    sendSuccess(res, await printRequestService.markPrinted(req.params.id, buildAuthContext(req.user!)), 'Marked as printed');
  } catch (err) { next(err); }
});

router.patch('/:id/cancel', async (req: Request, res: Response, next: NextFunction) => {
  try {
    sendSuccess(res, await printRequestService.cancel(req.params.id, buildAuthContext(req.user!)), 'Request cancelled');
  } catch (err) { next(err); }
});

export default router;
