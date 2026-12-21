import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { feeController } from './fee.controller';

const router = Router();

router.use(authenticate);

// Fee-collecting/managing roles — reception takes front-desk payments, accountant
// and admin manage records.
const canWriteFees = authorize('admin', 'accountant', 'reception');
// Records are scoped by school only, so reads must stay staff-only. Principal also
// covers incharge. Parents read their own child's fees via /parent-workspace/fees.
const canReadFees = authorize('admin', 'principal', 'accountant', 'reception');

// ── Static routes first (must precede /:id) ───────────────────────────────────
router.post('/payment',            canWriteFees,     feeController.recordPayment);
router.post('/payment/bulk',       canWriteFees,     feeController.recordBulkPayment);
router.get('/payments/receipt/:receiptNumber', canReadFees,     feeController.getPaymentByReceipt);
router.get('/payments/:id/whatsapp-receipt', canReadFees,     feeController.getWhatsappReceiptStatus);
router.post('/payments/:id/whatsapp-receipt/retry', canWriteFees, feeController.retryWhatsappReceipt);
router.get('/payments/:id/receipt.pdf', canReadFees,     feeController.downloadReceiptPdf);
router.get('/outstanding',         canReadFees,     feeController.getOutstanding);
router.get('/summary',             canReadFees,     feeController.getSummary);
router.get('/student/:studentId',  canReadFees,     feeController.getStudentFees);

// ── Generic resource routes ───────────────────────────────────────────────────
router.post('/',                   canWriteFees,     feeController.create);
router.get('/',                    canReadFees,     feeController.list);
router.get('/:id',                 canReadFees,     feeController.getById);
router.patch('/:id',               canWriteFees,     feeController.update);
router.delete('/:id', authorize('admin'),            feeController.deleteFeeRecord);

export default router;
