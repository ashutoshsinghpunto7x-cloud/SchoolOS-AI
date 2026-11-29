import cron from 'node-cron';
import { logger } from '../../lib/logger';
import { withLeaderLock } from '../../lib/redis-lock';
import { SchoolSettings } from '../school-settings/school-settings.model';
import { Notification } from '../notifications/notification.model';
import { notificationService } from '../notifications/notification.service';
import { academicPlanRepository } from './academic-plan.repository';
import { periodRanges, schoolDateKey } from './academic-plan.util';

const LEADER_LOCK_KEY = 'locks:weekly-task-reminder';
const LEADER_LOCK_TTL_SECONDS = 600;

/** Notifies each teacher who still has un-ticked lessons in the current
 *  Monday-Sunday week. One reminder per teacher per week (the weekKey in the
 *  payload makes a re-run or a restart harmless). Exported for manual runs. */
export async function runWeeklyTaskReminders(now = new Date()): Promise<{ teachersReminded: number }> {
  const [weekFrom, weekTo] = periodRanges(now).week;
  const [plans, schools] = await Promise.all([
    academicPlanRepository.findAll(),
    SchoolSettings.find({ isTestTenant: false }).select('schoolId').lean() as unknown as Promise<{ schoolId: string }[]>,
  ]);
  const realSchools = new Set(schools.map((s) => s.schoolId));

  // schoolId -> teacherId -> pending lesson count this week
  const pending = new Map<string, Map<string, number>>();
  for (const plan of plans) {
    if (!realSchools.has(plan.schoolId) || !plan.teacherId) continue;
    const count = plan.days.filter((d) => {
      const key = schoolDateKey(new Date(d.date));
      return d.blockType === 'teach' && d.status === 'pending' && key >= weekFrom && key <= weekTo;
    }).length;
    if (count === 0) continue;
    const byTeacher = pending.get(plan.schoolId) ?? new Map<string, number>();
    byTeacher.set(plan.teacherId, (byTeacher.get(plan.teacherId) ?? 0) + count);
    pending.set(plan.schoolId, byTeacher);
  }

  let reminded = 0;
  for (const [schoolId, byTeacher] of pending) {
    for (const [teacherId, count] of byTeacher) {
      const already = await Notification.exists({
        recipientUserId: teacherId, type: 'planner_reminder', 'payload.weekKey': weekFrom, 'payload.kind': 'weekly_tasks',
      });
      if (already) continue;
      await notificationService.sendToUser({
        recipientUserId: teacherId,
        type: 'planner_reminder',
        title: 'Weekly tasks reminder',
        body: `You have ${count} lesson${count > 1 ? 's' : ''} not ticked off this week. Open My checklist to finish them.`,
        payload: { kind: 'weekly_tasks', weekKey: weekFrom, pendingCount: count },
      }, { userId: 'system', schoolId, displayName: 'SchoolOS AI Planner', role: 'system' });
      reminded += 1;
    }
  }
  return { teachersReminded: reminded };
}

/** Fridays 14:00 IST - late enough in the week for the count to be meaningful,
 *  early enough that teachers can still tick off or reschedule before the weekend. */
export function startWeeklyTaskReminderScheduler(): void {
  cron.schedule('0 14 * * 5', () => {
    withLeaderLock(LEADER_LOCK_KEY, LEADER_LOCK_TTL_SECONDS, async () => {
      const result = await runWeeklyTaskReminders();
      logger.info('[WeeklyTaskReminder] Run complete', result);
    }).catch((err) => logger.error('[WeeklyTaskReminder] Scheduled run failed', { err }));
  }, { timezone: 'Asia/Kolkata' });
  logger.info('[WeeklyTaskReminder] Scheduler registered (Fridays 14:00 IST)');
}
