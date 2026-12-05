import { IntentDefinition } from './intent-router';
import { principalAssistantData } from './principal-assistant.data';
import { staffAttendanceService } from '../staff-attendance/staff-attendance.service';
import { AutomationJob } from '../automation/automation.model';
import { auditRepository } from '../audit/audit.repository';
import { FeePayment } from '../fees/fee.payment.model';
import { env } from '../../config/env';
import { AuthContext } from '../../lib/auth-context';

// ── Attendance intent registry (Phase 2) ──────────────────────────────────────
// Each intent maps a natural-language question shape to the narrowest backend
// fetch that can answer it. Adding a new domain later (Fees, Students, ...)
// means adding a sibling *.intents.ts file with the same shape — the router
// in intent-router.ts does not change.

export const attendanceIntents: IntentDefinition<AuthContext, unknown>[] = [
  {
    id: 'ATTENDANCE_SUMMARY',
    description: "A full overview of today's attendance — e.g. \"today's attendance\", \"attendance summary\", \"give me today's attendance report\".",
    fetchData: principalAssistantData.getFullSummary,
  },
  {
    id: 'STUDENT_PRESENT_COUNT',
    description: 'How many students are present today.',
    fetchData: principalAssistantData.getStudentCounts,
  },
  {
    id: 'STUDENT_ABSENT_COUNT',
    description: 'How many students are absent today.',
    fetchData: principalAssistantData.getStudentCounts,
  },
  {
    id: 'ATTENDANCE_PERCENTAGE',
    description: "Today's overall student attendance percentage/rate.",
    fetchData: principalAssistantData.getStudentCounts,
  },
  {
    id: 'TEACHER_ATTENDANCE',
    description: "Today's teacher attendance overview (present/total).",
    fetchData: principalAssistantData.getTeacherCounts,
  },
  {
    id: 'TEACHER_ABSENT_COUNT',
    description: 'ONLY the COUNT of teachers absent today — "how many teachers absent", "kitne teacher nahi aaye". If they ask WHICH / WHO / names → ABSENT_TEACHERS_LIST instead.',
    fetchData: principalAssistantData.getTeacherCounts,
  },
  {
    id: 'HIGHEST_ATTENDANCE_CLASS',
    description: 'Which class/section has the highest attendance today (e.g. "best attendance").',
    fetchData: principalAssistantData.getClassExtremes,
  },
  {
    id: 'LOWEST_ATTENDANCE_CLASS',
    description: 'Which class/section has the lowest attendance today.',
    fetchData: principalAssistantData.getClassExtremes,
  },
  {
    id: 'ALL_STAFF_ATTENDANCE',
    description: 'Today attendance for all teaching and non-teaching staff — cleaners, peons, drivers, front desk, support staff.',
    fetchData: (ctx) => staffAttendanceService.summaryToday(ctx),
  },
  {
    id: 'WHATSAPP_CALLING_STATUS',
    description: 'Calling agent credit limit remaining, ElevenLabs voice minutes left, and WhatsApp/Voice Call broadcast counts.',
    fetchData: async (ctx) => {
      const [voiceBroadcasts, whatsappBroadcasts] = await Promise.all([
        AutomationJob.countDocuments({ schoolId: ctx.schoolId, type: 'VOICE_CALL' }),
        AutomationJob.countDocuments({ schoolId: ctx.schoolId, type: 'WHATSAPP' }),
      ]);
      let remainingCharacters: number | null = null;
      let characterLimit: number | null = null;
      if (env.ELEVENLABS_API_KEY) {
        try {
          const resp = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
            headers: { 'xi-api-key': env.ELEVENLABS_API_KEY },
            signal: AbortSignal.timeout(4000),
          });
          if (resp.ok) {
            const sub = (await resp.json()) as { character_count?: number; character_limit?: number };
            characterLimit = sub.character_limit ?? 0;
            remainingCharacters = Math.max(0, characterLimit - (sub.character_count ?? 0));
          }
        } catch {
          /* ignore transient network error */
        }
      }
      return {
        voiceBroadcasts,
        whatsappBroadcasts,
        remainingCharacters,
        characterLimit,
        estimatedMinutesLeft: remainingCharacters !== null ? Math.round(remainingCharacters / 900) : null,
        n8nConfigured: Boolean(env.N8N_WEBHOOK_URL),
        whatsappCloudConfigured: Boolean(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID),
      };
    },
  },
  {
    id: 'ACCOUNT_LOGS',
    description: 'Recent account logs, user login/activity audit logs, and accountant fee/ledger entries for this school.',
    fetchData: async (ctx) => {
      const [auditPage, recentPayments] = await Promise.all([
        auditRepository.findAll(ctx.schoolId, { limit: 15 }),
        FeePayment.find({ schoolId: ctx.schoolId, isDeleted: false })
          .sort({ createdAt: -1 })
          .limit(10)
          .select('receiptNumber amount paymentMode createdAt collectedByName')
          .lean<{ receiptNumber?: string; amount?: number; paymentMode?: string; createdAt?: Date; collectedByName?: string }[]>(),
      ]);
      return {
        totalAuditEvents: auditPage.total,
        recentAuditLogs: auditPage.logs.map((l) => ({
          action: l.action,
          user: l.userDisplayName,
          resource: l.resource,
          at: l.createdAt,
        })),
        recentAccountPayments: recentPayments.map((p) => ({
          receipt: p.receiptNumber,
          amount: p.amount,
          mode: p.paymentMode,
          by: p.collectedByName,
          at: p.createdAt,
        })),
      };
    },
  },
];
