import cron from 'node-cron';
import { logger } from '../../lib/logger';
import { withLeaderLock } from '../../lib/redis-lock';
import { isWhatsAppSendAllowed } from '../../lib/whatsapp-test-gate';
import type { AuthContext } from '../../lib/auth-context';
import { SchoolSettings } from '../school-settings/school-settings.model';
import { BulkSendJob } from './bulk-send-job.model';
import { feeNotificationService } from './fee-notification.service';

const LEADER_LOCK_KEY = 'locks:fee-reminder-auto';
const LEADER_LOCK_TTL_SECONDS = 900;
const SYSTEM = { userId: 'system', displayName: 'SchoolOS (automatic fee reminder)', role: 'system' } as const;

/** Whether a school's automatic fee reminder is due today. Pure, for tests. */
export function feeReminderDueToday(
  cs: { feeReminderAutoNotify?: boolean; feeReminderDayOfMonth?: number } | undefined,
  istDay: number,
): boolean {
  if (!cs?.feeReminderAutoNotify) return false;
  return istDay === (cs.feeReminderDayOfMonth ?? 5);
}

/**
 * Sends the fee reminder (each child's unpaid amount due by today) for every
 * real school that turned "Automatic fee reminders" on, on its chosen day of
 * the month. Once per school per day, however often it runs. Exported for
 * manual runs.
 */
export async function runAutoFeeReminders(now = new Date()): Promise<{ schools: number; queued: number }> {
  const dateKey = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const istDay = Number(dateKey.slice(8, 10));
  const schools = await SchoolSettings.find({ isTestTenant: false, 'communicationSettings.feeReminderAutoNotify': true })
    .select('schoolId communicationSettings')
    .lean<Array<{ schoolId: string; communicationSettings?: { feeReminderAutoNotify?: boolean; feeReminderDayOfMonth?: number } }>>();

  let count = 0;
  let queued = 0;
  for (const s of schools) {
    if (!feeReminderDueToday(s.communicationSettings, istDay)) continue;
    if (!isWhatsAppSendAllowed(s.schoolId)) continue;
    const already = await BulkSendJob.exists({ schoolId: s.schoolId, notificationType: 'FEE_REMINDER', contextDate: dateKey });
    if (already) continue;
    count += 1;
    try {
      const ctx: AuthContext = { ...SYSTEM, schoolId: s.schoolId };
      const r = await feeNotificationService.sendFeeReminders({ dueBefore: dateKey }, ctx, dateKey);
      queued += r.totalStudents;
    } catch (err) {
      logger.error('[FeeReminderAuto] School run failed', { schoolId: s.schoolId, err });
    }
  }
  return { schools: count, queued };
}

export function startFeeReminderAutoScheduler(): void {
  cron.schedule('30 10 * * *', () => {
    withLeaderLock(LEADER_LOCK_KEY, LEADER_LOCK_TTL_SECONDS, async () => {
      const result = await runAutoFeeReminders();
      logger.info('[FeeReminderAuto] Run complete', result);
    }).catch((err) => logger.error('[FeeReminderAuto] Scheduled run failed', { err }));
  }, { timezone: 'Asia/Kolkata' });
  logger.info('[FeeReminderAuto] Scheduler registered (daily 10:30 IST, sends on each school\'s chosen day)');
}
