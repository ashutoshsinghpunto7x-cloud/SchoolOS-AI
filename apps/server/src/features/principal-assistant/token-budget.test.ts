import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../ai/providers/llm/openai.provider', () => ({
  openaiProvider: { complete: vi.fn(async () => ({ content: '{"id":"none"}', promptTokens: 1, completionTokens: 1, totalTokens: 2, model: 'stub', durationMs: 0 })), isAvailable: () => true },
  estimateCost: () => 0,
}));
import { openaiProvider } from '../ai/providers/llm/openai.provider';
import { routeMessage } from './unified-router';
import { routeLocally } from './nlu/local-router';

const opts = {
  navigation: [{ id: 'NAV_FEES', description: 'Fees — fee screen' }],
  actions: [{ id: 'SEND_FEE_REMINDER', description: 'Send fee reminders to parents' }],
  intents: [{ id: 'FEE_SUMMARY', description: 'Fee collection summary' }],
};

describe('token budget', () => {
  beforeEach(() => vi.clearAllMocks());

  it('does not call the model for a message with no school word in it', async () => {
    const r = await routeMessage('asdf qwer zxcv', opts);
    expect(openaiProvider.complete).not.toHaveBeenCalled();
    expect(r.decision.kind).toBe('unsupported');
    expect(r.usage.totalTokens).toBe(0);
  });

  it('still calls the model, with a short list, when the local router is unsure', async () => {
    const msg = 'call class 7 parents for fee reminder';
    expect(routeLocally(msg, '2026-12-24').decision).toBeNull();
    await routeMessage(msg, opts);
    expect(openaiProvider.complete).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(openaiProvider.complete).mock.calls[0][0];
    expect(sent.maxTokens).toBeLessThanOrEqual(40);
    expect(sent.systemPrompt.length / 4).toBeLessThan(800);
  });
});
