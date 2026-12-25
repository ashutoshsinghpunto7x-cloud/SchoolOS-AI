import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { assistantLimiter } from '../../middlewares/rateLimiter';
import { buildAuthContext } from '../../lib/auth-context';
import { sendSuccess } from '../../lib/response';
import { assistantBrainService } from './assistant-brain.service';
import { BRAIN_ROLES } from './brain.scope';

const router = Router();

router.use(authenticate);
// Parents, drivers and Ops Centre staff have no assistant.
router.use(authorize(...BRAIN_ROLES));

/** POST /assistant/ask — one question from any staff dashboard. Reads only. */
router.post('/ask', assistantLimiter, async (req, res, next) => {
  try {
    sendSuccess(res, await assistantBrainService.ask(req.body, buildAuthContext(req.user!, req.ip)));
  } catch (err) { next(err); }
});

export default router;
