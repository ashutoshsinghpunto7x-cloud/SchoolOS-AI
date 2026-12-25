import { classNameVariants } from '../../lib/class-name';
import { communicationRepository, PaginatedCommunications, FindAllOptions } from './communication.repository';
import {
  initiateCallSchema,
  createNoteSchema,
  sendWhatsAppSchema,
  bulkWhatsAppSchema,
  callReportQuerySchema,
  bulkCallSchema,
  webhookCallbackSchema,
  updateCommunicationSchema,
  listQuerySchema,
} from './communication.validation';
import { Student, IStudent } from '../students/student.model';
import { Attendance } from '../attendance/attendance.model';
import { attendanceRepository } from '../attendance/attendance.repository';
import { NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import { ICommunication } from './communication.model';
import { env } from '../../config/env';
import { logger } from '../../lib/logger';
import { AuthContext } from '../../lib/auth-context';
import { auditService } from '../audit/audit.service';
import { automationService } from '../automation/automation.service';
import { communicationEngineService } from '../communication/communication-engine.service';
import { attendanceNotificationService } from '../communication/attendance-notification.service';
import { feeNotificationService } from '../communication/fee-notification.service';
import { assertWhatsAppSendAllowed } from '../../lib/whatsapp-test-gate';
import { planBroadcast } from './parent-broadcast';
import { buildCallReport, CallReport } from './call-report';
import { Communication } from './communication.model';
import { Types } from 'mongoose';

export interface BulkWhatsAppResult {
  /** The WhatsApp engine's bulk job — poll GET /communication/jobs/:id for sent/failed/skipped. */
  jobId: string | null;
  totalRecipients: number;
  provider: string;
  delivery: 'template' | 'text';
  templateName?: string;
  note: string;
  /** Absent alert only: parents left out because they were told today already. */
  alreadyTold?: number;
}
import { aiService } from '../ai/ai.service';
import { twilioWhatsAppProvider, isTwilioConfigured } from './providers/twilio-whatsapp.provider';
import { whatsAppCloudLegacyProvider, isWhatsAppCloudConfigured } from './providers/whatsapp-cloud.provider';
import { eq } from '../../lib/mongo-eq';

// ── Service ───────────────────────────────────────────────────────────────────

export const communicationService = {
  async list(rawQuery: unknown, ctx: AuthContext): Promise<PaginatedCommunications> {
    const opts = listQuerySchema.parse(rawQuery);
    const options: FindAllOptions = {
      page: opts.page,
      limit: opts.limit,
      search: opts.search,
      type: opts.type,
      status: opts.status,
      sortOrder: opts.sortOrder,
    };
    return communicationRepository.findAll(ctx.schoolId, options);
  },

  async listByStudent(studentId: string, ctx: AuthContext): Promise<ICommunication[]> {
    return communicationRepository.findByStudent(studentId, ctx.schoolId);
  },

  async getById(id: string, ctx: AuthContext): Promise<ICommunication> {
    const comm = await communicationRepository.findById(id, ctx.schoolId);
    if (!comm) throw new NotFoundError('Communication');
    return comm;
  },

  async update(id: string, rawInput: unknown, ctx: AuthContext): Promise<ICommunication> {
    const data = updateCommunicationSchema.parse(rawInput);
    if (!Object.keys(data).length) throw new ValidationError('No fields to update');

    const updated = await communicationRepository.updateById(id, data, ctx.schoolId);
    if (!updated) throw new NotFoundError('Communication');

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'comm.updated',
      resource: 'communications',
      resourceId: id,
      details: { fields: Object.keys(data) },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });

    return updated;
  },

  async initiateCall(rawInput: unknown, ctx: AuthContext): Promise<ICommunication> {
    const { studentId } = initiateCallSchema.parse(rawInput);

    // Tenant isolation: a student id from another school must look like "not found".
    const student = await Student.findOne({ _id: eq(studentId), schoolId: ctx.schoolId }).lean<IStudent>();
    if (!student) throw new NotFoundError('Student');

    const useDirectVapi = aiService.isVapiActive();
    const provider = useDirectVapi || env.N8N_WEBHOOK_URL ? 'vapi' : 'mock';
    if (provider === 'mock' && env.NODE_ENV === 'production') {
      throw new ValidationError('Voice calls are not connected yet: no calling service is set up for this school, so no call was placed.');
    }

    // 1. Create the communication record immediately so the UI has something to show
    const communication = await communicationRepository.create({
      studentId,
      type: 'call',
      status: 'PENDING',
      provider,
      direction: 'outbound',
      title: `AI Call — ${student.fatherName}`,
      summary: '',
      schoolId: ctx.schoolId,
      createdBy: ctx.displayName,
    });

    const commId = communication._id.toString();

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'comm.created',
      resource: 'communications',
      resourceId: commId,
      details: { type: 'call', studentId, provider },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });

    if (useDirectVapi) {
      // 2a. Direct Vapi path: AI Service manages the full call lifecycle
      aiService.initiateVoiceCall({
        commId,
        studentId,
        studentName: student.fullName,
        parentName: student.fatherName ?? '',
        parentPhone: student.parentPhone ?? '',
        className: student.class,
        staffName: ctx.displayName,
        triggeredBy: ctx.userId,
        schoolId: ctx.schoolId,
      }).catch((err) => {
        logger.error('Failed to initiate AI voice call via Vapi', { commId, err });
      });
    } else {
      // 2b. n8n/mock path: Automation service orchestrates via n8n (or mock simulation)
      automationService.dispatch({
        type: 'VOICE_CALL',
        payload: {
          communicationId: commId,
          studentId,
          studentName: student.fullName,
          parentName: student.fatherName,
          parentPhone: student.parentPhone,
          triggeredByName: ctx.displayName,
        },
        referenceId: commId,
        referenceType: 'communication',
        triggeredBy: ctx.userId,
        schoolId: ctx.schoolId,
        schoolName: env.SCHOOL_NAME,
      }).catch((err) => {
        logger.error('Failed to dispatch automation job for call', { commId, err });
      });
    }

    return communication;
  },

  /**
   * Legacy webhook handler — kept for backward compatibility with existing n8n workflows
   * that still call POST /communications/webhook.
   * New workflows should use POST /automation/webhook instead.
   */
  async handleWebhookCallback(rawInput: unknown, secret?: string): Promise<ICommunication> {
    // Validate webhook secret when configured — mirrors automation.service.ts's
    // handleWebhook check. This endpoint has no JWT, so the secret is the only
    // thing standing between it and an unauthenticated caller.
    if (env.AUTOMATION_WEBHOOK_SECRET) {
      if (!secret || secret !== env.AUTOMATION_WEBHOOK_SECRET) {
        throw new ValidationError('Invalid webhook secret');
      }
    }

    const { communicationId, status, summary, recommendation, nextFollowUp, metadata } =
      webhookCallbackSchema.parse(rawInput);

    // Scope the update to the communication's own school so a forged/leaked id
    // can never cross a tenant boundary, even with a valid secret.
    const existing = await communicationRepository.findById(communicationId);
    if (!existing) throw new NotFoundError('Communication');

    const updated = await communicationRepository.updateById(
      communicationId,
      {
        status,
        ...(summary !== undefined && { summary }),
        ...(recommendation !== undefined && { recommendation }),
        ...(nextFollowUp !== undefined && { nextFollowUp }),
        // Merged, so a per-call update keeps the phone and audience written at dial time.
        ...(metadata !== undefined && { metadata: { ...(existing.metadata ?? {}), ...metadata } }),
      },
      existing.schoolId
    );

    if (!updated) throw new NotFoundError('Communication');

    logger.info('Legacy webhook callback processed', { communicationId, status });

    if (status === 'COMPLETED') {
      auditService.log({
        userId: 'system',
        userDisplayName: 'n8n Automation (legacy)',
        action: 'comm.completed',
        resource: 'communications',
        resourceId: communicationId,
        details: { status },
        schoolId: updated.schoolId,
      });
    } else if (status === 'FAILED' || status === 'CANCELLED') {
      auditService.log({
        userId: 'system',
        userDisplayName: 'n8n Automation (legacy)',
        action: status === 'FAILED' ? 'comm.failed' : 'comm.cancelled',
        resource: 'communications',
        resourceId: communicationId,
        details: { status },
        schoolId: updated.schoolId,
      });
    }

    return updated;
  },

  async createNote(rawInput: unknown, ctx: AuthContext): Promise<ICommunication> {
    const { studentId, note } = createNoteSchema.parse(rawInput);

    const communication = await communicationRepository.create({
      studentId,
      type: 'note',
      status: 'COMPLETED',
      provider: 'mock',
      direction: 'outbound',
      title: 'Note',
      message: note,
      summary: note,
      schoolId: ctx.schoolId,
      createdBy: ctx.displayName,
    });

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'comm.created',
      resource: 'communications',
      resourceId: communication._id.toString(),
      details: { type: 'note', studentId },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });

    return communication;
  },

  async sendWhatsApp(rawInput: unknown, ctx: AuthContext): Promise<ICommunication> {
    const { studentId, message } = sendWhatsAppSchema.parse(rawInput);

    // Tenant isolation: a student id from another school must look like "not found".
    const student = await Student.findOne({ _id: eq(studentId), schoolId: ctx.schoolId }).lean<IStudent>();
    if (!student) throw new NotFoundError('Student');

    // Meta WhatsApp Cloud API or n8n webhook or Twilio
    const useMeta   = isWhatsAppCloudConfigured();
    const useTwilio = !useMeta && isTwilioConfigured();
    const useN8n    = Boolean(env.N8N_WEBHOOK_URL);
    const provider  = useMeta || useN8n ? 'whatsapp-cloud' : useTwilio ? 'twilio' : 'mock';

    const communication = await communicationRepository.create({
      studentId,
      type: 'whatsapp',
      // Meta/Twilio/n8n send async — start as PENDING; mock completes instantly
      status: useMeta || useTwilio || useN8n ? 'PENDING' : 'COMPLETED',
      provider,
      direction: 'outbound',
      title: 'WhatsApp',
      message,
      summary: message,
      schoolId: ctx.schoolId,
      createdBy: ctx.displayName,
    });

    const commId = communication._id.toString();

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'comm.created',
      resource: 'communications',
      resourceId: commId,
      details: { type: 'whatsapp', studentId, provider },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });

    if (useMeta) {
      whatsAppCloudLegacyProvider.trigger({
        communicationId: commId,
        studentId,
        studentName: student.fullName,
        parentName: student.fatherName ?? '',
        parentPhone: student.parentPhone ?? '',
        schoolName: env.SCHOOL_NAME,
        type: 'whatsapp',
        message,
      });
    } else if (useTwilio) {
      twilioWhatsAppProvider.trigger({
        communicationId: commId,
        studentId,
        studentName: student.fullName,
        parentName: student.fatherName ?? '',
        parentPhone: student.parentPhone ?? '',
        schoolName: env.SCHOOL_NAME,
        type: 'whatsapp',
        message,
      });
    }

    if (useN8n) {
      automationService.dispatch({
        type: 'WHATSAPP',
        payload: {
          communicationId: commId,
          studentId,
          studentName: student.fullName,
          parentName: student.fatherName ?? student.motherName ?? '',
          parentPhone: student.parentPhone ?? student.alternatePhone ?? '',
          className: student.class,
          section: student.section,
          message,
          triggeredByName: ctx.displayName,
        },
        referenceId: commId,
        referenceType: 'communication',
        triggeredBy: ctx.userId,
        schoolId: ctx.schoolId,
        schoolName: env.SCHOOL_NAME,
      }).catch((err) => {
        logger.error('Failed to dispatch n8n WhatsApp job', { commId, err });
      });
    }

    return communication;
  },

  async resolveBroadcastStudents(
    schoolId: string,
    audience: 'all_parents' | 'class_parents' | 'absent_today' | 'fee_defaulters' | 'specific_student',
    className?: string,
    section?: string,
    studentIds?: string[],
  ): Promise<IStudent[]> {
    const filter: Record<string, unknown> = {
      schoolId,
      isDeleted: false,
      admissionStatus: { $in: ['active', 'enrolled'] },
    };
    if (studentIds && studentIds.length > 0) {
      filter._id = { $in: studentIds };
    } else if (audience === 'class_parents') {
      // No class named is nobody, never the whole school.
      if (!className?.trim()) return [];
      filter.class = { $in: classNameVariants(className) };
      if (section?.trim()) filter.section = section.trim().toUpperCase();
    } else if (audience === 'absent_today') {
      // Attendance is dated by the India calendar day; a UTC date is still
      // "yesterday" until 05:30 IST and would reach the wrong parents.
      const today = attendanceRepository.todayString();
      const absentRows = await Attendance.find({ schoolId, date: today, status: 'absent', isDeleted: false })
        .select('studentId')
        .lean<{ studentId: string }[]>();
      filter._id = { $in: absentRows.map((r) => r.studentId) };
    } else if (audience === 'fee_defaulters') {
      const { FeeRecord } = await import('../fees/fee.model');
      const defaulterIds = await FeeRecord.distinct('studentId', {
        schoolId,
        isDeleted: false,
        balance: { $gt: 0 },
      });
      filter._id = { $in: defaulterIds };
    }
    const students = await Student.find(filter).lean<IStudent[]>();
    return students.filter((s) => Boolean(s.parentPhone || s.alternatePhone));
  },

  /**
   * The card's "Send WhatsApp". Goes through the WhatsApp engine (Meta Cloud
   * API, per-parent logs, working hours and daily limit), not the automation
   * webhook, which sent nothing when n8n was not set up. The topic decides the
   * template — see parent-broadcast.ts#planBroadcast.
   */
  async bulkWhatsApp(rawInput: unknown, ctx: AuthContext): Promise<BulkWhatsAppResult> {
    assertWhatsAppSendAllowed(ctx.schoolId);
    const input = bulkWhatsAppSchema.parse(rawInput);
    const plan = planBroadcast(input.topic, input.audience, input.useTemplate);
    const base = { provider: 'whatsapp_cloud', delivery: plan.delivery, templateName: plan.templateName, note: plan.note };

    if (plan.path === 'absent_alert') {
      const r = await attendanceNotificationService.sendAbsentToStudents(input.studentIds, ctx);
      return { ...base, jobId: r.jobId, totalRecipients: r.totalStudents, alreadyTold: r.alreadyTold };
    }
    if (plan.path === 'fee_reminder') {
      const r = await feeNotificationService.sendFeeReminders(
        { studentIds: input.studentIds, dueBefore: attendanceRepository.todayString() },
        ctx,
      );
      return { ...base, jobId: r.jobId, totalRecipients: r.totalStudents };
    }

    const students = await this.resolveBroadcastStudents(
      ctx.schoolId,
      input.audience,
      input.className,
      input.section,
      input.studentIds,
    );
    if (students.length === 0) return { ...base, jobId: null, totalRecipients: 0 };
    const { jobId, totalRecipients } = await communicationEngineService.sendBulk({
      schoolId: ctx.schoolId,
      notificationType: plan.notificationType,
      channel: 'whatsapp',
      recipients: students.map((s) => ({
        studentId: String(s._id),
        recipientName: s.fullName,
        parentName: s.fatherName || s.motherName,
        phone: s.parentPhone || s.alternatePhone,
        templateData: { student_name: s.fullName, class: s.class, section: s.section },
      })),
      createdBy: ctx.displayName,
      createdByUserId: ctx.userId,
      ip: ctx.ip,
      overrideBody: input.message,
    });
    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'notification.bulk_sent',
      resource: 'notification_log',
      resourceId: jobId,
      details: { notificationType: plan.notificationType, audience: input.audience, topic: input.topic, delivery: plan.delivery, totalRecipients },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });
    return { ...base, jobId, totalRecipients };
  },

  /**
   * The card's "Voice Call". One call record per parent is written up front,
   * so the call report shows who was called and what happened to each call
   * (n8n reports each call back on POST /communications/webhook with that
   * record's communicationId, or all of them on the job's completion). In
   * production nothing is faked: without a calling provider this refuses.
   */
  async bulkCall(rawInput: unknown, ctx: AuthContext): Promise<{ jobId: string; totalRecipients: number; provider: string }> {
    const input = bulkCallSchema.parse(rawInput);
    if (!env.N8N_WEBHOOK_URL && env.NODE_ENV === 'production') {
      throw new ValidationError('Voice calls are not connected yet: no calling service is set up for this school, so no call was placed.');
    }
    const students = await this.resolveBroadcastStudents(
      ctx.schoolId,
      input.audience,
      input.className,
      input.section,
      input.studentIds,
    );
    const campaignId = new Types.ObjectId().toString();
    const provider = env.N8N_WEBHOOK_URL ? 'vapi' : 'mock';
    const comms = students.length
      ? await Communication.insertMany(students.map((s) => ({
          studentId: s._id,
          campaignId,
          type: 'call',
          status: 'PENDING',
          provider,
          direction: 'outbound',
          title: `Voice broadcast — ${s.fatherName || s.motherName || 'Parent'}`,
          message: input.script,
          summary: '',
          metadata: { phone: s.parentPhone || s.alternatePhone || '', audience: input.audience },
          schoolId: ctx.schoolId,
          createdBy: ctx.displayName,
        })))
      : [];
    const commByStudent = new Map(comms.map((c) => [String(c.studentId), String(c._id)]));
    const recipients = students.map((s) => ({
      communicationId: commByStudent.get(String(s._id)),
      studentId: String(s._id),
      studentName: s.fullName,
      parentName: s.fatherName || s.motherName || 'Parent',
      parentPhone: s.parentPhone || s.alternatePhone || '',
      className: s.class,
      section: s.section,
    }));

    const job = await automationService.dispatch({
      type: 'VOICE_CALL',
      payload: {
        mode: 'bulk_voice_call',
        campaignId,
        audience: input.audience,
        className: input.className,
        section: input.section,
        script: input.script,
        voiceUrl: input.voiceUrl,
        voiceId: input.voiceId,
        totalRecipients: recipients.length,
        recipients,
        triggeredByName: ctx.displayName,
      },
      referenceId: campaignId,
      referenceType: 'campaign',
      triggeredBy: ctx.userId,
      schoolId: ctx.schoolId,
      schoolName: env.SCHOOL_NAME,
    });

    return {
      jobId: job._id.toString(),
      totalRecipients: recipients.length,
      provider: job.provider,
    };
  },

  /** GET /communications/call-report — who was called and what happened, for a date range. */
  async callReport(rawQuery: unknown, ctx: AuthContext): Promise<CallReport> {
    const q = callReportQuerySchema.parse(rawQuery);
    const today = attendanceRepository.todayString();
    const to = q.to ?? today;
    const from = q.from ?? new Date(new Date(`${to}T12:00:00+05:30`).getTime() - 6 * 86_400_000).toISOString().slice(0, 10);
    return buildCallReport(ctx.schoolId, { from, to, outcome: q.outcome });
  },
};
