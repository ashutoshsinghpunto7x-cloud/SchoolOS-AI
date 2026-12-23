import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate';
import { authorize } from '../../middlewares/authorize';
import { attendanceController } from './attendance.controller';
import { remindUnmarkedAttendance } from './attendance-remind.service';
import { buildAuthContext } from '../../lib/auth-context';
import { sendSuccess } from '../../lib/response';
import { attendanceMarkerService } from './attendance-marker.service';
import type { Request, Response, NextFunction } from 'express';

const ctxOf = (req: Request) => buildAuthContext(req.user!, req.ip ?? undefined);
const wrap = (fn: (req: Request) => Promise<unknown>, status = 200) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req).then((r) => sendSuccess(res, r, undefined, status)).catch(next); };

const router = Router();

router.use(authenticate);

// Writes are restricted to teaching/leadership roles — reception/accountant
// have no legitimate reason to mark or edit attendance (data-integrity
// concern). Reads stay open to every authenticated role, matching the
// existing accountant/reception "view a class's attendance" reporting
// feature; per-teacher ownership (a teacher may only mark/view their OWN
// assigned class) is enforced inside attendance.service.ts via
// assertTeacherCanMarkClass, which no-ops for non-teacher roles.
const canWriteAttendance = authorize('admin', 'principal', 'teacher');

// Static routes first — must come before /:id to avoid param conflicts
router.post('/bulk',                             canWriteAttendance, attendanceController.bulkMark);
// Principal's "Remind all": high-priority chat to the class teachers of every unmarked class.
router.post('/remind-unmarked', authorize('admin', 'principal', 'incharge'), (req, res, next) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
  const target = { class: str(body.class, 40), section: str(body.section, 20), message: str(body.message, 500) };
  remindUnmarkedAttendance(buildAuthContext(req.user!, req.ip ?? undefined), new Date(), target)
    .then((result) => sendSuccess(res, result))
    .catch(next);
});
// Who may mark which class: the principal appoints a teacher for a class (a
// day or a run of days), first-period substitutes get access automatically.
const canAppoint = authorize('admin', 'principal', 'incharge');
router.get('/markers', canAppoint, wrap((req) => attendanceMarkerService.list(req.query, ctxOf(req))));
router.post('/markers', canAppoint, wrap((req) => attendanceMarkerService.appoint(req.body, ctxOf(req)), 201));
router.delete('/markers/:id', canAppoint, wrap((req) => attendanceMarkerService.revoke(String(req.params.id), ctxOf(req))));
router.get('/my-duties', authorize('teacher'), wrap((req) => attendanceMarkerService.myDuties(req.query, ctxOf(req))));
router.post('/half-day', authorize('admin', 'principal', 'teacher', 'reception'), attendanceController.markHalfDay);
router.get('/summary',                           attendanceController.getSummary);
router.get('/class-overview',                    attendanceController.getClassOverview);
router.get('/teacher-overview',                  attendanceController.getTeacherOverview);
router.get('/class/:class/:section',             attendanceController.getClassAttendance);
router.get('/student/:studentId',                attendanceController.getStudentHistory);

// Generic resource routes
router.post('/',                                 canWriteAttendance, attendanceController.markSingle);
router.get('/',                                  attendanceController.list);
router.get('/:id',                               attendanceController.getById);
router.patch('/:id',                             canWriteAttendance, attendanceController.update);
router.delete('/:id', authorize('admin'),        attendanceController.deleteRecord);

export default router;
