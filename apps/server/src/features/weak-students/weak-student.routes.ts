import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { buildAuthContext } from '../../lib/auth-context';
import { sendSuccess } from '../../lib/response';
import { weakStudentService, targetSchema, setStatusSchema, setCutoffSchema } from './weak-student.service';

const router = Router();
router.use(authenticate);

const wrap = (fn: (req: Request) => Promise<unknown>, message?: string) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try { sendSuccess(res, await fn(req), message); } catch (err) { next(err); }
  };

// Teachers (for their own classes — enforced in the service), principal and admin may read and edit.
// Coordinators may read. Parents and everyone else: no access.
router.get('/', authorize('admin', 'principal', 'teacher', 'academic_coordinator'),
  wrap((req) => weakStudentService.getView(targetSchema.parse(req.query), buildAuthContext(req.user!))));

// School-wide overview: leadership only. Teachers see just their own classes via GET /.
router.get('/overview', authorize('admin', 'principal', 'academic_coordinator'),
  wrap((req) => weakStudentService.getOverview(buildAuthContext(req.user!))));

router.put('/status', authorize('admin', 'principal', 'teacher'),
  wrap((req) => weakStudentService.setStatus(setStatusSchema.parse(req.body), buildAuthContext(req.user!)), 'Saved'));

router.get('/cutoff', authorize('admin', 'principal', 'teacher', 'academic_coordinator'),
  wrap((req) => weakStudentService.getCutoff(buildAuthContext(req.user!))));

router.put('/cutoff', authorize('admin', 'principal'),
  wrap((req) => weakStudentService.setCutoff(setCutoffSchema.parse(req.body), buildAuthContext(req.user!)), 'Cutoff saved'));

export default router;
