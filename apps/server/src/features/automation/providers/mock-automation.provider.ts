import { IAutomationProvider, AutomationDispatchPayload } from './automation-provider.interface';
import { AutomationJob, IAutomationJob } from '../automation.model';
import { Communication } from '../../communications/communication.model';
import { logger } from '../../../lib/logger';

// ── Test result ───────────────────────────────────────────────────────────────
// No made-up conversation: a test call says plainly that nobody was called, so
// it can never be mistaken for a parent's answer in the call report.
const TEST_RESULT = {
  summary: 'Test call: calling is not connected, so no real call was placed.',
  recommendation: '',
  nextFollowUp: '',
};

// ── Mock Provider ─────────────────────────────────────────────────────────────

/**
 * Development-only automation provider.
 * Simulates job completion after a short delay by writing directly to MongoDB.
 * In production, n8nAutomationProvider is used instead.
 */
export const mockAutomationProvider: IAutomationProvider = {
  name: 'mock',

  supports(type): boolean {
    return type === 'VOICE_CALL';
  },

  dispatch(data: AutomationDispatchPayload, _job: IAutomationJob): void {
    const delay = 3_500 + Math.random() * 1_500;

    setTimeout(() => {
      void (async () => {
        try {
          const result = TEST_RESULT;

          const now = new Date();

          // Update the AutomationJob
          await AutomationJob.findByIdAndUpdate(data.jobId, {
            $set: {
              status: 'COMPLETED',
              completedAt: now,
              result: {
                summary: result.summary,
                recommendation: result.recommendation,
                nextFollowUp: result.nextFollowUp,
              },
            },
          });

          // Update the linked Communication record if present
          const jobDoc = await AutomationJob.findById(data.jobId).lean();
          if (jobDoc?.referenceType === 'communication' && jobDoc.referenceId) {
            await Communication.findByIdAndUpdate(jobDoc.referenceId, {
              $set: { status: 'COMPLETED', summary: result.summary },
            });
          }

          // A broadcast: every parent's call record gets the same test result.
          if (jobDoc?.referenceType === 'campaign' && typeof data.payload.campaignId === 'string') {
            await Communication.updateMany(
              { campaignId: data.payload.campaignId, type: 'call', status: 'PENDING' },
              { $set: { status: 'COMPLETED', summary: result.summary } },
            );
          }

          logger.info('[MockAutomationProvider] Simulated job completed', { jobId: data.jobId });
        } catch (err) {
          logger.error('[MockAutomationProvider] Simulation failed', { jobId: data.jobId, err });
        }
      })();
    }, delay);
  },
};
