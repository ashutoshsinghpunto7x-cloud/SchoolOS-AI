import * as Sentry from '@sentry/node';
import app from './app';
import { env } from './config/env';
import { connectDatabase, disconnectDatabase } from './config/database';
import { logger } from './lib/logger';
import { startMockTestScheduler } from './features/mock-tests/mock-test-scheduler.job';
import { startReceptionTaskAutoScheduler } from './features/reception-tasks/reception-task-auto.job';
import { startFollowUpAutoScheduler } from './features/follow-ups/follow-up-auto.job';
import { startPlanAlertScheduler } from './features/academic-plan/plan-alert.job';
import { startWeeklyTaskReminderScheduler } from './features/academic-plan/weekly-task-reminder.job';
import { startAttendanceReminderScheduler } from './features/attendance/attendance-reminder.job';
import { startPersonalTaskReminderScheduler } from './features/personal-tasks/personal-task-reminder.job';
import { resumeStuckBulkJobs } from './features/communication/queue/bulk-processor';
import { startFeeReminderAutoScheduler } from './features/communication/fee-reminder-auto.job';
import { ensureDefaultFeatures } from './features/feature-flags/feature-flag.defaults';

const start = async (): Promise<void> => {
  await connectDatabase();
  // Make sure Ops Center has a switch for every flag the app ships (never overwrites existing ones).
  await ensureDefaultFeatures();
  startMockTestScheduler();
  startReceptionTaskAutoScheduler();
  startFollowUpAutoScheduler();
  startPlanAlertScheduler();
  startWeeklyTaskReminderScheduler();
  startAttendanceReminderScheduler();
  startPersonalTaskReminderScheduler();
  startFeeReminderAutoScheduler();
  // Picks back up any bulk send left mid-run by a crash/restart on this or
  // another instance — see bulk-processor.ts#resumeStuckBulkJobs.
  resumeStuckBulkJobs().catch((err) => logger.error('[BulkProcessor] Startup resume scan failed', { err }));

  const server = app.listen(Number(env.PORT), () => {
    logger.info(`SchoolOS AI Server started`, {
      port: env.PORT,
      environment: env.NODE_ENV,
      health: `http://localhost:${env.PORT}/api/v1/health`,
    });
  });

  // keepAliveTimeout must exceed the load balancer's idle timeout (Render's is
  // ~60s) so Render never reuses a connection this process has already closed,
  // which surfaces to clients as random connection-reset errors under load.
  // headersTimeout must stay above keepAliveTimeout (Node requirement).
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const shutdown = async (signal: string): Promise<void> => {
    logger.info(`${signal} received — shutting down gracefully`);
    server.close(async () => {
      await disconnectDatabase();
      logger.info('Server shut down cleanly');
      await Sentry.close(2000);
      process.exit(0);
    });

    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { reason });
    Sentry.captureException(reason);
  });

  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception', { error: error.message, stack: error.stack });
    Sentry.captureException(error);
    void Sentry.close(2000).finally(() => process.exit(1));
  });
};

start().catch((error) => {
  logger.error('Server failed to start', { error });
  process.exit(1);
});
