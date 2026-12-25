import { beforeEach, describe, expect, it, vi } from 'vitest';

// No test here reaches OpenAI: the client is a stand-in that says what the real one would.
const api = vi.hoisted(() => ({ create: vi.fn(), embed: vi.fn() }));
const usage = vi.hoisted(() => ({ record: vi.fn() }));
vi.mock('openai', () => ({ default: class { chat = { completions: { create: api.create } }; embeddings = { create: api.embed }; } }));
vi.mock('./ai.repository', () => ({ aiUsageRepository: usage }));
// The error log's database models cannot be loaded twice, and `provider()` below loads everything afresh.
vi.mock('../../lib/error-events', () => ({ recordErrorEvent: vi.fn() }));
vi.mock('../../lib/security-events', () => ({ recordSecurityEvent: vi.fn() }));

import { costUsd, isPriced, liveModel, successorOf } from './ai-models';
import { AiCreditsError, failureKind, limitReply } from './ai-errors';

const ok = (content = 'hi') => ({ choices: [{ message: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 2000, completion_tokens: 100, prompt_tokens_details: { cached_tokens: 1500 } } });
const apiError = (status: number, code: string, message = code, param?: string) => Object.assign(new Error(message), { status, code, param });

/** A fresh provider each time: it remembers switched-off models and an empty account. */
async function provider() {
  vi.resetModules();
  return (await import('./providers/llm/openai.provider')).openaiProvider;
}
const tag = { schoolId: 'S1', feature: 'test' };
const chat = async (p: Awaited<ReturnType<typeof provider>>, model: string) => p.chat!({ model, messages: [{ role: 'user', content: 'hello' }], tools: [], toolChoice: 'auto', usage: tag });

beforeEach(() => { api.create.mockReset(); usage.record.mockReset(); });

describe('what a call costs', () => {
  it('charges reused text less, and prices dated names like the plain one', () => {
    expect(costUsd('gpt-4.1', 1_000_000, 0)).toBeCloseTo(2);
    expect(costUsd('gpt-4.1', 1_000_000, 1_000_000, 1_000_000)).toBeCloseTo(8.5);
    expect(costUsd('gpt-4.1-2025-04-14', 1000, 100)).toBe(costUsd('gpt-4.1', 1000, 100));
    expect(costUsd('gpt-6-luna', 1_000_000, 1_000_000, 1_000_000)).toBeCloseTo(0.51);
  });
  it('never treats an unknown model as free', () => {
    expect(isPriced('gpt-9-nova')).toBe(false);
    expect(costUsd('gpt-9-nova', 1000, 1000)).toBeGreaterThan(costUsd('gpt-4.1', 1000, 1000));
  });
});

describe('models OpenAI is switching off', () => {
  it('moves by itself just before 14 January 2027, not earlier', () => {
    expect(liveModel('gpt-4.1', Date.parse('2027-01-12T12:00:00+05:30'))).toBe('gpt-4.1');
    expect(liveModel('gpt-4.1', Date.parse('2027-01-13T12:00:00+05:30'))).toBe('gpt-6-sol');
    expect(liveModel('gpt-4o-mini', Date.parse('2027-02-01'))).toBe('gpt-6-luna');
    expect(successorOf('gpt-6-sol')).toBeUndefined();
  });
  it('uses the replacement at once if a model is already gone, and does not ask for it again', async () => {
    const p = await provider();
    api.create.mockRejectedValueOnce(apiError(404, 'model_not_found')).mockResolvedValue(ok());
    expect((await chat(p, 'gpt-4.1')).model).toBe('gpt-6-sol');
    await chat(p, 'gpt-4.1');
    expect(api.create.mock.calls.map((c) => c[0].model)).toEqual(['gpt-4.1', 'gpt-6-sol', 'gpt-6-sol']);
  });
  it('sends each family the settings it accepts', async () => {
    const p = await provider();
    api.create.mockResolvedValue(ok());
    await chat(p, 'gpt-4.1-mini');
    await chat(p, 'gpt-6-luna');
    const [older, newer] = api.create.mock.calls.map((c) => c[0]);
    expect(older).toMatchObject({ max_tokens: 700, temperature: 0 });
    expect(older).not.toHaveProperty('reasoning_effort');
    expect(newer).toMatchObject({ max_completion_tokens: 700, reasoning_effort: 'none' });
    expect(newer).not.toHaveProperty('max_tokens');
  });
  it('drops a setting the model refuses, and remembers', async () => {
    const p = await provider();
    api.create.mockRejectedValueOnce(apiError(400, 'unsupported_value', 'no temperature', 'temperature')).mockResolvedValue(ok());
    await chat(p, 'gpt-6-luna');
    await chat(p, 'gpt-6-luna');
    expect(api.create.mock.calls.map((c) => 'temperature' in c[0])).toEqual([true, false, false]);
  });
});

describe('every call is written down once', () => {
  it('for a chat step and for a plain completion', async () => {
    const p = await provider();
    api.create.mockResolvedValue(ok());
    await chat(p, 'gpt-4.1');
    await p.complete({ systemPrompt: 's', userPrompt: 'u', usage: { feature: 'translations' } });
    expect(usage.record).toHaveBeenCalledTimes(2);
    expect(usage.record.mock.calls[0][0]).toMatchObject({ schoolId: 'S1', feature: 'test', aiModel: 'gpt-4.1', cachedTokens: 1500, estimatedCostUsd: costUsd('gpt-4.1', 2000, 100, 1500) });
    expect(usage.record.mock.calls[1][0]).toMatchObject({ schoolId: 'SHARED', feature: 'translations' });
  });
  it('also when it fails, with the reason', async () => {
    const p = await provider();
    api.create.mockRejectedValue(apiError(500, 'server_error'));
    await expect(chat(p, 'gpt-4.1')).rejects.toThrow();
    expect(usage.record).toHaveBeenCalledTimes(1);
    expect(usage.record.mock.calls[0][0]).toMatchObject({ failure: 'other', estimatedCostUsd: 0 });
  });
  it('counts a call that timed out, because OpenAI may still bill it', async () => {
    const p = await provider();
    api.create.mockRejectedValue(new Error('Request timed out.'));
    await expect(chat(p, 'gpt-4.1')).rejects.toThrow();
    expect(usage.record.mock.calls[0][0].estimatedCostUsd).toBeGreaterThan(0);
  });
});

describe('an empty OpenAI account', () => {
  it('is noticed at once, without retries, and not asked again for a minute', async () => {
    const p = await provider();
    api.create.mockRejectedValue(apiError(429, 'insufficient_quota', 'You exceeded your current quota'));
    await expect(p.complete({ systemPrompt: 's', userPrompt: 'u', usage: tag })).rejects.toMatchObject({ name: 'AiCreditsError' });
    await expect(chat(p, 'gpt-4.1')).rejects.toMatchObject({ name: 'AiCreditsError' });
    expect(api.create).toHaveBeenCalledTimes(1);
  });
  it('is noticed the same way when only the key has reached its own spend limit', async () => {
    const p = await provider();
    // As OpenAI sent it on 2026-12-25.
    api.create.mockRejectedValue(Object.assign(apiError(429, 'api_key_spend_limit_exceeded', '429 Your API key has reached its configured spend limit.'), { type: 'insufficient_quota' }));
    await expect(p.complete({ systemPrompt: 's', userPrompt: 'u', usage: tag })).rejects.toMatchObject({ name: 'AiCreditsError' });
    await expect(chat(p, 'gpt-4.1')).rejects.toMatchObject({ name: 'AiCreditsError' });
    expect(api.create).toHaveBeenCalledTimes(1);
    // Either half of that answer is enough.
    expect(failureKind(apiError(429, 'project_spend_limit_exceeded'))).toBe('no_credits');
    expect(failureKind(Object.assign(apiError(429, 'something_new'), { type: 'insufficient_quota' }))).toBe('no_credits');
  });
  it('is told apart from being busy', () => {
    expect(failureKind(apiError(429, 'rate_limit_exceeded'))).toBe('busy');
    expect(failureKind(apiError(429, 'insufficient_quota'))).toBe('no_credits');
    expect(failureKind(new AiCreditsError())).toBe('no_credits');
    expect(failureKind(apiError(401, 'invalid_api_key'))).toBe('bad_key');
  });
  it('is never what a school reads', () => {
    for (const said of [limitReply('en'), limitReply('hi'), new AiCreditsError().message]) expect(said).not.toMatch(/credit|openai|quota|service|unavailable|error|spend/i);
  });
});
