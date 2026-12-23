import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { financeReportsController } from './finance-reports.controller';

const router = Router();

router.use(authenticate);
// The principal reads every statement; only the accounts side sets the opening balance.
router.use(authorize('admin', 'principal', 'accountant'));

router.get('/income-expenditure', financeReportsController.incomeExpenditure);
router.get('/monthly', financeReportsController.monthly);
router.get('/balance-sheet', financeReportsController.balanceSheet);
router.get('/opening-balance', financeReportsController.getOpening);
router.put('/opening-balance', authorize('admin', 'accountant'), financeReportsController.setOpening);

export default router;
