import { NextFunction, Request, Response, Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { permit } from '../../middlewares/permit';
import { buildAuthContext } from '../../lib/auth-context';
import { PERMISSIONS } from '../../lib/permissions';
import { sendSuccess } from '../../lib/response';
import { opsUsageService } from './ops-usage.service';

const handle = (work: (req: Request) => Promise<unknown>) => async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try { sendSuccess(res, await work(req)); } catch (err) { next(err); }
};

// Mounted at /ops/usage, before the other /ops routers.
const router = Router();
router.use(authenticate);
router.use(permit(PERMISSIONS.OPS_VIEW));

router.get('/ai', handle((req) => opsUsageService.aiUsage(req.query)));
router.get('/whatsapp', handle((req) => opsUsageService.whatsAppUsage(req.query)));
router.get('/whatsapp/messages', handle((req) => opsUsageService.whatsAppMessageList(req.query, req.user!.role)));
// What a school may spend is the owners' decision; other Ops staff can only look.
router.put('/ai/limits/:scope', permit(PERMISSIONS.MODULE_ACCESS_MANAGE), handle((req) => opsUsageService.setAiLimit(req.params.scope, req.body, buildAuthContext(req.user!, req.ip ?? undefined))));

export default router;
