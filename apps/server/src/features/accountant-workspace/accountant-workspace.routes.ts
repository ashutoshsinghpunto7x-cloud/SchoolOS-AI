import { Router } from 'express';
import { accountantWorkspaceController } from './accountant-workspace.controller';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';

const router = Router();

router.use(authenticate);
router.use(authorize('accountant', 'admin'));

router.get('/dashboard', accountantWorkspaceController.getDashboard);
router.get('/home', accountantWorkspaceController.getHome);
router.post('/receipts/print', accountantWorkspaceController.printReceipts);
router.post('/receipts/given', accountantWorkspaceController.markReceiptsGiven);
router.post('/fee-invoices', accountantWorkspaceController.createFeeInvoice);
router.get('/defaulters/grouped', accountantWorkspaceController.getGroupedDefaulters);
router.post('/defaulters/send-to-teacher', accountantWorkspaceController.sendDefaultersToTeacher);
router.post('/receipts/send-email', accountantWorkspaceController.sendReceiptEmail);
router.get('/class-fee-summary', accountantWorkspaceController.getClassFeeSummary);

export default router;
