import OpenAI from 'openai';
import { AiCallTag, ILLMProvider, LLMChatInput, LLMChatMessage, LLMChatOutput, LLMCompletionInput, LLMCompletionOutput } from './llm-provider.interface';
import { env } from '../../../../config/env';
import { logger } from '../../../../lib/logger';
import { Semaphore } from '../../../../lib/semaphore';
import { costUsd, isNewFamily, isPriced, liveModel, successorOf } from '../../ai-models';
import { AiCreditsError, failureKind } from '../../ai-errors';
import { aiBudget } from '../../ai-budget';
import { aiUsageRepository } from '../../ai.repository';

// ── OpenAI Client (lazy singleton) ───────────────────────────────────────────

let _client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!_client) {
    _client = new OpenAI({
      apiKey: env.OPENAI_API_KEY,
      maxRetries: 3,
      // Raised from 30s — batched question-generation calls can legitimately run longer
      // (larger maxTokens for bigger batches); a tight timeout would abort a slow-but-fine
      // completion and look identical to a real failure to the caller.
      timeout: 60_000,
    });
  }
  return _client;
}

// ── Global concurrency + rate-limit backoff ─────────────────────────────────────
// A per-job concurrency cap (e.g. "5 pages at a time" in chapter capture) only bounds one
// teacher's one job — it does nothing to stop ten jobs across ten teachers from summing to
// far more than the org's shared tokens-per-minute budget. This semaphore is process-wide, so
// no matter how many jobs are in flight at once, only AI_MAX_CONCURRENCY OpenAI calls are ever
// actually running; everything else queues instead of firing and colliding into a 429.
const aiConcurrency = new Semaphore(env.AI_MAX_CONCURRENCY);

// Someone is waiting on a chat reply, so it never queues behind a long extraction job.
const chatConcurrency = new Semaphore(8);

const RATE_LIMIT_MAX_ATTEMPTS = 5;
const RATE_LIMIT_BASE_BACKOFF_MS = 1500;
const RATE_LIMIT_MAX_BACKOFF_MS = 30_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 429;
}

/** Reads a numeric Retry-After header (seconds) off an OpenAI APIError, if the response sent one. */
function retryAfterMs(err: unknown): number | null {
  const headers = (err as { headers?: Record<string, string> } | undefined)?.headers;
  const raw = headers?.['retry-after'];
  const seconds = raw ? Number(raw) : NaN;
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}

/**
 * Runs one OpenAI call inside the global concurrency slot, with its own backoff-and-retry loop
 * for 429s on top of the SDK's own (smaller) retry budget — this is what makes extraction jobs
 * survive a sustained burst of load instead of surfacing a rate-limit error to the teacher. The
 * slot is released between attempts (not held for the whole backoff) so a slow-recovering call
 * doesn't also starve every other queued request of concurrency while it waits.
 */
async function callWithBackoff<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; attempt <= RATE_LIMIT_MAX_ATTEMPTS; attempt++) {
    try {
      return await aiConcurrency.run(fn);
    } catch (err) {
      const isLastAttempt = attempt === RATE_LIMIT_MAX_ATTEMPTS;
      if (!isRateLimitError(err) || isLastAttempt || failureKind(err) === 'no_credits') throw err;

      const backoff = retryAfterMs(err)
        ?? Math.min(RATE_LIMIT_MAX_BACKOFF_MS, RATE_LIMIT_BASE_BACKOFF_MS * 2 ** (attempt - 1)) + Math.random() * 500;
      logger.warn('[OpenAIProvider] Rate limited — backing off and retrying', { attempt, backoffMs: Math.round(backoff) });
      await sleep(backoff);
    }
  }
  // Unreachable (the loop always returns or throws on its last attempt) — satisfies TypeScript.
  throw new Error('Rate limit retry loop exited without resolving');
}

// ── Calls a person is waiting for ───────────────────────────────────────────────
// Every assistant question. They never queue behind extraction jobs, they end on time even
// when OpenAI never answers, and after a few silent calls in a row nobody waits on it for a while.

const FAULTS_BEFORE_REST = 3;
const REST_MS = 30_000;
let faults = 0;
let restingUntil = 0;

async function forPerson<T>(maxMs: number, maxRetries: number, call: (options: { timeout: number; maxRetries: number; signal: AbortSignal }) => Promise<T>): Promise<T> {
  const until = Date.now() + maxMs;
  let sent = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    // Never sent: nothing to pay for, so it must not read as a timed-out call.
    timer = setTimeout(() => reject(new Error(sent ? 'Request timed out.' : 'No free line to OpenAI')), maxMs);
  });
  try {
    const answer = await Promise.race([late, chatConcurrency.run(() => {
      const left = until - Date.now();
      if (left < 300) throw new Error('No free line to OpenAI');
      sent = true;
      // The signal covers the retries as well; the SDK's own timeout starts again for each try.
      return call({ timeout: left, maxRetries, signal: AbortSignal.timeout(left) });
    })]);
    faults = 0;
    return answer;
  } catch (err) {
    if (sent && ['timeout', 'other', 'bad_key'].includes(failureKind(err)) && ++faults >= FAULTS_BEFORE_REST) {
      restingUntil = Date.now() + REST_MS;
      logger.error('[OpenAIProvider] OpenAI is not answering; the assistant works without it for 30 seconds', { err: (err as Error).message });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// ── One road for every call ───────────────────────────────────────────────────
// Limit check → right model and parameters → the call → its cost written down. Callers only say
// which school and feature it is for (the type makes them), so no call can go uncounted.

interface Spent { promptTokens: number; completionTokens: number; cachedTokens: number }

function note(tag: AiCallTag, model: string, spent: Spent, durationMs: number, failure?: string): void {
  const estimatedCostUsd = costUsd(model, spent.promptTokens, spent.completionTokens, spent.cachedTokens);
  if (!isPriced(model)) logger.warn('[OpenAIProvider] No price known for this model; counted as an expensive one', { model });
  if (estimatedCostUsd > 0) aiBudget.charge(estimatedCostUsd);
  aiUsageRepository.record({
    provider: 'openai', aiModel: model, promptTokens: spent.promptTokens, completionTokens: spent.completionTokens,
    totalTokens: spent.promptTokens + spent.completionTokens, cachedTokens: spent.cachedTokens,
    estimatedCostUsd, durationMs, ...tag, schoolId: tag.schoolId ?? 'SHARED', ...(failure ? { failure } : {}),
  });
}

const readUsage = (u: OpenAI.CompletionUsage | undefined): Spent => ({
  promptTokens: u?.prompt_tokens ?? 0, completionTokens: u?.completion_tokens ?? 0, cachedTokens: u?.prompt_tokens_details?.cached_tokens ?? 0,
});

/** Once OpenAI says the account is empty, nobody waits on it again for a minute. */
const CREDIT_PAUSE_MS = 60_000;
let creditsOutUntil = 0;

/** Settings a model has refused before (its error names them). Left out from then on. */
const refusedSettings = new Map<string, Set<string>>();
/** Models OpenAI has already switched off; their replacement is used instead. */
const goneModels = new Set<string>();

type Settings = { temperature: number; maxTokens: number };
function settingsFor(model: string, { temperature, maxTokens }: Settings): Record<string, unknown> {
  const all: Record<string, unknown> = isNewFamily(model)
    // Without 'none' these models think first, which is slower, dearer and not allowed together with tools.
    ? { max_completion_tokens: maxTokens, reasoning_effort: 'none', temperature }
    : { max_tokens: maxTokens, temperature };
  for (const k of refusedSettings.get(model) ?? []) delete all[k];
  return all;
}

/** Leans high: nothing reused, the longest answer allowed, and a token for every 3 bytes (English needs about 4, Hindi about 3). */
const mostItCanCost = (model: string, body: { messages: unknown; tools?: unknown }, maxTokens: number): number =>
  costUsd(model, Math.ceil(Buffer.byteLength(JSON.stringify([body.messages, body.tools ?? []]).replace(/data:[^"]+/g, '')) / 3), maxTokens);

async function callModel(
  wanted: string, tag: AiCallTag, settings: Settings, body: Omit<OpenAI.Chat.ChatCompletionCreateParamsNonStreaming, 'model'>,
  send: (params: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming) => Promise<OpenAI.Chat.ChatCompletion>,
): Promise<{ response: OpenAI.Chat.ChatCompletion; model: string; spent: Spent; durationMs: number }> {
  if (Date.now() < creditsOutUntil) throw new AiCreditsError();
  if (aiBudget.timeLeft() < 500) throw new Error('No time left for AI in this question');
  if (Date.now() < restingUntil && aiBudget.timeLeft() !== Infinity) throw new Error('OpenAI is not answering');
  let model = liveModel(wanted);
  if (goneModels.has(model)) model = successorOf(model) ?? model;
  const ended = await aiBudget.admit(mostItCanCost(model, body, settings.maxTokens));
  try {
    return await attemptCall(model, tag, settings, body, send);
  } finally {
    ended();
  }
}

async function attemptCall(
  model: string, tag: AiCallTag, settings: Settings, body: Omit<OpenAI.Chat.ChatCompletionCreateParamsNonStreaming, 'model'>,
  send: (params: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming) => Promise<OpenAI.Chat.ChatCompletion>,
): Promise<{ response: OpenAI.Chat.ChatCompletion; model: string; spent: Spent; durationMs: number }> {
  for (let attempt = 0; ; attempt++) {
    const start = Date.now();
    try {
      const response = await send({ ...body, ...settingsFor(model, settings), model });
      const spent = readUsage(response.usage);
      const durationMs = Date.now() - start;
      note(tag, model, spent, durationMs);
      return { response, model, spent, durationMs };
    } catch (err) {
      const kind = failureKind(err);
      const next = successorOf(model);
      if (attempt < 3 && kind === 'model_gone' && next) {
        logger.warn('[OpenAIProvider] Model no longer exists; using its replacement', { model, next });
        goneModels.add(model);
        model = next;
        continue;
      }
      const setting = kind === 'bad_request' ? (err as { param?: string }).param : undefined;
      if (attempt < 3 && setting && ['temperature', 'reasoning_effort'].includes(setting) && !refusedSettings.get(model)?.has(setting)) {
        logger.warn('[OpenAIProvider] Model refused a setting; trying without it', { model, setting });
        refusedSettings.set(model, new Set([...(refusedSettings.get(model) ?? []), setting]));
        continue;
      }
      if (kind === 'no_credits') {
        creditsOutUntil = Date.now() + CREDIT_PAUSE_MS;
        logger.error('[OpenAIProvider] OpenAI account is out of credits, or its key has reached its spend limit; pausing for a minute', { code: (err as { code?: string }).code });
      }
      // A call we stopped waiting for may still be billed, so its question is counted (about 3 characters a token).
      const lost = kind === 'timeout' ? Math.ceil(JSON.stringify(body.messages).replace(/data:[^"]+/g, '').length / 3) : 0;
      note(tag, model, { promptTokens: lost, completionTokens: 0, cachedTokens: 0 }, Date.now() - start, kind);
      throw kind === 'no_credits' ? new AiCreditsError() : err;
    }
  }
}

function toOpenAiMessage(m: LLMChatMessage): OpenAI.Chat.ChatCompletionMessageParam {
  if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
  if (m.role === 'assistant') {
    return {
      role: 'assistant',
      content: m.content || null,
      ...(m.toolCalls?.length ? { tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: 'function' as const, function: { name: c.name, arguments: c.arguments } })) } : {}),
    };
  }
  return { role: m.role, content: m.content };
}

// ── Provider ──────────────────────────────────────────────────────────────────

export const openaiProvider: ILLMProvider = {
  name: 'openai',
  model: env.OPENAI_MODEL,

  isAvailable(): boolean {
    return Boolean(env.OPENAI_API_KEY);
  },

  async complete(input: LLMCompletionInput): Promise<LLMCompletionOutput> {
    const wanted = input.model ?? (input.tier === 'reasoning' ? env.OPENAI_REASONING_MODEL : env.OPENAI_MODEL);
    try {
      const userContent: OpenAI.Chat.ChatCompletionContentPart[] | string = input.imageDataUri
        ? [
            { type: 'text', text: input.userPrompt },
            { type: 'image_url', image_url: { url: input.imageDataUri, detail: 'high' } },
          ]
        : input.userPrompt;

      const { response, model, spent, durationMs } = await callModel(
        wanted, input.usage, { temperature: input.temperature ?? 0.4, maxTokens: input.maxTokens ?? 600 },
        {
          response_format: input.jsonResponse ? { type: 'json_object' } : { type: 'text' },
          messages: [
            { role: 'system', content: input.systemPrompt },
            { role: 'user', content: userContent },
          ],
        },
        (params) => {
          const left = aiBudget.timeLeft();
          return left === Infinity
            ? callWithBackoff(() => getClient().chat.completions.create(params))
            : forPerson(left, 3, (options) => getClient().chat.completions.create(params, options));
        },
      );

      const choice = response.choices[0];
      const finishReason = choice.finish_reason;
      logger.info('[OpenAIProvider] Completion OK', { model, promptTokens: spent.promptTokens, completionTokens: spent.completionTokens, finishReason, durationMs });
      if (finishReason === 'length') {
        // Not an error by itself — callers that asked for structured JSON treat this as a
        // signal to retry with a smaller ask/bigger budget rather than failing outright.
        logger.warn('[OpenAIProvider] Completion truncated by maxTokens', { model, completionTokens: spent.completionTokens });
      }
      return {
        content: choice.message.content ?? '',
        promptTokens: spent.promptTokens, completionTokens: spent.completionTokens, totalTokens: spent.promptTokens + spent.completionTokens,
        model, durationMs, finishReason,
      };
    } catch (err) {
      logger.error('[OpenAIProvider] Completion failed', { model: wanted, err });
      throw err;
    }
  },

  /**
   * One step of a tool-using conversation. A person is waiting on it, so it has its own
   * concurrency limit, a short deadline and one quick retry, instead of the long rate-limit
   * backoff the batch jobs use.
   */
  async chat(input: LLMChatInput): Promise<LLMChatOutput> {
    const wanted = input.model ?? env.OPENAI_ASSISTANT_MODEL;
    try {
      const { response, model, spent, durationMs } = await callModel(
        wanted, input.usage, { temperature: 0, maxTokens: input.maxTokens ?? 700 },
        {
          messages: input.messages.map(toOpenAiMessage),
          tools: input.tools.map((t) => ({ type: 'function' as const, function: { name: t.name, description: t.description, parameters: t.parameters } })),
          tool_choice: input.toolChoice,
        },
        (params) => forPerson(Math.min(input.timeoutMs ?? 15_000, aiBudget.timeLeft()), 1, (options) => getClient().chat.completions.create(params, options)),
      );
      const choice = response.choices[0];
      return {
        content: choice.message.content ?? '',
        toolCalls: (choice.message.tool_calls ?? []).flatMap((c) => (c.type === 'function' ? [{ id: c.id, name: c.function.name, arguments: c.function.arguments }] : [])),
        promptTokens: spent.promptTokens, completionTokens: spent.completionTokens, totalTokens: spent.promptTokens + spent.completionTokens,
        model, durationMs, finishReason: choice.finish_reason,
      };
    } catch (err) {
      logger.error('[OpenAIProvider] Chat step failed', { model: wanted, err: (err as Error).message });
      throw err;
    }
  },

  /** Generates normalized embeddings via OpenAI text-embedding-3-small inside the global backoff/semaphore guard. */
  async embed(texts: string[], model = 'text-embedding-3-small', dimensions = 512): Promise<number[][]> {
    if (!texts.length) return [];
    if (Date.now() < creditsOutUntil) throw new AiCreditsError();
    const ended = await aiBudget.admit(mostItCanCost(model, { messages: texts }, 0));
    try {
      const start = Date.now();
      const response = await callWithBackoff(() =>
        getClient().embeddings.create({
          model,
          input: texts,
          dimensions,
        }),
      );
      note({ feature: 'assistant_routing' }, model, { promptTokens: response.usage?.prompt_tokens ?? 0, completionTokens: 0, cachedTokens: 0 }, Date.now() - start);
      return response.data
        .sort((a, b) => a.index - b.index)
        .map((item) => item.embedding);
    } finally {
      ended();
    }
  },
};
