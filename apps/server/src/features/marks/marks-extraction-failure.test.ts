import { beforeEach, describe, expect, it, vi } from 'vitest';

const complete = vi.hoisted(() => vi.fn());
const jobs = vi.hoisted(() => ({ create: vi.fn(async () => ({ _id: 'J1' })), markCompleted: vi.fn(async () => undefined), markFailed: vi.fn(async () => undefined) }));
vi.mock('../ai/providers/llm/openai.provider', () => ({ openaiProvider: { complete, isAvailable: () => true } }));
vi.mock('./ai-extraction-job.repository', () => ({ aiExtractionJobRepository: jobs }));
vi.mock('./marks.service', () => ({ marksService: { getEntryTable: async () => ({ exam: { components: [{ name: 'Theory', maxMarks: 20 }] }, rows: [] }) } }));

import { AiCreditsError } from '../ai/ai-errors';
import { marksExtractionService } from './marks-extraction.service';

const ctx = { userId: 'T1', schoolId: 'S1', role: 'teacher', displayName: 'T' } as never;
const read = async () => {
  await marksExtractionService.enqueueExtractFromImage({ examId: 'E', class: '6', section: 'A', subjectName: 'Maths' }, 'data:image/png;base64,x', ctx);
  await vi.waitFor(() => expect(jobs.markFailed).toHaveBeenCalled());
  return (jobs.markFailed.mock.calls as unknown[][])[0][1] as string;
};

describe('a marks photo that could not be read', () => {
  beforeEach(() => { complete.mockReset(); jobs.markFailed.mockClear(); });
  it('never shows the teacher why OpenAI refused', async () => {
    for (const err of [new AiCreditsError(), Object.assign(new Error('401 Incorrect API key provided: sk-abc'), { status: 401 }), new Error('429 Your API key has reached its configured spend limit.')]) {
      complete.mockRejectedValue(err); jobs.markFailed.mockClear();
      const said = await read();
      expect(said).toMatch(/try again/i);
      expect(said).not.toMatch(/key|credit|limit|openai|429|401/i);
    }
  });
  it('still says what the teacher can do about an unreadable photo', async () => {
    complete.mockResolvedValue({ content: 'not json' });
    expect(await read()).toMatch(/clearer photo/i);
  });
});
