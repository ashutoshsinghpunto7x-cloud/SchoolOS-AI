// What happens to a question when OpenAI is silent, broken or busy. No request leaves the computer.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const create = vi.hoisted(() => vi.fn());
vi.mock('openai', () => ({ default: class { chat = { completions: { create } }; } }));
vi.mock('../../ai.repository', () => ({ aiUsageRepository: { record: vi.fn() } }));

import { AiBudgetDay, AiLimit, aiBudget } from '../../ai-budget';
import { openaiProvider } from './openai.provider';

const answer = { choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } };
const never = (_p: unknown, o?: { signal?: AbortSignal }) => new Promise((_, reject) => o?.signal?.addEventListener('abort', () => reject(new Error('Request was aborted.'))));
const input = { systemPrompt: 's', userPrompt: 'u', usage: { schoolId: 'S1', feature: 'test' } } as never;

/** One assistant question that makes one AI call. */
const question = (aiMs?: number) => aiBudget.run('S1', () => openaiProvider.complete(input), aiMs).then(() => 'answered', (e: Error) => e.message);

beforeEach(() => {
  create.mockReset();
  vi.spyOn(AiLimit, 'find').mockReturnValue({ lean: async () => [] } as never);
  vi.spyOn(AiBudgetDay, 'findById').mockReturnValue({ lean: async () => null } as never);
  vi.spyOn(AiBudgetDay, 'updateOne').mockResolvedValue({} as never);
});

describe('a question never waits on OpenAI for long', () => {
  it('ends on time when OpenAI never answers', async () => {
    create.mockImplementation(never);
    const t = Date.now();
    expect(await question(800)).toMatch(/timed out|abort/i);
    expect(Date.now() - t).toBeLessThan(2500);
  });

  it('ends on time even when the request ignores being cancelled', async () => {
    create.mockImplementation(() => new Promise(() => {}));
    const t = Date.now();
    expect(await question(800)).toMatch(/timed out/i);
    expect(Date.now() - t).toBeLessThan(2500);
  });

  it('answers normally, and one silent call in between changes nothing', async () => {
    create.mockResolvedValueOnce(answer).mockImplementationOnce(never).mockResolvedValue(answer);
    expect(await question()).toBe('answered');
    expect(await question(700)).toMatch(/timed out|abort/i);
    expect(await question()).toBe('answered');
    expect(await question()).toBe('answered');
  });

  // Last: from here on the provider rests.
  it('stops waiting on OpenAI after three silent calls, then the rest fall back at once', async () => {
    create.mockImplementation(never);
    await Promise.all([question(700), question(700), question(700)]);
    const t = Date.now();
    expect(await question()).toMatch(/not answering/);
    expect(Date.now() - t).toBeLessThan(300);
    expect(create).toHaveBeenCalledTimes(3);
  });
});
