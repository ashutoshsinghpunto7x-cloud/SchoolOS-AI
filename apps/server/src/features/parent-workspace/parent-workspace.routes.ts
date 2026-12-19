import { Router } from 'express';
import { parentWorkspaceController } from './parent-workspace.controller';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';

const router = Router();

router.use(authenticate);
router.use(authorize('parent'));

router.get('/', parentWorkspaceController.getWorkspace);
router.get('/academics', parentWorkspaceController.getAcademics);
router.get('/attendance', parentWorkspaceController.getAttendance);
router.get('/fees', parentWorkspaceController.getFees);
router.post('/fees/order', parentWorkspaceController.createPaymentOrder);
router.post('/fees/verify', parentWorkspaceController.verifyPayment);
router.get('/receipts/:paymentId', parentWorkspaceController.getReceiptPdf);
router.get('/contacts', parentWorkspaceController.getContacts);
router.put('/homework/:postId/done', parentWorkspaceController.setHomeworkDone);
router.get('/report-card', parentWorkspaceController.getReportCard);
router.get('/personality', parentWorkspaceController.getPersonality);
router.get('/feed', parentWorkspaceController.getFeed);
router.post('/ai/ask', parentWorkspaceController.askAI);

export default router;
