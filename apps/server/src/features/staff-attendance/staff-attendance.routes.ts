import { Router } from 'express';
import { staffAttendanceController } from './staff-attendance.controller';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';

const router = Router();

router.use(authenticate);

// ── Static routes first (must precede /employee/:employeeId) ─────────────────
// operations_manager reuses this same staff-attendance mechanism (Operations
// & Administration Dashboard) rather than a bespoke screen — see
// project_operations_admin_dashboard memory.
router.post('/scan',   authorize('admin', 'principal', 'operations_manager'), staffAttendanceController.scan);
router.post('/manual', authorize('admin', 'principal', 'incharge', 'operations_manager'), staffAttendanceController.markManual);
router.get('/today',   authorize('admin', 'principal', 'operations_manager'), staffAttendanceController.today);
router.get('/summary', authorize('admin', 'principal', 'incharge', 'operations_manager'), staffAttendanceController.summaryToday);
// Live presence board: principal dashboard, plus read-only on the front desk (reception).
router.get('/register', authorize('admin', 'principal', 'incharge', 'operations_manager'), staffAttendanceController.register);
router.get('/presence', authorize('admin', 'principal', 'incharge', 'operations_manager', 'reception'), staffAttendanceController.presence);

// Every school role that can be an employee (not parents) — used by the
// automatic geofence check-in, which runs in the background of any staff
// dashboard. Users without a linked employee record get a 404 and the
// client stops trying.
const STAFF_SELF_ROLES = [
  'teacher', 'principal', 'admin', 'reception', 'accountant',
  'operations_manager', 'academic_coordinator', 'driver',
] as const;

// Teacher self check-in / check-out (shows up on the principal's live list).
// Every staff role, not just teachers: the principal and office staff check in too.
router.post('/me/punch', authorize(...STAFF_SELF_ROLES), staffAttendanceController.selfPunch);
router.get('/me/today', authorize(...STAFF_SELF_ROLES), staffAttendanceController.selfToday);
router.post('/me/geo-checkin', authorize(...STAFF_SELF_ROLES), staffAttendanceController.geoCheckIn);

// Principal sets an employee's working-hours shift (e.g. after-school sports, guards).
router.patch('/employee/:employeeId/shift', authorize('admin', 'principal'), staffAttendanceController.assignShift);

// A teacher may fetch only their own history — enforced in the controller.
router.get('/employee/:employeeId', authorize('admin', 'principal', 'operations_manager', 'teacher'), staffAttendanceController.forEmployee);

export default router;
