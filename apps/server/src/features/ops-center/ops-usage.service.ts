import { z } from 'zod';
import type { PipelineStage } from 'mongoose';
import { env } from '../../config/env';
import type { AuthContext } from '../../lib/auth-context';
import { hasPermission, PERMISSIONS } from '../../lib/permissions';
import { NotFoundError } from '../../middlewares/errorHandler';
import { AiUsage } from '../ai/ai.model';
import { AiBudgetDay, AiLimit, aiLimits, DEFAULT_SCOPE, IAiLimit, todayIST } from '../ai/ai-budget';
import { MODELS_END_ON, successorOf } from '../ai/ai-models';
import { auditService } from '../audit/audit.service';
import { Communication } from '../communications/communication.model';
import { NotificationLog } from '../communication/notification-log.model';
import { WHATSAPP_TEMPLATE_CATALOG } from '../communication/providers/whatsapp-template-catalog';
import { SchoolSettings } from '../school-settings/school-settings.model';
import type { UserRole } from '../users/user.model';

// ── What AI and WhatsApp cost, for the Ops Centre ────────────────────────────
// Totals include test schools: they are on the same OpenAI and Meta bills.

const IST = 'Asia/Kolkata';
const DAY_MS = 86_400_000;
const istMidnight = (day: string) => new Date(`${day}T00:00:00+05:30`);
const shiftDay = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY_MS).toISOString().slice(0, 10);

export const PERIODS = ['today', '7d', '30d', 'month', 'last_month'] as const;
export type Period = (typeof PERIODS)[number];

/** School calendar days in India, first and last included. */
export function periodDays(period: Period, today = todayIST()): string[] {
  const monthStart = `${today.slice(0, 7)}-01`;
  const [from, to] = {
    today: [today, today], '7d': [shiftDay(today, -6), today], '30d': [shiftDay(today, -29), today], month: [monthStart, today],
    last_month: [`${shiftDay(monthStart, -1).slice(0, 7)}-01`, shiftDay(monthStart, -1)],
  }[period];
  const days: string[] = [];
  for (let d = from; d <= to; d = shiftDay(d, 1)) days.push(d);
  return days;
}

const baseQuery = z.object({ period: z.enum(PERIODS).default('30d'), schoolId: z.string().trim().min(1).max(80).optional() });
const messagesQuery = baseQuery.extend({
  status: z.enum(['QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SKIPPED']).optional(),
  type: z.string().trim().max(60).optional(),
  phone: z.string().trim().max(20).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
const limitBody = z.object({ dailyUsd: z.number().min(0).max(100).nullable() });
export const MESSAGES_PER_PAGE = 25;

const between = (days: string[]) => ({ $gte: istMidnight(days[0]), $lt: istMidnight(shiftDay(days[days.length - 1], 1)) });
const dayOf = (field: string) => ({ $dateToString: { date: field, format: '%Y-%m-%d', timezone: IST } });

async function schoolNames(): Promise<Map<string, { name: string; isTest: boolean }>> {
  const rows = await SchoolSettings.find({}).select('schoolId schoolName isTestTenant').lean<{ schoolId: string; schoolName: string; isTestTenant?: boolean }[]>();
  return new Map(rows.map((r) => [r.schoolId, { name: r.schoolName, isTest: !!r.isTestTenant }]));
}
const named = (names: Map<string, { name: string; isTest: boolean }>, schoolId: string) => ({
  schoolId, schoolName: names.get(schoolId)?.name ?? (schoolId === 'SHARED' ? 'Shared by all schools' : schoolId), isTest: names.get(schoolId)?.isTest ?? false,
});

// ── AI ───────────────────────────────────────────────────────────────────────

const sums = {
  costUsd: { $sum: '$estimatedCostUsd' },
  calls: { $sum: 1 },
  failed: { $sum: { $cond: [{ $ifNull: ['$failure', false] }, 1, 0] } },
};
interface AiSums { _id: string; costUsd: number; calls: number; failed: number }

async function aiUsage(raw: unknown) {
  const { period, schoolId } = baseQuery.parse(raw);
  const days = periodDays(period);
  const today = todayIST();
  const group = (id: unknown): PipelineStage.FacetPipelineStage[] => [{ $group: { _id: id, ...sums } }, { $sort: { costUsd: -1, calls: -1 } }];

  const [[facets], budgets, todays, limitRows, names] = await Promise.all([
    AiUsage.aggregate<Record<'daily' | 'schools' | 'features' | 'models' | 'failures', AiSums[]>>([
      { $match: { createdAt: between(days), ...(schoolId ? { schoolId } : {}) } },
      { $facet: {
        daily: group(dayOf('$createdAt')), schools: group('$schoolId'), features: group({ $ifNull: ['$feature', 'other'] }), models: group('$aiModel'),
        failures: [{ $match: { failure: { $exists: true } } }, ...group('$failure')],
      } },
    ]),
    AiBudgetDay.aggregate<{ _id: string; spentUsd: number; questions: number; simple: number; hard: number; escalated: number; free: number; refused: number }>([
      { $match: { day: { $gte: days[0], $lte: days[days.length - 1] }, ...(schoolId ? { schoolId } : {}) } },
      { $group: { _id: '$schoolId', ...Object.fromEntries(['spentUsd', 'questions', 'simple', 'hard', 'escalated', 'free', 'refused'].map((k) => [k, { $sum: `$${k}` }])) } } as PipelineStage,
    ]),
    AiBudgetDay.find({ day: today }).lean(),
    AiLimit.find({}).lean<IAiLimit[]>(),
    schoolNames(),
  ]);

  const everyone = limitRows.find((l) => l.schoolId === DEFAULT_SCOPE)?.dailyUsd ?? env.ASSISTANT_DAILY_LIMIT_USD;
  const costOf = new Map((facets?.schools ?? []).map((s) => [s._id, s]));
  const asked = new Map(budgets.map((b) => [b._id, b]));
  const spentToday = new Map(todays.map((t) => [t.schoolId, t]));
  const ids = [...new Set([...(schoolId ? [schoolId] : names.keys()), ...costOf.keys(), ...asked.keys()])];
  const schools = ids.map((id) => {
    const own = limitRows.find((l) => l.schoolId === id)?.dailyUsd;
    return {
      ...named(names, id),
      costUsd: costOf.get(id)?.costUsd ?? 0, calls: costOf.get(id)?.calls ?? 0,
      questions: asked.get(id)?.questions ?? 0, free: asked.get(id)?.free ?? 0, refused: asked.get(id)?.refused ?? 0,
      // A question still being answered holds a little; it is corrected when it ends.
      todayUsd: Math.max(0, spentToday.get(id)?.spentUsd ?? 0), limitUsd: own ?? everyone, ownLimit: own !== undefined,
    };
  }).sort((a, b) => b.costUsd - a.costUsd || a.schoolName.localeCompare(b.schoolName));

  const total = (key: 'questions' | 'simple' | 'hard' | 'escalated' | 'free' | 'refused' | 'spentUsd') => budgets.reduce((n, b) => n + b[key], 0);
  const daily = new Map((facets?.daily ?? []).map((d) => [d._id, d]));
  const strip = (rows: AiSums[] = []) => rows.map(({ _id, ...r }) => ({ key: _id, ...r }));
  const inUse = [env.OPENAI_MODEL, env.OPENAI_REASONING_MODEL, env.OPENAI_ASSISTANT_SIMPLE_MODEL, env.OPENAI_ASSISTANT_MODEL];
  return {
    period, from: days[0], to: days[days.length - 1],
    totals: {
      costUsd: schools.reduce((n, s) => n + s.costUsd, 0), calls: schools.reduce((n, s) => n + s.calls, 0),
      failed: (facets?.daily ?? []).reduce((n, d) => n + d.failed, 0),
    },
    assistant: {
      costUsd: total('spentUsd'), questions: total('questions'), simple: total('simple'), hard: total('hard'), escalated: total('escalated'),
      free: total('free'), refused: total('refused'),
    },
    daily: days.map((day) => ({ day, costUsd: daily.get(day)?.costUsd ?? 0, calls: daily.get(day)?.calls ?? 0 })),
    schools, features: strip(facets?.features), models: strip(facets?.models), failures: strip(facets?.failures),
    limits: { everyoneUsd: everyone, everyoneIsBuiltIn: !limitRows.some((l) => l.schoolId === DEFAULT_SCOPE) },
    retiringModels: { on: MODELS_END_ON, models: [...new Set(inUse.filter((m) => successorOf(m)))].map((m) => ({ model: m, replacement: successorOf(m)! })) },
  };
}

async function setAiLimit(scope: string, raw: unknown, ctx: AuthContext) {
  const { dailyUsd } = limitBody.parse(raw);
  if (scope !== DEFAULT_SCOPE && !(await SchoolSettings.exists({ schoolId: scope }))) throw new NotFoundError('School');
  await aiLimits.set(scope, dailyUsd, ctx.displayName);
  auditService.log({
    userId: ctx.userId, userDisplayName: ctx.displayName, action: 'ai_assistant.limit_changed', resource: 'ai-limit', resourceId: scope,
    details: { dailyUsd }, ip: ctx.ip, schoolId: scope === DEFAULT_SCOPE ? ctx.schoolId : scope,
  });
  return { scope, dailyUsd };
}

// ── WhatsApp ─────────────────────────────────────────────────────────────────

const REACHED_META = ['SENT', 'DELIVERED', 'READ'];
const MARKETING_TYPES = WHATSAPP_TEMPLATE_CATALOG.filter((t) => t.category === 'MARKETING').map((t) => t.notificationType);

/** Both places WhatsApp messages are kept, as one list: the notification engine, and messages typed to one parent. */
function whatsAppMessages(days: string[], schoolId?: string): PipelineStage[] {
  const scope = { createdAt: between(days), ...(schoolId ? { schoolId } : {}) };
  return [
    { $match: { channel: 'whatsapp', ...scope } },
    { $project: {
      schoolId: 1, createdAt: 1, status: 1, type: '$notificationType', name: { $ifNull: ['$recipientName', '$parentName'] }, phone: '$phoneNumber', error: '$errorMessage',
      by: '$createdBy', text: '$payload.body', category: '$waCategory', confirmed: { $ifNull: ['$costConfirmed', false] },
      cost: { $ifNull: ['$costInr', { $cond: [
        { $ifNull: ['$payload.templateName', false] },
        { $cond: [{ $in: ['$notificationType', MARKETING_TYPES] }, env.WHATSAPP_RATE_MARKETING_INR, env.WHATSAPP_RATE_UTILITY_INR] }, 0,
      ] }] },
    } },
    { $unionWith: { coll: Communication.collection.name, pipeline: [
      { $match: { type: 'whatsapp', direction: 'outbound', provider: { $in: ['whatsapp-cloud', 'twilio'] }, ...scope } },
      { $project: {
        schoolId: 1, createdAt: 1, type: { $literal: 'DIRECT_MESSAGE' }, studentId: 1, error: '$metadata.errorMessage', by: '$createdBy', text: '$message',
        status: { $switch: { branches: [
          { case: { $eq: ['$status', 'COMPLETED'] }, then: 'SENT' }, { case: { $eq: ['$status', 'CANCELLED'] }, then: 'SKIPPED' },
          { case: { $in: ['$status', ['PENDING', 'RUNNING', 'PROCESSING']] }, then: 'QUEUED' },
        ], default: '$status' } },
        category: '$metadata.waCategory', confirmed: { $ifNull: ['$metadata.costConfirmed', false] }, cost: { $ifNull: ['$metadata.costInr', 0] },
      } },
    ] } } as PipelineStage,
    // Only messages Meta accepted can cost anything.
    { $set: { cost: { $cond: [{ $in: ['$status', REACHED_META] }, '$cost', 0] } } },
  ];
}

const has = (...status: string[]) => ({ $sum: { $cond: [{ $in: ['$status', status] }, 1, 0] } });
const messageSums = {
  total: { $sum: 1 }, sent: has(...REACHED_META), delivered: has('DELIVERED', 'READ'), read: has('READ'), failed: has('FAILED'), skipped: has('SKIPPED'), queued: has('QUEUED'),
  costInr: { $sum: '$cost' }, confirmedInr: { $sum: { $cond: ['$confirmed', '$cost', 0] } },
};
type MessageSums = { _id: string } & Record<keyof typeof messageSums, number>;

async function whatsAppUsage(raw: unknown) {
  const { period, schoolId } = baseQuery.parse(raw);
  const days = periodDays(period);
  const group = (id: unknown): PipelineStage.FacetPipelineStage[] => [{ $group: { _id: id, ...messageSums } }, { $sort: { sent: -1, total: -1 } }];
  const [[f], names] = await Promise.all([
    NotificationLog.aggregate<Record<'all' | 'daily' | 'schools' | 'types', MessageSums[]> & { reasons: { _id: { status: string; error: string }; count: number }[] }>([
      ...whatsAppMessages(days, schoolId),
      { $facet: {
        all: group(null), daily: group(dayOf('$createdAt')), schools: group('$schoolId'), types: group('$type'),
        reasons: [
          { $match: { status: { $in: ['FAILED', 'SKIPPED'] } } },
          { $group: { _id: { status: '$status', error: { $ifNull: ['$error', 'No reason recorded'] } }, count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 12 },
        ],
      } },
    ]),
    schoolNames(),
  ]);
  const zero = Object.fromEntries(Object.keys(messageSums).map((k) => [k, 0])) as Record<keyof typeof messageSums, number>;
  const strip = ({ _id, ...r }: MessageSums) => ({ key: _id, ...r });
  const daily = new Map((f?.daily ?? []).map((d) => [d._id, d]));
  const all = f?.all[0];
  return {
    period, from: days[0], to: days[days.length - 1],
    totals: all ? (({ _id, ...r }) => r)(all) : zero,
    daily: days.map((day) => ({ day, sent: daily.get(day)?.sent ?? 0, failed: daily.get(day)?.failed ?? 0, costInr: daily.get(day)?.costInr ?? 0 })),
    schools: (f?.schools ?? []).map((s) => ({ ...named(names, s._id), ...strip(s) })),
    types: (f?.types ?? []).map(strip),
    reasons: (f?.reasons ?? []).map((r) => ({ ...r._id, count: r.count })),
    allSchools: [...names].map(([id, s]) => ({ schoolId: id, schoolName: s.name })).sort((a, b) => a.schoolName.localeCompare(b.schoolName)),
    rates: { utilityInr: env.WHATSAPP_RATE_UTILITY_INR, marketingInr: env.WHATSAPP_RATE_MARKETING_INR },
  };
}

export const maskPhone = (phone?: string | null): string | null => {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? `••••••${digits.slice(-4)}` : null;
};

/** One page of messages. Names and wording go only to the owners; other Ops staff see status, type and the last digits. */
async function whatsAppMessageList(raw: unknown, role: string) {
  const q = messagesQuery.parse(raw);
  const digits = (q.phone ?? '').replace(/\D/g, '').slice(-10);
  const full = hasPermission(role as UserRole, PERMISSIONS.MODULE_ACCESS_MANAGE);
  const [out] = await NotificationLog.aggregate<{ rows: Record<string, unknown>[]; count: { n: number }[] }>([
    ...whatsAppMessages(periodDays(q.period), q.schoolId),
    { $match: { ...(q.status ? { status: q.status } : {}), ...(q.type ? { type: q.type } : {}), ...(digits ? { phone: { $regex: `${digits}$` } } : {}) } },
    { $facet: {
      rows: [
        { $sort: { createdAt: -1, _id: -1 } }, { $skip: (q.page - 1) * MESSAGES_PER_PAGE }, { $limit: MESSAGES_PER_PAGE },
        { $lookup: { from: 'students', localField: 'studentId', foreignField: '_id', as: 'student', pipeline: [{ $project: { fullName: 1, parentPhone: 1 } }] } },
      ],
      count: [{ $count: 'n' }],
    } },
  ]);
  const names = await schoolNames();
  const rows = (out?.rows ?? []).map((r) => {
    const student = (r.student as { fullName?: string; parentPhone?: string }[] | undefined)?.[0];
    return {
      id: String(r._id), at: r.createdAt as Date, status: r.status as string, type: r.type as string, schoolName: named(names, r.schoolId as string).schoolName,
      phone: maskPhone((r.phone as string) ?? student?.parentPhone), error: (r.error as string) ?? null,
      category: (r.category as string) ?? null, costInr: r.cost as number, confirmed: r.confirmed as boolean,
      ...(full ? { name: (r.name as string) ?? student?.fullName ?? null, text: ((r.text as string) ?? '').slice(0, 1200) || null, by: r.by as string } : {}),
    };
  });
  return { rows, page: q.page, limit: MESSAGES_PER_PAGE, total: out?.count[0]?.n ?? 0 };
}

// ── Alerts ───────────────────────────────────────────────────────────────────

interface UsageAlert { alertKey: string; severity: 'critical' | 'warning'; title: string; message: string; schoolId?: string }

/** Conditions the Ops Centre should be told about. Schools never see these; they only get a polite sentence. */
export async function usageAlerts(): Promise<UsageAlert[]> {
  const hourAgo = new Date(Date.now() - 3_600_000);
  const today = todayIST();
  const [stopped, limited, [wa], names] = await Promise.all([
    AiUsage.distinct('failure', { createdAt: { $gte: hourAgo }, failure: { $in: ['no_credits', 'bad_key'] } }) as Promise<string[]>,
    AiBudgetDay.find({ day: today, refused: { $gt: 0 } }).lean(),
    NotificationLog.aggregate<{ sent: number; failed: number }>([
      { $match: { channel: 'whatsapp', createdAt: { $gte: new Date(Date.now() - DAY_MS) } } }, { $group: { _id: null, sent: has(...REACHED_META), failed: has('FAILED') } },
    ]),
    schoolNames(),
  ]);
  const alerts: UsageAlert[] = [];
  if (stopped.includes('no_credits')) alerts.push({ alertKey: 'ai.no_credits', severity: 'critical', title: 'OpenAI is refusing: credits or key limit used up', message: 'AI features are not answering in any school. In OpenAI, add credits or raise the spend limit set on the API key.' });
  if (stopped.includes('bad_key')) alerts.push({ alertKey: 'ai.bad_key', severity: 'critical', title: 'OpenAI key was refused', message: 'AI features are not answering in any school. Check OPENAI_API_KEY on the server.' });
  for (const b of limited) {
    alerts.push({
      alertKey: `ai.daily_limit.${b.schoolId}.${today}`, severity: 'warning', schoolId: b.schoolId, title: `Assistant limit used: ${named(names, b.schoolId).schoolName}`,
      message: `${b.refused} question(s) were turned away today. The limit can be raised under AI Usage.`,
    });
  }
  const tried = (wa?.sent ?? 0) + (wa?.failed ?? 0);
  if (wa && wa.failed >= 5 && wa.failed / tried > 0.2) {
    alerts.push({ alertKey: 'whatsapp.failing', severity: 'warning', title: 'WhatsApp messages are failing', message: `${wa.failed} of ${tried} messages failed in the last 24 hours. The reasons are under Communications.` });
  }
  return alerts;
}

export const opsUsageService = { aiUsage, setAiLimit, whatsAppUsage, whatsAppMessageList };
