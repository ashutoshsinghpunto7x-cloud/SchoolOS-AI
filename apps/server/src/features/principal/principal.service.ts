import { principalRepository } from './principal.repository';
import { feeRepository } from '../fees/fee.repository';
import { feeService } from '../fees/fee.service';
import { currentAcademicYear } from '../../lib/academic-year';
import { attendanceRepository } from '../attendance/attendance.repository';
import { leaveRequestRepository } from '../leave-requests/leave-request.repository';
import { logger } from '../../lib/logger';
import type { PrincipalDashboardData, PrincipalAlert, TeachersSummaryData } from '@schoolos/types';

// ── Thresholds ────────────────────────────────────────────────────────────────

const ATTENDANCE_WARN_THRESHOLD  = 85;
const ATTENDANCE_CRIT_THRESHOLD  = 75;
const UPCOMING_EVENT_ALERT_DAYS  = 2;

// ── Alert generation ──────────────────────────────────────────────────────────

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "02 Dec 2026, 09:30:00" (hh:mm:ss) — or "02 Dec 2026 (all day)" when the event has no time.
 *  Event dates are stored as the calendar day at 00:00 UTC, so UTC parts are the right ones. */
function formatEventWhen(startDate: string | Date, startTime?: string): string {
  const d = new Date(startDate);
  if (Number.isNaN(d.getTime())) return String(startDate);
  const day = `${String(d.getUTCDate()).padStart(2, '0')} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  if (!startTime) return `${day} (all day)`;
  const hhmmss = /^\d{2}:\d{2}$/.test(startTime) ? `${startTime}:00` : startTime;
  return `${day}, ${hhmmss}`;
}

function buildAlerts(data: Omit<PrincipalDashboardData, 'alerts' | 'generatedAt'>): PrincipalAlert[] {
  const alerts: PrincipalAlert[] = [];

  // Attendance
  const rate = data.attendance.today.attendanceRate;
  if (data.attendance.today.total > 0) {
    if (rate < ATTENDANCE_CRIT_THRESHOLD) {
      alerts.push({
        id: 'alert_low_attendance_crit',
        type: 'low_attendance',
        severity: 'critical',
        title: 'Critically Low Attendance',
        message: `Today's attendance is ${rate}%, well below the ${ATTENDANCE_CRIT_THRESHOLD}% threshold.`,
        actionUrl: '/attendance',
      });
    } else if (rate < ATTENDANCE_WARN_THRESHOLD) {
      alerts.push({
        id: 'alert_low_attendance_warn',
        type: 'low_attendance',
        severity: 'warning',
        title: 'Low Attendance Today',
        message: `Today's attendance is ${rate}%, below the ${ATTENDANCE_WARN_THRESHOLD}% target.`,
        actionUrl: '/attendance',
      });
    }
  }

  // Pending follow-ups in admissions
  if (data.admissions.pendingFollowUp > 0) {
    alerts.push({
      id: 'alert_pending_followup',
      type: 'pending_followup',
      severity: 'warning',
      title: 'Pending Admission Follow-ups',
      message: `${data.admissions.pendingFollowUp} enquir${data.admissions.pendingFollowUp > 1 ? 'ies require' : 'y requires'} follow-up today.`,
      actionUrl: '/enquiries',
    });
  }

  // Upcoming events within 2 days
  const soonEvents = data.upcomingEvents.filter((e) => {
    const diff = (new Date(e.startDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    return diff <= UPCOMING_EVENT_ALERT_DAYS;
  });
  for (const ev of soonEvents) {
    alerts.push({
      id: `alert_event_${ev.id}`,
      type: 'upcoming_event',
      severity: 'info',
      title: `Upcoming: ${ev.title}`,
      message: `Scheduled on ${formatEventWhen(ev.startDate, ev.startTime)}.`,
      actionUrl: `/calendar`,
    });
  }

  return alerts;
}

// ── Service ───────────────────────────────────────────────────────────────────

/** The home screen polls every 30 s from every open principal tab/device.
 *  A 10 s per-school window (plus sharing an in-flight build) turns N tabs
 *  into one set of eight aggregations, while a figure is never more than
 *  10 s behind. */
const DASHBOARD_TTL_MS = 10_000;
const dashboardCache = new Map<string, { at: number; value: Promise<PrincipalDashboardData> }>();

export function clearPrincipalDashboardCache(): void {
  dashboardCache.clear();
}

export const principalService = {
  getDashboard(schoolId: string): Promise<PrincipalDashboardData> {
    const hit = dashboardCache.get(schoolId);
    if (hit && Date.now() - hit.at < DASHBOARD_TTL_MS) return hit.value;
    const value = principalService.buildDashboard(schoolId);
    dashboardCache.set(schoolId, { at: Date.now(), value });
    value.catch(() => { if (dashboardCache.get(schoolId)?.value === value) dashboardCache.delete(schoolId); });
    return value;
  },

  async buildDashboard(schoolId: string): Promise<PrincipalDashboardData> {
    const today = attendanceRepository.todayString();

    // Run all aggregations in parallel for performance
    const [students, teachers, todayAttendance, weeklyAttendance, fees, admissions, timetable, upcomingEvents] =
      await Promise.all([
        principalRepository.getStudentStats(schoolId),
        principalRepository.countTeachersRoster(schoolId),
        attendanceRepository.getSummary(schoolId, { dateFrom: today, dateTo: today }),
        attendanceRepository.getSummary(schoolId, {
          dateFrom: attendanceRepository.daysAgoString(6),
          dateTo: today,
        }),
        // This academic year only, after the overdue sweep (F4): the same
        // figures the fee screens and the accountant see.
        feeService.ensureOverdueMarked().then(() => feeRepository.getSummary(schoolId, { academicYear: currentAcademicYear() })),
        principalRepository.getAdmissionStats(schoolId),
        principalRepository.getTimetableStats(schoolId),
        principalRepository.getUpcomingEvents(schoolId),
      ]);

    logger.info('Principal dashboard aggregated', { schoolId });

    const partial = {
      students,
      teachers,
      attendance: { today: todayAttendance, weeklyAvgRate: weeklyAttendance.attendanceRate },
      fees,
      admissions,
      timetable,
      upcomingEvents,
    };

    return {
      ...partial,
      alerts: buildAlerts(partial),
      generatedAt: new Date().toISOString(),
    };
  },

  async getTeachersSummary(schoolId: string, date?: string): Promise<TeachersSummaryData> {
    const targetDate = date ?? attendanceRepository.todayString();

    // presentCount comes from real Attendance Scanner check-ins
    // (StaffAttendanceRecord), not from Teacher.employmentStatus — that
    // roster field only tracks employment type (active/on-leave/applicant),
    // it was never meant to answer "did this teacher show up today" and
    // using it for that gave Daily Briefing, the AI Assistant, and School
    // Health three different, all-wrong answers to the same question.
    const [{ total, active }, approvedLeaves, presentCount] = await Promise.all([
      principalRepository.countTeachersRoster(schoolId),
      leaveRequestRepository.findApprovedForDate(schoolId, targetDate),
      principalRepository.countPresentTeachersToday(schoolId, targetDate),
    ]);

    const onLeave = approvedLeaves.map((l) => ({
      leaveRequestId: String((l as unknown as { _id: { toString(): string } })._id),
      teacherId: l.teacherId,
      teacherName: l.teacherName,
      leaveType: l.leaveType,
      dateFrom: l.dateFrom,
      dateTo: l.dateTo,
    }));

    return {
      date: targetDate,
      total,
      active,
      onLeave,
      presentCount,
    };
  },
};
