import { openaiProvider } from '../ai/providers/llm/openai.provider';
import type { LLMChatMessage } from '../ai/providers/llm/llm-provider.interface';
import type { AuthContext } from '../../lib/auth-context';
import { logger } from '../../lib/logger';
import { env } from '../../config/env';
import { auditService } from '../audit/audit.service';
import { Student } from '../students/student.model';
import type { ActionPreviewResult } from '../principal-assistant/principal-assistant.action.service';
import type { ReplyLang } from '../principal-assistant/nlu/reply-language';
import { resolveScope, BrainScope } from './brain.scope';
import { rulesPrompt, contextPrompt, languagePrompt } from './brain.prompt';
import { runTool, toolsFor, ToolOutcome } from './brain.tools';
import { brainMemory, BrainTurn } from './brain.memory';
import { declineReply, isStalling, leaksInternals, screenQuestion, tidyReply, ungroundedNumbers, withoutUngrounded } from './brain.guard';
import { AiCreditsError, AiLimitError, AiQuestionCapError, limitReply } from '../ai/ai-errors';
import { aiBudget, QUESTION_WRAP_UP_USD } from '../ai/ai-budget';
import { hasSchoolWords } from './brain.routing';
import { pickTier, Tier } from './brain.tier';
import type { QueryResult } from './brain.query';

// ── The assistant's brain ────────────────────────────────────────────────────
// Answers questions nobody wrote code for. The model reads the question, asks for
// the records it needs, reads them and writes the answer; code decides what it may
// read (brain.catalog / brain.query), checks what it wrote (brain.guard) and makes
// sure something sensible always comes back.

export type BrainReply =
  | { type: 'text'; reply: string; quickReplies?: string[] }
  | { type: 'navigate'; reply: string; path: string; label: string }
  | { type: 'action_preview'; actionId: string; params: Record<string, unknown>; preview: ActionPreviewResult['preview'] };

const MAX_STEPS = 6;
const TIME_BUDGET_MS = 28_000;
/** The simple model gets this long, so there is still time to ask the hard one after it. */
const SIMPLE_BUDGET_MS = 12_000;
const MIN_STEP_MS = 3_000;
const FEATURE = 'assistant_brain';

export const brainAvailable = (): boolean => typeof openaiProvider.chat === 'function' && openaiProvider.isAvailable();

// ── School class list, for "all classes" and "class 9" ───────────────────────

const classCache = new Map<string, { at: number; list: string[] }>();
async function classList(schoolId: string): Promise<string[]> {
  const hit = classCache.get(schoolId);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.list;
  try {
    const rows = await Student.aggregate<{ _id: { c: string; s: string } }>([
      { $match: { schoolId, isDeleted: { $ne: true }, admissionStatus: { $in: ['active', 'enrolled'] } } }, { $group: { _id: { c: '$class', s: '$section' } } },
    ]).option({ maxTimeMS: 4_000 });
    const list = rows.map((r) => `${r._id.c}${r._id.s ?? ''}`).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    classCache.set(schoolId, { at: Date.now(), list });
    return list;
  } catch {
    return [];
  }
}

// ── Answers written by code, for when the model stops half way ───────────────

const label = (c: string) => c.replace(/:.*$/, '').replace(/_/g, ' ');
const WEEKDAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The records themselves, one per line. Plain, but always true. */
export function plainAnswer(results: QueryResult[], lang: ReplyLang): string | null {
  const last = [...results].reverse().find((r) => r.rows.length) ?? results[results.length - 1];
  if (!last) return null;
  if (!last.rows.length) return lang === 'hi' ? 'इसके लिए कोई रिकॉर्ड नहीं मिला।' : 'I found no records for that.';
  const cell = (v: unknown, i: number) => (last.columns[i] === 'weekday' ? WEEKDAYS[Number(v)] ?? v : v);
  const shown = last.rows.slice(0, 15);
  const lines = last.rows.length === 1 && last.columns.length <= 6
    ? shown[0].map((v, i) => `${label(last.columns[i])}: ${String(cell(v, i) ?? '-')}`)
    : shown.map((row) => {
      const cls = last.columns.indexOf('class');
      const sec = last.columns.indexOf('section');
      // "6A", not "6, A".
      const cells = row.map((v, i) => (i === cls && sec >= 0 ? `${v ?? ''}${row[sec] ?? ''}` : i === sec && cls >= 0 ? null : cell(v, i)));
      return `- ${cells.filter((v) => v !== null && v !== '').join(', ')}`;
    });
  const more = last.total > shown.length ? (lang === 'hi' ? `कुल ${last.total} में से पहले ${shown.length}।` : `Showing ${shown.length} of ${last.total}.`) : '';
  return [lang === 'hi' ? 'रिकॉर्ड के अनुसार:' : 'Here is what the records show:', ...lines, more].filter(Boolean).join('\n');
}

const earlierTurns = (turns: BrainTurn[]): LLMChatMessage[] =>
  turns.flatMap((t): LLMChatMessage[] => [{ role: 'user', content: t.question }, { role: 'assistant', content: t.reply }]);

function earlierLookups(turns: BrainTurn[]): string {
  const notes = turns.flatMap((t, i) => (t.lookups.length ? [`Turn ${i + 1} ("${t.question.slice(0, 120)}") used: ${t.lookups.join(' ; ')}`] : []));
  return notes.length ? `EARLIER IN THIS CHAT, the lookups behind your answers (reuse them for follow-ups, never show them):\n${notes.join('\n')}` : '';
}

/** `doubt` says why the answer may be wrong or incomplete; the simple model's doubtful answers are asked again. */
interface Thought { reply: BrainReply; lookups: string[]; doubt?: string }

/** Every lookup came back with nothing, or with only zeros. The simple model's usual mistake is a
 *  filter that matches nobody, reported as "none". */
const foundNothing = (results: QueryResult[]): boolean =>
  results.length > 0 && results.every((r) => r.rows.every((row) => row.every((v) => v === null || v === 0 || v === '')));

/** The loop: ask the model, run what it asks for, until it answers. Null when it could not get anywhere. */
async function think(tier: Tier, message: string, scope: BrainScope, lang: ReplyLang, turns: BrainTurn[], deadline: number): Promise<Thought | null> {
  const model = tier === 'simple' ? env.OPENAI_ASSISTANT_SIMPLE_MODEL : env.OPENAI_ASSISTANT_MODEL;
  const tools = toolsFor(scope);
  const classes = scope.teacher ? scope.teacher.classes.map((c) => `${c.class}${c.section}`) : await classList(scope.ctx.schoolId);
  const messages: LLMChatMessage[] = [
    { role: 'system', content: rulesPrompt(scope) },
    ...earlierTurns(turns),
    { role: 'user', content: message },
    { role: 'system', content: [contextPrompt(scope, classes), earlierLookups(turns), languagePrompt(lang)].filter(Boolean).join('\n\n') },
  ];
  // What already counts as known: the question, earlier turns and the class list. Fixed here, so a
  // rejected figure quoted back to the model below can never make itself look known.
  const given = [message, scope.today, scope.ctx.displayName, ...classes, ...turns.flatMap((t) => [t.question, t.reply])];
  const facts: string[] = [];
  const results: QueryResult[] = [];
  const lookups: string[] = [];
  let retried = false;
  let grounded = false;
  let drafting = false;
  /** The proven part of an answer whose other part was not. */
  const salvage = (text: string): Thought | null => {
    const reply = leaksInternals(text) ? null : withoutUngrounded(text, [...facts, ...given]);
    return reply ? { reply: { type: 'text', reply }, lookups, doubt: 'part of it was not in the records' } : null;
  };
  const rescue = (): Thought | null => {
    const reply = plainAnswer(results, lang);
    return reply ? { reply: { type: 'text', reply }, lookups, doubt: 'did not finish' } : null;
  };

  /** The day's limit was reached halfway: what was already looked up is still worth giving. */
  const limitReached = (err: AiLimitError): Thought => {
    const reply = rescue();
    if (!reply) throw err;
    aiBudget.answeredAnyway();
    return reply;
  };

  for (let step = 0; step < MAX_STEPS; step++) {
    const left = deadline - Date.now();
    if (left < MIN_STEP_MS) return rescue();
    const mustAnswer = step === MAX_STEPS - 1 || left < MIN_STEP_MS * 2 || aiBudget.spent() >= QUESTION_WRAP_UP_USD;
    const ask = {
      messages, tools, toolChoice: mustAnswer && grounded ? 'none' as const : grounded ? 'auto' as const : 'required' as const,
      maxTokens: 900, usage: { schoolId: scope.ctx.schoolId, feature: FEATURE },
    };
    let out;
    try {
      out = await openaiProvider.chat!({ ...ask, model, timeoutMs: Math.min(left, 14_000) });
    } catch (err) {
      if (err instanceof AiLimitError) return limitReached(err);
      // The hard model is slow or down: one try with the simple one. (A simple question goes on to the hard one instead.)
      const rest = deadline - Date.now();
      if (tier === 'simple' || rest < MIN_STEP_MS || err instanceof AiCreditsError || err instanceof AiQuestionCapError) return rescue();
      try {
        out = await openaiProvider.chat!({ ...ask, model: env.OPENAI_ASSISTANT_SIMPLE_MODEL, timeoutMs: rest });
      } catch (again) {
        return again instanceof AiLimitError ? limitReached(again) : rescue();
      }
    }

    if (out.toolCalls.length) {
      messages.push({ role: 'assistant', content: out.content, toolCalls: out.toolCalls });
      const done = await Promise.all(out.toolCalls.map(async (c): Promise<ToolOutcome> => runTool(c.name, c.arguments, scope)));
      logOutcomes(done, message, scope);
      done.forEach((d, i) => {
        const call = out.toolCalls[i];
        messages.push({ role: 'tool', toolCallId: call.id, content: d.text });
        if (d.facts) facts.push(d.text, call.arguments);
        if (d.query) results.push(d.query);
        if (d.facts && (call.name === 'query_data' || call.name === 'school_report')) lookups.push(`${call.name} ${call.arguments}`);
        if (d.facts || call.name === 'reply_without_lookup') grounded = true;
        if (call.name === 'reply_without_lookup' && /draft/.test(call.arguments)) drafting = true;
      });
      // A refusal or a question alongside real lookups waits until those have been read.
      const final = done.every((d) => d.final) ? done[0].final : undefined;
      if (final) {
        const reply = finish(final, lang);
        const refusedSchoolQuestion = final.kind === 'decline' && final.reason === 'off_topic' && hasSchoolWords(message);
        return { reply, lookups, ...(refusedSchoolQuestion ? { doubt: 'turned away a school question' } : {}) };
      }
      continue;
    }

    const text = tidyReply(out.content);
    if (!text) {
      messages.push({ role: 'user', content: 'Your reply was empty. Answer the question now in one or two sentences.' });
      continue;
    }
    if (!drafting && isStalling(text)) {
      messages.push({ role: 'assistant', content: text }, { role: 'user', content: 'Do not say you will check. Do the lookup now and give the answer.' });
      grounded = false;
      continue;
    }
    const invented = drafting ? [] : ungroundedNumbers(text, [...facts, ...given]);
    const leaks = leaksInternals(text);
    if (!invented.length && !leaks) return { reply: { type: 'text', reply: text }, lookups, ...(foundNothing(results) ? { doubt: 'found nothing' } : {}) };
    logger.warn('[AssistantBrain] Answer check failed', { schoolId: scope.ctx.schoolId, invented, leaks, retried });
    if (retried) return leaks && !invented.length ? { reply: { type: 'text', reply: declineReply('about_software_company', lang) }, lookups: [] } : salvage(text) ?? rescue();
    retried = true;
    messages.push({ role: 'assistant', content: text });
    messages.push({
      role: 'user',
      content: leaks
        ? 'Rewrite that without naming any technology, company or internal detail.'
        : `These figures are not in the records you read: ${invented.join(', ')}. Look them up or use calculate, then answer again. Do not mention this check.`,
    });
  }
  return rescue();
}

function finish(final: NonNullable<ToolOutcome['final']>, lang: ReplyLang): BrainReply {
  switch (final.kind) {
    case 'decline': return { type: 'text', reply: declineReply(final.reason, lang) };
    case 'ask': return { type: 'text', reply: tidyReply(final.question), ...(final.options.length ? { quickReplies: final.options } : {}) };
    case 'open': return { type: 'navigate', reply: lang === 'hi' ? `${final.label} खोल रहा हूँ…` : `Opening ${final.label}…`, path: final.path, label: final.label };
    case 'action': return { type: 'action_preview', actionId: final.result.actionId, params: final.result.params, preview: final.result.preview };
  }
}

function logOutcomes(done: ToolOutcome[], question: string, scope: BrainScope): void {
  const { ctx } = scope;
  const log = (action: 'ai_assistant.queried' | 'ai_assistant.denied', topics: string[]) => {
    if (!topics.length) return;
    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName, action, resource: 'assistant-brain', resourceId: topics.join(',').slice(0, 120),
      details: { role: ctx.role, question: question.slice(0, 200) }, ip: ctx.ip, schoolId: ctx.schoolId,
    });
  };
  log('ai_assistant.queried', done.filter((d) => d.touched && !d.refused).map((d) => d.touched!));
  log('ai_assistant.denied', done.filter((d) => d.refused).map((d) => d.touched ?? 'request'));
}

export interface AskOptions {
  lang: ReplyLang;
  turns?: BrainTurn[];
}

/** The simple model first where it is good enough; the hard one for hard questions and doubtful answers. */
async function answer(message: string, scope: BrainScope, lang: ReplyLang, turns: BrainTurn[], started: number): Promise<Thought | null> {
  const { tier, why } = pickTier(message, turns);
  aiBudget.tier(tier);
  const deadline = started + TIME_BUDGET_MS;
  if (tier === 'hard') return think('hard', message, scope, lang, turns, deadline);

  const first = await think('simple', message, scope, lang, turns, Math.min(deadline, Date.now() + SIMPLE_BUDGET_MS));
  if (first && !first.doubt) return first;
  if (deadline - Date.now() < MIN_STEP_MS * 2 || aiBudget.spent() >= QUESTION_WRAP_UP_USD) return first;
  logger.info('[AssistantBrain] Asking the stronger model', { schoolId: scope.ctx.schoolId, why, doubt: first?.doubt ?? 'no answer' });
  aiBudget.tier('hard', true);
  const second = await think('hard', message, scope, lang, turns, deadline).catch((err: unknown) => {
    // No money left for a second opinion: the first answer stands.
    if (!first || !(err instanceof AiLimitError)) throw err;
    aiBudget.answeredAnyway();
    return null;
  });
  // Two unfinished answers: the first is as good as the second.
  return second && (!second.doubt || second.doubt === 'found nothing' || !first) ? second : first ?? second;
}

/**
 * Answers one question for the signed-in person. Null means "could not": no access for
 * this role, the model is down, or it got nowhere. The caller then uses its own fallback.
 */
export async function askBrain(message: string, ctx: AuthContext, opts: AskOptions): Promise<BrainReply | null> {
  const started = Date.now();
  const refused = screenQuestion(message);
  if (refused) {
    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName, action: 'ai_assistant.denied', resource: 'assistant-brain', resourceId: refused,
      details: { role: ctx.role, question: message.slice(0, 200) }, ip: ctx.ip, schoolId: ctx.schoolId,
    });
    return { type: 'text', reply: declineReply(refused, opts.lang) };
  }
  if (!brainAvailable()) return null;
  try {
    const [scope, turns] = await Promise.all([resolveScope(ctx), opts.turns ? Promise.resolve(opts.turns) : brainMemory.load(ctx)]);
    if (!scope) return null;
    const thought = await answer(message, scope, opts.lang, turns, started);
    logger.info('[AssistantBrain] Done', { schoolId: ctx.schoolId, role: ctx.role, ms: Date.now() - started, lookups: thought?.lookups.length ?? 0, type: thought?.reply.type ?? 'none' });
    if (!thought) return null;
    const said = thought.reply.type === 'action_preview' ? `Prepared for approval: ${thought.reply.preview.title}`
      : thought.reply.type === 'text' && thought.reply.quickReplies ? `${thought.reply.reply} (${thought.reply.quickReplies.join(' / ')})` : thought.reply.reply;
    await brainMemory.add(ctx, turns, { question: message, reply: said, by: 'brain', lookups: thought.lookups });
    return thought.reply;
  } catch (err) {
    if (err instanceof AiLimitError) return { type: 'text', reply: limitReply(opts.lang) };
    logger.error('[AssistantBrain] Failed', { schoolId: ctx.schoolId, err: (err as Error).message });
    return null;
  }
}
