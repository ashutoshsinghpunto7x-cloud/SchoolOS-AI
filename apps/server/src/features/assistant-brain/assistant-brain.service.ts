import { z } from 'zod';
import type { AuthContext } from '../../lib/auth-context';
import { cannedReply } from '../principal-assistant/canned-replies';
import { routeLocally } from '../principal-assistant/nlu/local-router';
import { namesInEnglishLetters } from '../principal-assistant/nlu/name-index';
import { replyLanguage, romaniseEnglish, ReplyLang } from '../principal-assistant/nlu/reply-language';
import { attendanceRepository } from '../attendance/attendance.repository';
import { aiBudget } from '../ai/ai-budget';
import { askBrain, BrainReply } from './brain.service';
import { brainMemory, BrainTurn } from './brain.memory';
import { screensFor, Screen } from './brain.screens';
import { isBrainRole, BrainRole } from './brain.scope';
import { ForbiddenError } from '../../middlewares/errorHandler';

// ── The assistant for every staff dashboard ──────────────────────────────────

const askSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  /** A chat just opened: what was said before no longer counts. */
  fresh: z.boolean().optional(),
  /** Turns the app answered by itself since the last question sent here, so "and tomorrow?" still makes sense.
   *  They only add context: what may be read is decided by the login, never by this text. */
  recent: z.array(z.object({ question: z.string().max(500), reply: z.string().max(900) })).max(3).optional(),
});

const GREETING: Record<ReplyLang, string> = {
  en: 'Hi. Ask me anything about the school that your login can see, or how to do something here.',
  hi: 'नमस्ते। स्कूल के बारे में जो आपका लॉगिन देख सकता है, वह पूछिए, या यहाँ कोई काम कैसे करें यह पूछिए।',
};

const STOP = new Set('the and for how what where when who which can you please show open tell with from this that are is my me of to in do a an i ka ki ke hai mein kaise kya'.split(' '));

/** The screens whose name or purpose shares the most words with the question. */
export function closestScreens(message: string, role: BrainRole): Screen[] {
  const words = message.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(?:es|s)$/, ''));
  return screensFor(role)
    .map((s) => ({ s, n: words.filter((w) => s.label.toLowerCase().includes(w)).length * 2 + words.filter((w) => s.hint.toLowerCase().includes(w)).length }))
    .filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3).map((x) => x.s);
}

export type StaffReply = (BrainReply & { lang: ReplyLang; screens?: { path: string; label: string }[] });

/** What is said when no model could answer: honest, and still points somewhere useful. */
export function offlineReply(message: string, role: BrainRole, lang: ReplyLang): StaffReply {
  const screens = closestScreens(message, role);
  const reply = screens.length
    ? (lang === 'hi' ? `मैं यह अभी नहीं देख पाया। आप इसे यहाँ देख सकते हैं: ${screens.map((s) => s.label).join(', ')}।`
      : `I couldn't look that up just now. You can find it here: ${screens.map((s) => s.label).join(', ')}.`)
    : (lang === 'hi' ? 'मैं यह अभी नहीं देख पाया। कृपया थोड़ी देर में फिर पूछिए।' : "I couldn't look that up just now. Please ask again in a moment.");
  return { type: 'text', reply, lang, ...(screens.length ? { screens: screens.map(({ path, label }) => ({ path, label })) } : {}) };
}

export const assistantBrainService = {
  async ask(raw: unknown, ctx: AuthContext): Promise<StaffReply> {
    if (!isBrainRole(ctx.role)) throw new ForbiddenError('The assistant is not available for this login.');
    const input = askSchema.parse(raw);
    if (input.fresh) await brainMemory.clear(ctx);
    const turns: BrainTurn[] = [
      ...(input.fresh ? [] : await brainMemory.load(ctx)),
      ...(input.recent ?? []).map((t) => ({ ...t, by: 'code' as const, lookups: [] })),
    ].slice(-6);
    const lang = replyLanguage(input.message, turns.flatMap((t) => [{ role: 'user' as const, content: t.question }, { role: 'assistant' as const, content: t.reply }]));
    const message = await namesInEnglishLetters(ctx.schoolId, romaniseEnglish(input.message, lang));

    const small = routeLocally(message, attendanceRepository.todayString()).unsupportedReason;
    if (small === 'greeting') return { type: 'text', reply: GREETING[lang], lang };
    if (small === 'thanks' || small === 'destructive') return { type: 'text', reply: cannedReply(small, lang === 'hi'), lang };

    const role = ctx.role;
    return aiBudget.run(ctx.schoolId, async (): Promise<StaffReply> => {
      const answer = await askBrain(message, ctx, { lang, turns });
      if (!answer) return offlineReply(message, role, lang);
      // Limit used up: the screens still have the answer, so point to them.
      const screens = aiBudget.limited() ? closestScreens(message, role).map(({ path, label }) => ({ path, label })) : [];
      return { ...answer, lang, ...(screens.length ? { screens } : {}) };
    });
  },
};
