import mongoose, { Schema } from 'mongoose';
import type { AuthContext } from '../../lib/auth-context';
import { logger } from '../../lib/logger';

// ── Short-term memory ────────────────────────────────────────────────────────
// The last few turns of one person's conversation, including WHICH records each
// answer was read from, so "show me their names" or "and last month?" repeats the
// same lookup with one thing changed. Keyed by the signed-in user on the server;
// nothing the browser sends can read or steer another person's memory. It is also
// tied to the role, so a changed role starts clean. Gone after two idle hours.

export interface BrainTurn {
  question: string;
  reply: string;
  /** 'brain' = worked out by the model; 'code' = an instant built-in answer. */
  by: 'brain' | 'code';
  /** The lookups behind the answer, as written by the model. Never the records themselves. */
  lookups: string[];
}

interface IBrainMemory { schoolId: string; userId: string; role: string; turns: BrainTurn[]; updatedAt: Date }

const TTL_SECONDS = 2 * 60 * 60;
const KEEP_TURNS = 6;

const schema = new Schema<IBrainMemory>(
  {
    schoolId: { type: String, required: true },
    userId: { type: String, required: true },
    role: { type: String, required: true },
    turns: { type: Schema.Types.Mixed, default: [] },
    updatedAt: { type: Date, default: Date.now },
  } as never,
  { versionKey: false },
);
schema.index({ schoolId: 1, userId: 1 }, { unique: true });
schema.index({ updatedAt: 1 }, { expireAfterSeconds: TTL_SECONDS });

const Model = (mongoose.models.AssistantBrainMemory as mongoose.Model<IBrainMemory>)
  || mongoose.model<IBrainMemory>('AssistantBrainMemory', schema);

/** None of these throw: losing the memory must cost context, never the answer. */
export const brainMemory = {
  async load(ctx: AuthContext): Promise<BrainTurn[]> {
    try {
      const doc = await Model.findOne({ schoolId: ctx.schoolId, userId: ctx.userId, role: ctx.role }).lean<IBrainMemory>();
      return doc && Date.now() - new Date(doc.updatedAt).getTime() < TTL_SECONDS * 1000 ? doc.turns ?? [] : [];
    } catch (err) {
      logger.warn('[AssistantBrain] Memory load failed', { err: (err as Error).message });
      return [];
    }
  },

  async add(ctx: AuthContext, previous: BrainTurn[], turn: BrainTurn): Promise<void> {
    try {
      const turns = [...previous, { ...turn, question: turn.question.slice(0, 500), reply: turn.reply.slice(0, 900), lookups: turn.lookups.slice(-4).map((l) => l.slice(0, 700)) }].slice(-KEEP_TURNS);
      await Model.updateOne({ schoolId: ctx.schoolId, userId: ctx.userId }, { $set: { role: ctx.role, turns, updatedAt: new Date() } }, { upsert: true });
    } catch (err) {
      logger.warn('[AssistantBrain] Memory save failed', { err: (err as Error).message });
    }
  },

  async clear(ctx: AuthContext): Promise<void> {
    try {
      await Model.deleteOne({ schoolId: ctx.schoolId, userId: ctx.userId });
    } catch (err) {
      logger.warn('[AssistantBrain] Memory clear failed', { err: (err as Error).message });
    }
  },
};
