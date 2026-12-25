import { Router } from 'express';
import { principalAssistantController } from './principal-assistant.controller';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { assistantLimiter } from '../../middlewares/rateLimiter';

const router = Router();

router.use(authenticate);

// Role-scoped proactive insights (guardrailed per position: reception, accountant, teacher, principal)
router.get(
  '/proactive-insights',
  authorize('admin', 'principal', 'incharge', 'reception', 'teacher', 'accountant', 'operations_manager'),
  principalAssistantController.proactiveInsights,
);

router.use(authorize('admin', 'principal'));

router.post('/chat', assistantLimiter, principalAssistantController.chat);
router.post('/reset', principalAssistantController.reset);
router.post('/export', principalAssistantController.exportAnswer);
router.post('/action/preview', principalAssistantController.previewAction);
router.post('/action/execute', principalAssistantController.executeAction);

export default router;
