import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { receiptsCenterController } from './receipts-center.controller';

const router = Router();

router.use(authenticate);
router.use(authorize('accountant', 'admin'));

router.get('/summary', receiptsCenterController.summary);
router.get('/pack.pdf', receiptsCenterController.pack);
router.get('/entries', receiptsCenterController.listEntries);
router.post('/entries', receiptsCenterController.createEntry);
router.get('/entries/:id/receipt.pdf', receiptsCenterController.entryReceiptPdf);

export default router;
