import { Request, Response, NextFunction } from 'express';
import { communicationService } from './communication.service';
import { sendSuccess, sendCreated, sendPaginated } from '../../lib/response';
import { buildAuthContext } from '../../lib/auth-context';
import { assertWhatsAppSendAllowed } from '../../lib/whatsapp-test-gate';

export const communicationController = {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const result = await communicationService.list(req.query, ctx);
      sendPaginated(res, result.data, result.meta);
    } catch (err) {
      next(err);
    }
  },

  async listByStudent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!);
      const data = await communicationService.listByStudent(req.params.studentId, ctx);
      sendSuccess(res, data, 'Communications fetched');
    } catch (err) {
      next(err);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!);
      const data = await communicationService.getById(req.params.id, ctx);
      sendSuccess(res, data, 'Communication fetched');
    } catch (err) {
      next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const data = await communicationService.update(req.params.id, req.body, ctx);
      sendSuccess(res, data, 'Communication updated');
    } catch (err) {
      next(err);
    }
  },

  async initiateCall(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const communication = await communicationService.initiateCall(req.body, ctx);
      sendCreated(res, communication, 'Call initiated');
    } catch (err) {
      next(err);
    }
  },

  async webhookCallback(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const secret = req.headers['x-automation-secret'] as string | undefined;
      const updated = await communicationService.handleWebhookCallback(req.body, secret);
      sendSuccess(res, updated, 'Communication updated via webhook');
    } catch (err) {
      next(err);
    }
  },

  async createNote(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const communication = await communicationService.createNote(req.body, ctx);
      sendCreated(res, communication, 'Note saved');
    } catch (err) {
      next(err);
    }
  },

  async sendWhatsApp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      assertWhatsAppSendAllowed(ctx.schoolId);
      const communication = await communicationService.sendWhatsApp(req.body, ctx);
      sendCreated(res, communication, 'WhatsApp recorded');
    } catch (err) {
      next(err);
    }
  },

  async bulkWhatsApp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const result = await communicationService.bulkWhatsApp(req.body, ctx);
      sendCreated(res, result, `WhatsApp queued for ${result.totalRecipients} parents`);
    } catch (err) {
      next(err);
    }
  },

  async bulkCall(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const result = await communicationService.bulkCall(req.body, ctx);
      sendCreated(res, result, `Voice call broadcast queued for ${result.totalRecipients} parents`);
    } catch (err) {
      next(err);
    }
  },

  async callReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      sendSuccess(res, await communicationService.callReport(req.query, ctx));
    } catch (err) {
      next(err);
    }
  },

  async broadcastTopics(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { describeTopics } = await import('./parent-broadcast');
      const { WHATSAPP_TEMPLATE_CATALOG } = await import('../communication/providers/whatsapp-template-catalog');
      const { NOTIFICATION_TYPES } = await import('../communication/notification-types');
      sendSuccess(res, {
        topics: describeTopics(),
        // Every WhatsApp template the school uses and whether Meta has approved it.
        templates: WHATSAPP_TEMPLATE_CATALOG.map((t) => ({
          name: t.name,
          notificationType: t.notificationType,
          label: NOTIFICATION_TYPES[t.notificationType]?.label ?? t.notificationType,
          approved: t.live,
        })),
      });
    } catch (err) {
      next(err);
    }
  },

  async credits(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const { AutomationJob } = await import('../automation/automation.model');
      const { env } = await import('../../config/env');

      const [voiceJobsCount, whatsappJobsCount] = await Promise.all([
        AutomationJob.countDocuments({ schoolId: ctx.schoolId, type: 'VOICE_CALL' }),
        AutomationJob.countDocuments({ schoolId: ctx.schoolId, type: 'WHATSAPP' }),
      ]);

      let elevenLabs: {
        configured: boolean;
        tier?: string;
        characterCount?: number;
        characterLimit?: number;
        remainingCharacters?: number;
        estimatedMinutesLeft?: number;
      } = { configured: Boolean(env.ELEVENLABS_API_KEY) };

      if (env.ELEVENLABS_API_KEY) {
        try {
          const resp = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
            headers: { 'xi-api-key': env.ELEVENLABS_API_KEY },
            signal: AbortSignal.timeout(5000),
          });
          if (resp.ok) {
            const sub = (await resp.json()) as {
              tier?: string;
              character_count?: number;
              character_limit?: number;
            };
            const used = sub.character_count ?? 0;
            const limit = sub.character_limit ?? 0;
            const remaining = Math.max(0, limit - used);
            elevenLabs = {
              configured: true,
              tier: sub.tier ?? 'standard',
              characterCount: used,
              characterLimit: limit,
              remainingCharacters: remaining,
              // Approx 900 spoken characters ≈ 1 minute of AI voice audio
              estimatedMinutesLeft: Math.round(remaining / 900),
            };
          }
        } catch {
          // Graceful fallback if ElevenLabs API is temporarily unreachable
        }
      }

      sendSuccess(res, {
        elevenLabs,
        providers: {
          n8n: Boolean(env.N8N_WEBHOOK_URL),
          whatsappCloud: Boolean(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID),
          vapi: Boolean(env.VAPI_API_KEY && env.VAPI_PHONE_NUMBER_ID),
          exotel: Boolean(process.env.EXOTEL_API_KEY && process.env.EXOTEL_SID),
          retell: Boolean(process.env.RETELL_API_KEY && process.env.RETELL_AGENT_ID),
        },
        usage: {
          voiceBroadcasts: voiceJobsCount,
          whatsappBroadcasts: whatsappJobsCount,
        },
      });
    } catch (err) {
      next(err);
    }
  },

  async broadcastJobs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const { AutomationJob } = await import('../automation/automation.model');
      const jobs = await AutomationJob.find({
        schoolId: ctx.schoolId,
        type: { $in: ['WHATSAPP', 'VOICE_CALL'] },
      })
        .sort({ createdAt: -1 })
        .limit(15)
        .lean();
      sendSuccess(res, { jobs });
    } catch (err) {
      next(err);
    }
  },

  async feeDefaulters(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const { FeeRecord } = await import('../fees/fee.model');
      const { Student } = await import('../students/student.model');

      const agg = await FeeRecord.aggregate<{
        _id: string;
        totalDue: number;
      }>([
        { $match: { schoolId: ctx.schoolId, isDeleted: false, balance: { $gt: 0 } } },
        { $group: { _id: '$studentId', totalDue: { $sum: '$balance' } } },
        { $sort: { totalDue: -1 } },
      ]);

      const ids = agg.map((a) => a._id);
      const students = ids.length
        ? await Student.find({ _id: { $in: ids }, schoolId: ctx.schoolId, isDeleted: false })
            .select('_id fullName class section fatherName motherName parentPhone alternatePhone')
            .lean<{
              _id: unknown;
              fullName: string;
              class: string;
              section?: string;
              fatherName?: string;
              motherName?: string;
              parentPhone?: string;
              alternatePhone?: string;
            }[]>()
        : [];

      const byId = new Map(students.map((s) => [String(s._id), s]));
      const defaulters = agg
        .map((row) => {
          const s = byId.get(String(row._id));
          if (!s) return null;
          return {
            studentId: String(s._id),
            studentName: s.fullName,
            className: s.class,
            section: s.section ?? '',
            parentName: s.fatherName || s.motherName || 'Parent',
            parentPhone: s.parentPhone || s.alternatePhone || '',
            totalDue: row.totalDue,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x && x.parentPhone));

      sendSuccess(res, { defaulters });
    } catch (err) {
      next(err);
    }
  },

  async absentToday(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ctx = buildAuthContext(req.user!, req.ip ?? undefined);
      const { Attendance } = await import('../attendance/attendance.model');
      const { Student } = await import('../students/student.model');
      const { attendanceRepository } = await import('../attendance/attendance.repository');
      // India calendar day: a UTC date is still yesterday until 05:30 IST.
      const today = attendanceRepository.todayString();

      const absentRows = await Attendance.find({
        schoolId: ctx.schoolId,
        date: today,
        status: 'absent',
        isDeleted: false,
      })
        .select('studentId')
        .lean<{ studentId: string }[]>();

      const ids = Array.from(new Set(absentRows.map((r) => String(r.studentId))));
      const students = ids.length
        ? await Student.find({
            _id: { $in: ids },
            schoolId: ctx.schoolId,
            isDeleted: false,
            admissionStatus: { $in: ['active', 'enrolled'] },
          })
            .select('_id fullName class section fatherName motherName parentPhone alternatePhone')
            .sort({ fullName: 1 })
            .lean<{
              _id: unknown;
              fullName: string;
              class: string;
              section?: string;
              fatherName?: string;
              motherName?: string;
              parentPhone?: string;
              alternatePhone?: string;
            }[]>()
        : [];

      const absentStudents = students
        .map((s) => ({
          studentId: String(s._id),
          studentName: s.fullName,
          className: s.class,
          section: s.section ?? '',
          parentName: s.fatherName || s.motherName || 'Parent',
          parentPhone: s.parentPhone || s.alternatePhone || '',
        }))
        .filter((s) => Boolean(s.parentPhone));

      sendSuccess(res, { date: today, absentStudents });
    } catch (err) {
      next(err);
    }
  },
};
