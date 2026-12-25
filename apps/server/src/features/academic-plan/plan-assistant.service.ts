import { aiBudget } from '../ai/ai-budget';
import { limitReply } from '../ai/ai-errors';
import { z } from 'zod';
import { AuthContext } from '../../lib/auth-context';
import { logger } from '../../lib/logger';
import { AppError, NotFoundError } from '../../middlewares/errorHandler';
import { openaiProvider } from '../ai/providers/llm/openai.provider';
import { chapterRepository } from '../question-bank/chapter.repository';
import { Teacher } from '../teachers/teacher.model';
import { User } from '../users/user.model';
import { academicYearService } from '../academic-year/academic-year.service';
import { AcademicPlan, IAcademicPlan } from './academic-plan.model';
import { academicPlanRepository } from './academic-plan.repository';
import { assertTeacherCanManagePlan } from './academic-plan.service';
import { getTeachingScopes, plansFilterForScopes, reassignOrphanedPlans } from './plan-ownership.service';
import { buildEligibleDaysContext, nextEligibleDay } from './academic-plan.util';
import {
  applyPlanOperations, planOperationSchema, ApplyResult, ChapterRef, PlanChange, PlanOperation, MAX_OPERATIONS,
} from './plan-assistant.ops';
import type { PlanLang } from './plan-assistant.messages';
import { buildPlanEditPrompt, buildPlanSelectionPrompt } from './plan-assistant.prompts';
import { classLabel, daysNeeded, describePlan, weekdayOf } from './plan-assistant.context';
import { eq } from '../../lib/mongo-eq';

// ── Voice / chat editing of the Academic Plan ────────────────────────────────
// interpret() never writes. apply() re-validates the approved operations against
// the current plan and saves them in one atomic update.

const tzOffset = z.number().int().min(-840).max(840);

export const interpretSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  target: z.object({
    teacherId: z.string().optional(),
    class: z.string().optional(),
    section: z.string().optional(),
    subject: z.string().optional(),
  }).default({}),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(2000) })).max(12).default([]),
  pendingOperations: z.array(planOperationSchema).max(MAX_OPERATIONS).optional(),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tzOffsetMinutes: tzOffset,
});

export const applySchema = z.object({
  planId: z.string().regex(/^[a-f\d]{24}$/i),
  planVersion: z.number().int().min(1),
  operations: z.array(planOperationSchema).min(1).max(MAX_OPERATIONS),
  tzOffsetMinutes: tzOffset,
});

type InterpretInput = z.infer<typeof interpretSchema>;

export type InterpretResult =
  | { type: 'not_plan' }
  | { type: 'clarify'; message: string; options: string[] }
  | { type: 'answer'; message: string }
  | {
      type: 'proposal'; message: string; planId: string; planVersion: number; planLabel: string;
      operations: PlanOperation[]; changes: PlanChange[];
    };

interface Candidate {
  plan: IAcademicPlan;
  teacherName: string;
}

const dateKeyFor = (tzOffsetMinutes: number) => (date: Date) =>
  new Date(date.getTime() - tzOffsetMinutes * 60_000).toISOString().slice(0, 10);

/** The plans this user may change: a teacher's own, or any in the school for the principal. */
async function listCandidates(target: InterpretInput['target'], ctx: AuthContext): Promise<Candidate[]> {
  await reassignOrphanedPlans(ctx.schoolId);
  const extra: Record<string, unknown>[] = [];
  if (target.class) extra.push({ class: target.class });
  if (target.section) extra.push({ section: target.section });
  if (target.subject) extra.push({ subject: target.subject });

  let base: Record<string, unknown>;
  if (ctx.role === 'teacher') {
    // Every plan for a class/subject this teacher is timetabled for — including ones a previous teacher started.
    const scopes = await getTeachingScopes(ctx.schoolId, ctx.userId);
    base = { $or: [plansFilterForScopes(ctx.schoolId, scopes), { schoolId: ctx.schoolId, teacherId: ctx.userId }] };
  } else {
    base = { schoolId: ctx.schoolId, ...(target.teacherId ? { teacherId: target.teacherId } : {}) };
  }
  const filter = extra.length ? { $and: [base, ...extra] } : base;

  const plans = await AcademicPlan.find(filter).sort({ class: 1, section: 1, subject: 1, createdAt: -1 }).lean<IAcademicPlan[]>();

  // Newest plan per class + section + subject (older academic years are left alone).
  const latest = new Map<string, IAcademicPlan>();
  for (const p of plans) {
    const key = [p.class, p.section ?? '', p.subject].join('|');
    if (!latest.has(key)) latest.set(key, p);
  }
  const list = [...latest.values()];

  const users = await User.find({ schoolId: ctx.schoolId, _id: { $in: [...new Set(list.map((p) => p.teacherId))] } })
    .select('email displayName')
    .lean() as unknown as { _id: unknown; email?: string; displayName?: string }[];
  const emails = users.map((u) => u.email).filter(Boolean);
  const teachers = await Teacher.find({ schoolId: ctx.schoolId, email: { $in: emails }, isDeleted: false })
    .select('email fullName')
    .lean() as unknown as { email?: string; fullName: string }[];

  const nameByEmail = new Map(teachers.map((t) => [t.email, t.fullName]));
  const nameById = new Map(users.map((u) => [String(u._id), nameByEmail.get(u.email) ?? u.displayName ?? 'Teacher']));
  return list.map((plan) => ({ plan, teacherName: nameById.get(plan.teacherId) ?? 'Teacher' }));
}

async function loadChapters(plan: IAcademicPlan, schoolId: string): Promise<ChapterRef[]> {
  const chapters = await chapterRepository.findAll(schoolId, plan.class, plan.subject);
  const refs: ChapterRef[] = chapters.map((c) => ({ id: String(c._id), name: c.chapterName }));
  // Chapters already in the plan stay selectable even if later removed from the syllabus.
  for (const d of plan.days) {
    if (d.chapterName && !refs.some((r) => r.name.toLowerCase() === d.chapterName!.toLowerCase())) {
      refs.push({ id: d.chapterId ?? '', name: d.chapterName });
    }
  }
  return refs;
}

const modelReplySchema = z.object({
  action: z.string(),
  message: z.string().catch(''),
  options: z.array(z.string()).catch([]),
  plan: z.string().nullable().catch(null),
  operations: z.array(z.record(z.unknown())).catch([]),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish().catch(null),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish().catch(null),
});

async function askModel(
  systemPrompt: string,
  input: InterpretInput,
  schoolId: string,
  maxTokens: number,
  tier: 'fast' | 'reasoning' = 'fast',
) {
  const conversation = [
    ...input.history.map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`),
    `User: ${input.message}`,
  ].join('\n');

  let result;
  try {
    result = await openaiProvider.complete({
      usage: { schoolId, feature: 'academic_plan_assistant' },
      tier, systemPrompt, userPrompt: conversation, temperature: 0, maxTokens, jsonResponse: true,
    });
  } catch (err) {
    logger.error('[PlanAssistant] AI call failed', { schoolId, err: (err as Error).message });
    throw new AppError("I couldn't do that just now. Please try again in a moment.", 503, 'AI_UNAVAILABLE');
  }

  try {
    return modelReplySchema.parse(JSON.parse(result.content));
  } catch {
    return null; // cut off or malformed — the caller asks the user to narrow the request
  }
}

/** How often the model may ask to see more days before it has to answer. */
const MAX_LOOK_UPS = 2;

/** Models often send null for "leave as is" — drop those before validating. */
const withoutNulls = (op: Record<string, unknown>) => Object.fromEntries(Object.entries(op).filter(([, v]) => v !== null));
const validOperations = (operations: Record<string, unknown>[]): PlanOperation[] => operations.flatMap((op) => {
  const parsed = planOperationSchema.safeParse(withoutNulls(op));
  return parsed.success ? [parsed.data] : [];
});

/** Words of a planner request, for when the model cannot be asked. */
const ABOUT_A_PLAN = /\b(?:plan(?:ner|s)?|lessons?|chapters?|topics?|syllabus|home\s?-?work|class\s?-?work|postpone|swap|shift|teaching\s+aid|remarks?|free\s+periods?|paath|path)\b|प्लान|पाठ|होमवर्क|गृहकार्य|सिलेबस|टॉपिक/i;

const isHindi = (s: string) => /[ऀ-ॿ]/.test(s);

function rephrase(message: string): InterpretResult {
  return {
    type: 'clarify',
    options: [],
    message: isHindi(message)
      ? 'मैं ठीक से समझ नहीं पाया। किस तारीख़ के पाठ में क्या बदलना है?'
      : "I didn't quite get that. Which date should I change, and what should it say?",
  };
}

async function carryForwardLookup(plan: IAcademicPlan, operations: PlanOperation[], ctx: AuthContext) {
  const needed = operations.some((o) => o.type === 'set_status' && (o.status === 'partial' || o.status === 'needs_extra_class'));
  if (!needed) return undefined;
  const year = await academicYearService.getOrSeedCurrent(ctx);
  const eligible = await buildEligibleDaysContext(ctx.schoolId, year, plan.class, plan.section, plan.subject, []);
  return (after: Date, taken: Date[]) =>
    nextEligibleDay(eligible, after, year.endDate, new Set(taken.map((d) => d.toISOString().slice(0, 10))));
}

async function run(
  plan: IAcademicPlan, operations: PlanOperation[], chapters: ChapterRef[], tzOffsetMinutes: number, ctx: AuthContext,
  lang: PlanLang = 'en',
): Promise<ApplyResult> {
  return applyPlanOperations({
    days: plan.days,
    monthlyRows: plan.monthlyRows ?? [],
    operations,
    chapters,
    dateKeyOf: dateKeyFor(tzOffsetMinutes),
    nextOpenDate: await carryForwardLookup(plan, operations, ctx),
    lang,
  });
}

const READ_ONLY_PLAN_QUERY =
  /^\s*(?:what(?:'s|\s+is)\s+planned|show\s+(?:my\s+)?plan|what\s+am\s+i\s+teaching|lessons?\s+planned|aaj\s+kya\s+padhana\s+hai|is\s+hafte\s+ka\s+plan)\b/i;
const MUTATING_PLAN_WORDS =
  /\b(change|move|swap|shift|replace|set|mark|complete|done|add|update|edit|postpone|reschedule|badlo|hatao)\b/i;

function answerReadOnlyPlanFromDb(
  candidates: Candidate[],
  input: InterpretInput,
  dateKeyOf: (d: Date) => string,
): InterpretResult | null {
  if (!candidates.length || MUTATING_PLAN_WORDS.test(input.message) || !READ_ONLY_PLAN_QUERY.test(input.message)) {
    return null;
  }
  const q = input.message.toLowerCase();
  const today = input.today;
  const dateAt = (offset: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString().slice(0, 10);
  };
  const isTomorrow = /\b(tomorrow|kal)\b/i.test(q);
  const isWeek = /\b(week|hafte)\b/i.test(q);
  const mondayOffset = -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7);
  const fromKey = isWeek ? dateAt(mondayOffset) : isTomorrow ? dateAt(1) : today;
  const toKey = isWeek ? dateAt(mondayOffset + 6) : fromKey;
  const heading = isWeek ? 'Planned for this week' : isTomorrow ? 'Planned for tomorrow' : 'Planned for today';

  const lines: string[] = [];
  for (const { plan } of candidates.slice(0, 6)) {
    const matching = plan.days
      .map((d) => ({ key: dateKeyOf(new Date(d.date)), d }))
      .filter(({ key, d }) => key >= fromKey && key <= toKey && d.blockType !== 'buffer')
      .sort((a, b) => a.key.localeCompare(b.key));
    if (!matching.length) continue;
    const summary = matching
      .map(({ key, d }) => {
        const title = [d.chapterName ?? d.examName, d.topicTitle].filter(Boolean).join(' — ') || d.blockType;
        const done = d.status === 'completed' ? ' (Done)' : '';
        return isWeek ? `${weekdayOf(key)}: ${title}${done}` : `${title}${done}`;
      })
      .join('; ');
    lines.push(`• ${classLabel(plan)}: ${summary}`);
  }

  if (!lines.length) {
    return {
      type: 'answer',
      message: `${heading}: No teaching periods are scheduled in that window.`,
    };
  }
  return {
    type: 'answer',
    message: `${heading}:\n${lines.join('\n')}`,
  };
}

export const planAssistantService = {
  /** Counts towards the school's daily assistant limit, like every other assistant. */
  async interpret(rawInput: unknown, ctx: AuthContext): Promise<InterpretResult> {
    return aiBudget.run(ctx.schoolId, async () => {
      try {
        return await planAssistantService.interpretWithinLimit(rawInput, ctx);
      } catch (err) {
        const { message } = interpretSchema.parse(rawInput);
        if (!aiBudget.limited()) {
          // The principal's assistant sends everything typed on a planner screen here first. When this part is
          // down, "how many are absent today" must still reach the normal assistant, which works without AI.
          const down = !(err instanceof AppError) || err.statusCode >= 500;
          if (ctx.role === 'teacher' || !down) throw err;
          logger.error('[PlanAssistant] Could not read a planner request', { schoolId: ctx.schoolId, err: (err as Error).message });
          if (!ABOUT_A_PLAN.test(message)) return { type: 'not_plan' };
          return {
            type: 'answer',
            message: isHindi(message)
              ? 'अभी मैं प्लान नहीं बदल पा रहा हूँ। कुछ भी बदला नहीं गया है। थोड़ी देर में फिर कोशिश करें।'
              : "I can't work on the plan just now. Nothing has been changed. Please try again in a moment.",
          };
        }
        return { type: 'answer', message: limitReply(isHindi(message) ? 'hi' : 'en') };
      }
      // For the principal the normal assistant answers next if this part cannot, so it may not use up the whole wait.
    }, ctx.role === 'teacher' ? 75_000 : 25_000);
  },

  async interpretWithinLimit(rawInput: unknown, ctx: AuthContext): Promise<InterpretResult> {
    const input = interpretSchema.parse(rawInput);
    const role = ctx.role === 'teacher' ? 'teacher' : 'principal';

    const candidates = await listCandidates(input.target, ctx);
    const fastDbAnswer = answerReadOnlyPlanFromDb(candidates, input, dateKeyFor(input.tzOffsetMinutes));
    if (fastDbAnswer) return fastDbAnswer;

    if (!openaiProvider.isAvailable()) {
      throw new AppError("I couldn't do that just now. Please try again later.", 503, 'AI_UNAVAILABLE');
    }
    let candidate = candidates.length === 1 ? candidates[0] : undefined;

    if (candidates.length === 0) {
      // Still let unrelated requests ("open attendance") through to the normal assistant:
      // classify against a stand-in for the plan that has not been generated.
      const { class: cls, section, subject } = input.target;
      const standIn = `P1 | this ${role === 'teacher' ? 'teacher' : 'school'} | `
        + `${cls ? `Class ${cls}${section ? `-${section}` : ''}` : 'any class'} | ${subject ?? 'any subject'}`;
      const reply = await askModel(buildPlanSelectionPrompt(role, standIn, input.message), input, ctx.schoolId, 200);
      if (!reply || reply.action === 'not_plan') return { type: 'not_plan' };
      return {
        type: 'answer',
        message: isHindi(input.message)
          ? 'इसके लिए अभी कोई प्लान नहीं बना है। पहले प्लान जनरेट कीजिए।'
          : 'There is no plan here yet. It needs to be generated before I can change it.',
      };
    }

    if (!candidate) {
      const list = candidates
        .map((c, i) => `P${i + 1} | ${c.teacherName} | Class ${c.plan.class}${c.plan.section ? `-${c.plan.section}` : ''} | ${c.plan.subject}`)
        .join('\n');
      const reply = await askModel(buildPlanSelectionPrompt(role, list, input.message), input, ctx.schoolId, 300);
      if (!reply) return rephrase(input.message);
      if (reply.action === 'not_plan') return { type: 'not_plan' };
      const picked = reply.action === 'select' ? /^P(\d+)$/.exec(reply.plan ?? '') : null;
      candidate = picked ? candidates[Number(picked[1]) - 1] : undefined;
      if (!candidate) {
        return {
          type: 'clarify',
          message: reply.message || 'Which class and subject should I change?',
          options: reply.options.slice(0, 4),
        };
      }
    }

    const { plan } = candidate;
    if (ctx.role === 'teacher') await assertTeacherCanManagePlan(ctx, plan.class, plan.subject);

    const chapters = await loadChapters(plan, ctx.schoolId);
    const dateKeyOf = dateKeyFor(input.tzOffsetMinutes);
    const shown = daysNeeded(plan, input, input.today, dateKeyOf);
    const monthsWithRows = new Set((plan.monthlyRows ?? []).map((r) => r.monthKey));
    const pending = input.pendingOperations?.length ? JSON.stringify(input.pendingOperations) : null;
    let reply: Awaited<ReturnType<typeof askModel>> = null;
    // Usually one call. When the days shown were not enough, they are added and the question is asked again.
    for (let more = MAX_LOOK_UPS; more >= 0; more--) {
      const context = describePlan({ ...candidate, chapters, today: input.today, dateKeyOf, shown });
      reply = await askModel(buildPlanEditPrompt(role, context, pending, input.message, more > 0), input, ctx.schoolId, 3000, 'reasoning');
      if (!reply || more === 0) break;
      if (reply.action === 'look_up') {
        const [from, to] = [reply.from ?? reply.to, reply.to ?? reply.from];
        // Nothing new to show: the last try must answer with what there is.
        if (!from || !to || !shown.add(from < to ? from : to, from < to ? to : from)) more = 1;
        continue;
      }
      // A day it has not read must not be changed: its homework or remarks could be lost without a word.
      const unseen = shown.unseenIn(validOperations(reply.operations), monthsWithRows);
      if (reply.action !== 'propose' || !(unseen.days.length || unseen.months.length)) break;
      const grew = [...unseen.days.map((k) => shown.add(k, k)), ...unseen.months.map((m) => shown.addMonth(m))].some(Boolean);
      if (!grew) break;
    }

    if (!reply || reply.action === 'look_up') return rephrase(input.message);
    if (reply.action === 'not_plan') return { type: 'not_plan' };
    if (reply.action === 'answer' && reply.message) return { type: 'answer', message: reply.message };
    if (reply.action !== 'propose') {
      return reply.message
        ? { type: 'clarify', message: reply.message, options: reply.options.slice(0, 4) }
        : rephrase(input.message);
    }

    const parsed = z.array(planOperationSchema).min(1).max(MAX_OPERATIONS).safeParse(reply.operations.map(withoutNulls));
    if (!parsed.success) return rephrase(input.message);

    const outcome = await run(plan, parsed.data, chapters, input.tzOffsetMinutes, ctx, isHindi(input.message) ? 'hi' : 'en');
    if (outcome.errors.length) {
      return { type: 'clarify', message: [...new Set(outcome.errors)].slice(0, 3).join(' '), options: [] };
    }
    if (!outcome.changes.length) {
      return {
        type: 'answer',
        message: isHindi(input.message) ? 'प्लान में पहले से यही लिखा है।' : 'The plan already reads that way, so there is nothing to change.',
      };
    }

    return {
      type: 'proposal',
      message: reply.message || 'Here is what will change.',
      planId: String(plan._id),
      planVersion: plan.version,
      planLabel: role === 'principal' ? `${candidate.teacherName} · ${classLabel(plan)}` : classLabel(plan),
      operations: parsed.data,
      changes: outcome.changes,
    };
  },

  async apply(rawInput: unknown, ctx: AuthContext): Promise<{ changedCount: number }> {
    const input = applySchema.parse(rawInput);
    const plan = await academicPlanRepository.findById(input.planId, ctx.schoolId);
    if (!plan) throw new NotFoundError('Plan');
    // A teacher may change any plan for a class/subject the timetable gives them — not only ones they created.
    if (ctx.role === 'teacher') await assertTeacherCanManagePlan(ctx, plan.class, plan.subject);

    const stale = () => new AppError(
      'The plan changed after I prepared this. Please ask me again.', 409, 'PLAN_CHANGED',
    );
    if (plan.version !== input.planVersion) throw stale();

    const outcome = await run(plan, input.operations, await loadChapters(plan, ctx.schoolId), input.tzOffsetMinutes, ctx);
    if (outcome.errors.length) throw new AppError(outcome.errors[0], 400, 'PLAN_OPERATION_INVALID');
    if (!outcome.changes.length) return { changedCount: 0 };

    const summary = [...new Set(outcome.changes.map((c) => `${c.label} (${c.date})`))].slice(0, 4).join(', ');
    const version = plan.version + 1;
    const saved = await AcademicPlan.findOneAndUpdate(
      { _id: eq(input.planId), schoolId: ctx.schoolId, version: Number(input.planVersion) },
      {
        $set: { days: outcome.days, monthlyRows: outcome.monthlyRows, version },
        $push: {
          history: {
            version, changedBy: ctx.displayName, changedAt: new Date(),
            reason: `Assistant: ${summary}${outcome.changes.length > 4 ? ' and more' : ''}`,
          },
        },
      },
      { new: true },
    );
    if (!saved) throw stale();

    logger.info('[PlanAssistant] Changes applied', {
      schoolId: ctx.schoolId, userId: ctx.userId, planId: input.planId, changes: outcome.changes.length,
    });
    return { changedCount: outcome.changes.length };
  },
};
