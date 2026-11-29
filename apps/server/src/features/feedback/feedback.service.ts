import { z } from 'zod';
import { AuthContext } from '../../lib/auth-context';
import { NotFoundError } from '../../middlewares/errorHandler';
import { SchoolSettings } from '../school-settings/school-settings.model';
import { notificationService } from '../notifications/notification.service';
import { Feedback } from './feedback.model';

export const createFeedbackSchema = z.object({
  category: z.enum(['issue', 'suggestion', 'other']).default('issue'),
  message: z.string().trim().min(3, 'Please write a few words').max(4000),
  page: z.string().trim().max(300).optional(),
  viaVoice: z.boolean().optional(),
});

export const listFeedbackSchema = z.object({
  status: z.enum(['new', 'in_progress', 'resolved']).optional(),
  category: z.enum(['issue', 'suggestion', 'other']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const updateFeedbackSchema = z.object({
  status: z.enum(['new', 'in_progress', 'resolved']).optional(),
  opsNote: z.string().trim().max(2000).optional(),
});

export const replyFeedbackSchema = z.object({
  reply: z.string().trim().min(2, 'Write a reply').max(2000),
  markResolved: z.boolean().optional(),
});

export const feedbackService = {
  /** The caller's own feedback, with any replies. */
  async listMine(ctx: AuthContext) {
    return Feedback.find({ userId: ctx.userId }).sort({ createdAt: -1 }).limit(20)
      .select('category message status reply repliedAt createdAt').lean();
  },

  /** Ops Centre: reply to the sender — saved on the record and pushed to them as a notification. */
  async reply(id: string, input: z.infer<typeof replyFeedbackSchema>, ctx: AuthContext) {
    const doc = await Feedback.findByIdAndUpdate(
      id,
      {
        $set: {
          reply: input.reply,
          repliedAt: new Date(),
          repliedBy: ctx.displayName,
          ...(input.markResolved ? { status: 'resolved' } : {}),
        },
      },
      { new: true },
    ).lean();
    if (!doc) throw new NotFoundError('Feedback not found');
    // Ops staff have no school of their own — deliver into the sender's school.
    await notificationService.sendToUser(
      {
        recipientUserId: doc.userId,
        type: 'message',
        title: 'SchoolOS replied to your feedback',
        body: input.reply,
        payload: { feedbackId: String(doc._id) },
      },
      { ...ctx, schoolId: doc.schoolId, displayName: 'SchoolOS Team' },
    );
    return doc;
  },

  async create(input: z.infer<typeof createFeedbackSchema>, ctx: AuthContext) {
    const settings = await SchoolSettings.findOne({ schoolId: ctx.schoolId }).select('schoolName').lean();
    return Feedback.create({
      schoolId: ctx.schoolId,
      schoolName: settings?.schoolName ?? '',
      userId: ctx.userId,
      userName: ctx.displayName,
      role: ctx.role,
      category: input.category,
      message: input.message,
      page: input.page,
      viaVoice: input.viaVoice ?? false,
    });
  },

  /** Ops Centre: every school's feedback, newest first. */
  async list(query: z.infer<typeof listFeedbackSchema>) {
    const filter: Record<string, unknown> = {};
    if (query.status) filter.status = query.status;
    if (query.category) filter.category = query.category;
    const [data, total, newCount] = await Promise.all([
      Feedback.find(filter).sort({ createdAt: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
      Feedback.countDocuments(filter),
      Feedback.countDocuments({ status: 'new' }),
    ]);
    return { data, total, newCount, page: query.page, limit: query.limit };
  },

  async update(id: string, input: z.infer<typeof updateFeedbackSchema>) {
    const doc = await Feedback.findByIdAndUpdate(id, { $set: input }, { new: true }).lean();
    if (!doc) throw new NotFoundError('Feedback not found');
    return doc;
  },
};
