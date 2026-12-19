import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { sendSuccess } from '../../lib/response';
import { buildAuthContext } from '../../lib/auth-context';
import { personalityEvaluationService as svc } from './personality-evaluation.service';

const router = Router();
router.use(authenticate);
router.use(authorize('admin', 'principal', 'teacher'));

const wrap = (fn: (req: Request) => Promise<unknown>, msg?: string) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try { sendSuccess(res, await fn(req), msg); } catch (err) { next(err); }
  };
const ctxOf = (req: Request) => buildAuthContext(req.user!, req.ip ?? undefined);

router.get('/class/:class/:section', wrap((req) => svc.getClass(req.params.class, req.params.section, ctxOf(req))));
router.get('/student/:studentId', wrap((req) => svc.getStudentHistory(req.params.studentId, ctxOf(req))));
router.get('/student/:studentId/profile', wrap((req) => svc.getProfile(req.params.studentId, ctxOf(req))));
router.put('/student/:studentId', wrap((req) => svc.save(req.params.studentId, req.body, ctxOf(req)), 'Evaluation saved'));
router.post('/student/:studentId/parent-summary/draft', wrap((req) => svc.draftParentSummary(req.params.studentId, ctxOf(req))));
router.put('/student/:studentId/parent-summary', wrap((req) => svc.saveParentSummary(req.params.studentId, req.body, ctxOf(req)), 'Saved'));

export default router;
