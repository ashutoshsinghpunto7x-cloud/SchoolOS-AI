import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { sendSuccess } from '../../lib/response';
import { buildAuthContext } from '../../lib/auth-context';
import { ValidationError } from '../../middlewares/errorHandler';
import { teacherFeedbackService as svc } from './teacher-feedback.service';

const router = Router();
router.use(authenticate);

const wrap = (fn: (req: Request) => Promise<unknown>, msg?: string) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try { sendSuccess(res, await fn(req), msg); } catch (err) { next(err); }
  };
const ctxOf = (req: Request) => buildAuthContext(req.user!, req.ip ?? undefined);

// Parent: has this child's feedback been given this academic year?
router.get('/status', authorize('parent'), wrap((req) => {
  const childId = typeof req.query.childId === 'string' ? req.query.childId : '';
  if (!childId) throw new ValidationError('childId is required');
  return svc.getStatus(childId, ctxOf(req));
}));
// Parent: submit (once per child per academic year).
router.post('/', authorize('parent'), wrap((req) => svc.submit(req.body, ctxOf(req)), 'Thank you for your feedback'));
// Leadership: aggregated results.
router.get('/summary', authorize('admin', 'principal', 'incharge'), wrap((req) =>
  svc.summary(ctxOf(req), typeof req.query.year === 'string' ? req.query.year : undefined)));

export default router;
