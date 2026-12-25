import { AsyncLocalStorage } from 'async_hooks';
import mongoose, { Schema } from 'mongoose';
import { env } from '../../config/env';
import { logger } from '../../lib/logger';
import { AiLimitError, AiQuestionCapError } from './ai-errors';

// ── What a school's assistant may spend in a day ─────────────────────────────
// The check sits under every AI call (openai.provider asks `admit` first), not in the
// chat code, so no path through the assistant can forget it. A question that code
// answers by itself never touches the limit and keeps working after it is reached.

/** Every AI call sets its highest possible cost aside before it starts, and the unused part goes back
 *  when the question ends. So the day's figure is never below the real spending, however many people
 *  ask at the same second. These are the smallest amounts taken for a question, enough for all
 *  the calls of a usual one, so that a question let in is rarely stopped halfway. */
const HOLD_SIMPLE_USD = 0.01;
const HOLD_HARD_USD = 0.05;
/** When only other people's unfinished questions stand in the way, a new one waits this long for them. */
const WAIT_MS = 3_000;
const WAIT_STEP_MS = 300;
/** The brain finishes up at the first figure; the second is a hard stop. */
export const QUESTION_WRAP_UP_USD = 0.08;
const QUESTION_MAX_USD = 0.2;
/** How long one question may wait on AI, over all its calls. The screen itself gives up after 60 seconds. */
const QUESTION_AI_MS = 35_000;
export const DEFAULT_SCOPE = '*';

export interface IAiBudgetDay {
  _id: string; schoolId: string; day: string;
  /** Includes what is set aside for questions still being answered, which is `heldUsd`. */
  spentUsd: number; heldUsd: number;
  /** Questions that used AI, by how they were answered. */
  questions: number; simple: number; hard: number; escalated: number;
  /** Answered by code alone, at no cost. */
  free: number;
  /** Turned away because the limit was reached. */
  refused: number;
  updatedAt: Date;
}
const daySchema = new Schema<IAiBudgetDay>({
  _id: String, schoolId: { type: String, required: true }, day: { type: String, required: true },
  spentUsd: { type: Number, default: 0 }, heldUsd: { type: Number, default: 0 }, questions: { type: Number, default: 0 }, simple: { type: Number, default: 0 }, hard: { type: Number, default: 0 },
  escalated: { type: Number, default: 0 }, free: { type: Number, default: 0 }, refused: { type: Number, default: 0 },
}, { timestamps: true, versionKey: false });
daySchema.index({ day: -1, schoolId: 1 });
export const AiBudgetDay = (mongoose.models.AiBudgetDay as mongoose.Model<IAiBudgetDay>) || mongoose.model<IAiBudgetDay>('AiBudgetDay', daySchema);

export interface IAiLimit { schoolId: string; dailyUsd: number; updatedBy: string; updatedAt: Date }
const limitSchema = new Schema<IAiLimit>({
  schoolId: { type: String, required: true, unique: true }, dailyUsd: { type: Number, required: true, min: 0 }, updatedBy: { type: String, required: true },
}, { timestamps: true, versionKey: false });
export const AiLimit = (mongoose.models.AiLimit as mongoose.Model<IAiLimit>) || mongoose.model<IAiLimit>('AiLimit', limitSchema);

/** The school calendar day in India; the limit starts again at midnight there. */
export const todayIST = (now = new Date()): string => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const LIMIT_CACHE_MS = 30_000;
const limits = new Map<string, { at: number; usd: number }>();

export const aiLimits = {
  /** The school's own limit, else the one set for everybody, else the built-in one. */
  async forSchool(schoolId: string): Promise<number> {
    const hit = limits.get(schoolId);
    if (hit && Date.now() - hit.at < LIMIT_CACHE_MS) return hit.usd;
    const rows = await AiLimit.find({ schoolId: { $in: [schoolId, DEFAULT_SCOPE] } }).lean<IAiLimit[]>();
    const usd = (rows.find((r) => r.schoolId === schoolId) ?? rows.find((r) => r.schoolId === DEFAULT_SCOPE))?.dailyUsd ?? env.ASSISTANT_DAILY_LIMIT_USD;
    limits.set(schoolId, { at: Date.now(), usd });
    return usd;
  },
  async set(schoolId: string, dailyUsd: number | null, updatedBy: string): Promise<void> {
    if (dailyUsd === null) await AiLimit.deleteOne({ schoolId });
    else await AiLimit.updateOne({ schoolId }, { $set: { dailyUsd, updatedBy } }, { upsert: true });
    limits.clear();
  },
  clearCache: (): void => limits.clear(),
};

interface Ticket {
  schoolId: string; day: string; aiUntil: number;
  /** Set aside in the day's figure for this question so far. */
  heldUsd: number;
  /** Highest cost of the calls running now. */
  inFlightUsd: number;
  /** Lets calls made side by side reserve one after the other. */
  gate: Promise<unknown>;
  asked: boolean; settled: boolean;
  limited: boolean; costUsd: number; calls: number;
  tier: 'simple' | 'hard' | null; escalated: boolean;
}
const tickets = new AsyncLocalStorage<Ticket>();
const idOf = (t: Ticket) => `${t.schoolId}|${t.day}`;

/** One atomic step: adds the amount only while the day is still under the limit. */
async function take(t: Ticket, usd: number): Promise<boolean> {
  const limit = await aiLimits.forSchool(t.schoolId);
  if (limit <= 0) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await AiBudgetDay.updateOne({ _id: idOf(t), spentUsd: { $lt: limit } }, { $inc: { spentUsd: usd, heldUsd: usd }, $setOnInsert: { schoolId: t.schoolId, day: t.day } }, { upsert: true });
      return true;
    } catch (err) {
      // The day's record exists but is not under the limit. Or two people asked the day's first
      // question together, which the second attempt settles.
      if ((err as { code?: number }).code !== 11000) throw err;
    }
  }
  return false;
}

/** Refused, but only because of money set aside that may come back. */
async function onlyHeld(t: Ticket): Promise<boolean> {
  const [limit, day] = await Promise.all([aiLimits.forSchool(t.schoolId), AiBudgetDay.findById(idOf(t)).lean<IAiBudgetDay | null>()]);
  return !!day && day.spentUsd - (day.heldUsd ?? 0) < limit;
}

async function takeOrWait(t: Ticket, usd: number): Promise<boolean> {
  const until = Date.now() + WAIT_MS;
  for (;;) {
    if (await take(t, usd)) return true;
    // Someone who already holds an amount does not wait: two such questions would wait for each other.
    if (t.heldUsd > 0 || Date.now() >= until || !(await onlyHeld(t))) return false;
    await new Promise((r) => setTimeout(r, WAIT_STEP_MS * (0.5 + Math.random())));
  }
}

async function reserve(t: Ticket, atMostUsd: number): Promise<void> {
  t.asked = true;
  if (t.costUsd >= QUESTION_MAX_USD) throw new AiQuestionCapError();
  const need = t.costUsd + t.inFlightUsd + atMostUsd;
  if (need > t.heldUsd) {
    const more = Math.max(need, t.tier === 'hard' ? HOLD_HARD_USD : HOLD_SIMPLE_USD) - t.heldUsd;
    if (!(await takeOrWait(t, more))) { t.limited = true; throw new AiLimitError(); }
    t.heldUsd += more;
  }
  t.inFlightUsd += atMostUsd;
}

/** For a call that ends after its question did (someone stopped waiting for it). */
async function correct(t: Ticket, usd: number, heldUsd = 0): Promise<void> {
  try {
    await AiBudgetDay.updateOne({ _id: idOf(t) }, { $inc: { spentUsd: usd, heldUsd } });
  } catch (err) {
    logger.error('[AiBudget] Could not save what a late call cost', { schoolId: t.schoolId, usd, err: (err as Error).message });
  }
}

async function settle(t: Ticket): Promise<void> {
  t.settled = true;
  try {
    await AiBudgetDay.updateOne({ _id: idOf(t) }, {
      $inc: {
        // Whatever is still running keeps its amount until it ends.
        spentUsd: t.costUsd + t.inFlightUsd - t.heldUsd, heldUsd: t.inFlightUsd - t.heldUsd,
        questions: t.calls ? 1 : 0, simple: t.calls && t.tier !== 'hard' ? 1 : 0, hard: t.calls && t.tier === 'hard' ? 1 : 0,
        escalated: t.calls && t.escalated ? 1 : 0, free: t.asked ? 0 : 1, refused: t.limited ? 1 : 0,
      },
      $setOnInsert: { schoolId: t.schoolId, day: t.day },
    }, { upsert: true });
  } catch (err) {
    logger.error('[AiBudget] Could not save what a question cost', { schoolId: t.schoolId, costUsd: t.costUsd, err: (err as Error).message });
  }
}

export const aiBudget = {
  /** Runs one assistant question. Everything it spends on AI counts towards the school's day. */
  async run<T>(schoolId: string, work: () => Promise<T>, aiMs = QUESTION_AI_MS): Promise<T> {
    if (tickets.getStore()) return work();
    const ticket: Ticket = {
      schoolId, day: todayIST(), aiUntil: Date.now() + aiMs, heldUsd: 0, inFlightUsd: 0, gate: Promise.resolve(), asked: false, settled: false,
      limited: false, costUsd: 0, calls: 0, tier: null, escalated: false,
    };
    try {
      return await tickets.run(ticket, work);
    } finally {
      // Not waited for: the answer is ready, and until this lands the amount set aside still counts.
      void settle(ticket);
    }
  },

  /** Asked before every AI call, with the most it can cost; the function it gives back is called when
   *  that call has ended. Does nothing outside an assistant question. If the limit cannot be read the
   *  call does not happen: a fault here must cost an answer, never money. */
  async admit(atMostUsd: number): Promise<() => void> {
    const t = tickets.getStore();
    if (!t) return () => undefined;
    const turn = t.gate.then(() => reserve(t, atMostUsd));
    t.gate = turn.catch(() => undefined);
    await turn;
    return () => { t.inFlightUsd -= atMostUsd; if (t.settled) void correct(t, -atMostUsd, -atMostUsd); };
  },
  /** After every AI call that was, or may have been, paid for. */
  charge(costUsd: number): void {
    const t = tickets.getStore();
    if (!t) return;
    t.costUsd += costUsd; t.calls += 1;
    if (t.settled) void correct(t, costUsd);
  },
  /** The limit was reached halfway, but what had been looked up was enough to answer with. */
  answeredAnyway(): void { const t = tickets.getStore(); if (t) t.limited = false; },
  /** The school's limit stopped this question. */
  limited: (): boolean => tickets.getStore()?.limited ?? false,
  /** Milliseconds this question may still wait on AI. Infinity for work nobody is waiting for. */
  timeLeft(): number { const t = tickets.getStore(); return t ? Math.max(0, t.aiUntil - Date.now()) : Infinity; },
  spent: (): number => tickets.getStore()?.costUsd ?? 0,
  tier(tier: 'simple' | 'hard', escalated = false): void { const t = tickets.getStore(); if (t) { t.tier = tier; t.escalated ||= escalated; } },
};
