import { NotificationLog, INotificationLog, NotificationStatus } from './notification-log.model';
import { NotificationChannel, NotificationType } from './notification-types';
import type { WhatsAppCharge } from './whatsapp-cost';

export interface FindLogsOptions {
  page?: number;
  limit?: number;
  notificationType?: NotificationType;
  channel?: NotificationChannel;
  status?: NotificationStatus;
  search?: string;
  bulkJobId?: string;
}

export interface PaginatedLogs {
  logs: INotificationLog[];
  total: number;
  page: number;
  limit: number;
}

export interface CreateLogInput {
  schoolId: string;
  notificationType: NotificationType;
  channel: NotificationChannel;
  recipientName?: string;
  studentId?: string;
  parentName?: string;
  phoneNumber?: string;
  status: NotificationStatus;
  sentAt?: Date;
  errorMessage?: string;
  /** Meta's id for the message. Its delivered/read reports are matched on this. */
  metaMessageId?: string;
  waCategory?: string;
  costInr?: number;
  costConfirmed?: boolean;
  payload: Record<string, unknown>;
  bulkJobId?: string;
  sourceId?: string;
  createdBy: string;
}

export const notificationLogRepository = {
  async create(data: CreateLogInput): Promise<INotificationLog> {
    return NotificationLog.create(data);
  },

  async findById(id: string, schoolId: string): Promise<INotificationLog | null> {
    return NotificationLog.findOne({ _id: id, schoolId });
  },

  async findByMetaMessageId(metaMessageId: string): Promise<INotificationLog | null> {
    return NotificationLog.findOne({ metaMessageId });
  },

  /** Idempotency lookup — see the sourceId field/index on the NotificationLog model. */
  async findBySource(schoolId: string, notificationType: NotificationType, sourceId: string): Promise<INotificationLog | null> {
    return NotificationLog.findOne({ schoolId, notificationType, sourceId });
  },

  async findAll(schoolId: string, opts: FindLogsOptions = {}): Promise<PaginatedLogs> {
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(200, Math.max(1, opts.limit ?? 20));
    const skip = (page - 1) * limit;

    const query: Record<string, unknown> = { schoolId };
    if (opts.notificationType) query.notificationType = opts.notificationType;
    if (opts.channel) query.channel = opts.channel;
    if (opts.status) query.status = opts.status;
    if (opts.bulkJobId) query.bulkJobId = opts.bulkJobId;
    if (opts.search?.trim()) {
      const regex = new RegExp(opts.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ recipientName: regex }, { parentName: regex }, { phoneNumber: regex }];
    }

    const [logs, total] = await Promise.all([
      NotificationLog.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
      NotificationLog.countDocuments(query),
    ]);

    return { logs, total, page, limit };
  },

  async findFailed(schoolId: string, limit = 100): Promise<INotificationLog[]> {
    return NotificationLog.find({ schoolId, status: 'FAILED' }).sort({ createdAt: -1 }).limit(limit);
  },

  async markSent(id: string, providerMessageId?: string, charge?: WhatsAppCharge): Promise<INotificationLog | null> {
    return NotificationLog.findByIdAndUpdate(
      id,
      { $set: { status: 'SENT', sentAt: new Date(), metaMessageId: providerMessageId, ...charge } },
      { new: true },
    );
  },

  async markFailed(id: string, errorMessage: string): Promise<INotificationLog | null> {
    return NotificationLog.findByIdAndUpdate(
      id,
      { $set: { status: 'FAILED', errorMessage }, $inc: { retryCount: 1 } },
      { new: true },
    );
  },

  /** Records the outcome of a re-attempted send (e.g. FeeReceiptNotificationService's
   *  retry, which regenerates the attachment/media rather than replaying a stale
   *  payload) — always increments retryCount, and merges extra fields (mediaId,
   *  templateName, providerMessageId) into payload for audit visibility. */
  async recordRetryAttempt(
    id: string,
    outcome: { success: boolean; providerMessageId?: string; errorMessage?: string; payload?: Record<string, unknown>; charge?: WhatsAppCharge },
  ): Promise<INotificationLog | null> {
    return NotificationLog.findByIdAndUpdate(
      id,
      {
        $set: {
          status: outcome.success ? 'SENT' : 'FAILED',
          ...(outcome.success ? { sentAt: new Date(), metaMessageId: outcome.providerMessageId, ...outcome.charge } : {}),
          errorMessage: outcome.errorMessage,
          ...(outcome.payload ? { payload: outcome.payload } : {}),
        },
        $inc: { retryCount: 1 },
      },
      { new: true },
    );
  },

  /**
   * Applies one of Meta's reports. They can arrive late or out of order, so a status only ever moves
   * forward: a "delivered" that comes after "read" adds its time and price but does not undo the "read".
   */
  async updateDeliveryStatus(
    metaMessageId: string,
    status: Extract<NotificationStatus, 'SENT' | 'DELIVERED' | 'READ' | 'FAILED'>,
    details: { errorMessage?: string; charge?: WhatsAppCharge | null } = {},
  ): Promise<INotificationLog | null> {
    const movesFrom: Record<typeof status, NotificationStatus[]> = {
      SENT: ['QUEUED'], DELIVERED: ['QUEUED', 'SENT', 'FAILED'], READ: ['QUEUED', 'SENT', 'DELIVERED', 'FAILED'], FAILED: ['QUEUED', 'SENT'],
    };
    const timestampField = status === 'DELIVERED' ? 'deliveredAt' : status === 'READ' ? 'readAt' : undefined;
    return NotificationLog.findOneAndUpdate(
      { metaMessageId },
      [{
        $set: {
          status: { $cond: [{ $in: ['$status', movesFrom[status]] }, status, '$status'] },
          updatedAt: '$$NOW',
          ...(timestampField ? { [timestampField]: { $ifNull: [`$${timestampField}`, '$$NOW'] } } : {}),
          ...(details.errorMessage ? { errorMessage: { $literal: details.errorMessage } } : {}),
          ...(details.charge ? { waCategory: { $literal: details.charge.waCategory }, costInr: details.charge.costInr, costConfirmed: true } : {}),
        },
      }],
      { new: true },
    );
  },

  async countByStatusSince(schoolId: string, since: Date): Promise<Record<string, number>> {
    const rows = await NotificationLog.aggregate<{ _id: string; count: number }>([
      { $match: { schoolId, createdAt: { $gte: since } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    return Object.fromEntries(rows.map((r) => [r._id, r.count]));
  },

  async countTotalSince(schoolId: string, since: Date): Promise<number> {
    return NotificationLog.countDocuments({ schoolId, createdAt: { $gte: since } });
  },

  async recent(schoolId: string, limit = 20): Promise<INotificationLog[]> {
    return NotificationLog.find({ schoolId }).sort({ createdAt: -1 }).limit(limit);
  },
};
