import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { sendSuccess } from '../../lib/response';
import { translationService } from './translation.service';

const router = Router();
router.use(authenticate);
router.use(authorize('teacher', 'principal', 'admin', 'academic_coordinator'));
// Every call costs an AI request.
const draftLimiter = rateLimit({
  windowMs: 10 * 60_000,
  max: process.env.NODE_ENV === 'development' ? 1000 : 60,
  keyGenerator: (req) => req.user!.userId,
  message: { success: false, message: 'Too many translations at once. Please wait a few minutes.' },
});

router.post('/draft', draftLimiter, async (req, res, next) => {
  try {
    sendSuccess(res, await translationService.draft(req.body));
  } catch (err) {
    next(err);
  }
});

export default router;
