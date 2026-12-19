import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { buildAuthContext } from '../../lib/auth-context';
import { sendSuccess } from '../../lib/response';
import { personalTaskService } from './personal-task.service';

// /api/v1/personal-tasks — the signed-in user's own to-dos. Every route is
// scoped to req.user, so no role check beyond being signed in.
const router = Router();
router.use(authenticate);

router.get('/', (req, res, next) => {
  personalTaskService.list(buildAuthContext(req.user!, req.ip)).then((r) => sendSuccess(res, r)).catch(next);
});
router.put('/:id', (req, res, next) => {
  personalTaskService.upsert(req.params.id, req.body, buildAuthContext(req.user!, req.ip)).then((r) => sendSuccess(res, r)).catch(next);
});
router.delete('/:id', (req, res, next) => {
  personalTaskService.remove(req.params.id, buildAuthContext(req.user!, req.ip)).then(() => sendSuccess(res, null)).catch(next);
});

export default router;
