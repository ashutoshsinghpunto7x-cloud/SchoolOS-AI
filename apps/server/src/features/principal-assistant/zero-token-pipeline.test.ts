// End-to-end through principalAssistantService.chat(): common questions must be
// answered with ZERO model calls, and a question the local router cannot settle
// must reach the model as ONE small call — never the old 5,000-token prompt.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { emptyState, type ConversationState } from './conversation-state';
import { DATA_FIXTURES } from './eval/data-fixtures';

const llm = vi.hoisted(() => ({
  complete: vi.fn(),
  embed: vi.fn(),
  isAvailable: vi.fn(() => true),
}));
vi.mock('../ai/providers/llm/openai.provider', () => ({ openaiProvider: llm, estimateCost: () => 0 }));

const store = vi.hoisted(() => ({ state: null as ConversationState | null }));
vi.mock('./conversation-state.store', () => ({
  conversationStateStore: {
    load: vi.fn(async () => store.state ?? emptyState()),
    save: vi.fn(async (_s: string, _u: string, st: ConversationState) => { store.state = st; }),
    clear: vi.fn(async () => { store.state = null; }),
  },
}));
// Questions naming a day are answered from that day's records, under the same intent.
const records = vi.hoisted(() => ({ answer: vi.fn() }));
vi.mock('./record-answer.data', () => ({ answerRecordQuestion: records.answer }));
vi.mock('../audit/audit.service', () => ({ auditService: { log: vi.fn() } }));
vi.mock('../ai/ai.repository', () => ({ aiUsageRepository: { record: vi.fn() } }));

import { principalAssistantService } from './principal-assistant.service';
import { attendanceIntents } from './principal-assistant.intents';
import { feeIntents } from './fees.intents';
import { admissionsIntents } from './admissions.intents';
import { peopleIntents } from './people.intents';
import { RECORD_INTENT, type RecordQuestion } from './record-question';
import { principalAssistantData } from './principal-assistant.data';

const ctx = { userId: 'u1', schoolId: '000000000000000000000001', displayName: 'Principal', role: 'principal' };
const fetched: string[] = [];

beforeAll(() => {
  // Any stray database query fails at once instead of hanging the test.
  mongoose.set('bufferCommands', false);
  for (const intent of [...attendanceIntents, ...feeIntents, ...admissionsIntents, ...peopleIntents]) {
    intent.fetchData = async () => { fetched.push(intent.id); return DATA_FIXTURES[intent.id]; };
  }
  records.answer.mockImplementation(async (_ctx: unknown, q: RecordQuestion) => { fetched.push(RECORD_INTENT[q.subject]); return 'answered from that day'; });
  vi.spyOn(principalAssistantData, 'getClassAttendanceList').mockResolvedValue([] as never);
  vi.spyOn(principalAssistantData, 'getTeacherCounts').mockResolvedValue({ present: 27, absent: 3, total: 30 } as never);
});

beforeEach(() => {
  llm.complete.mockReset();
  llm.embed.mockReset();
  store.state = null;
  fetched.length = 0;
});

const ask = (message: string) => principalAssistantService.chat({ message }, ctx);
const text = (r: unknown) => (r as { reply?: string }).reply ?? '';

describe('zero-token pipeline', () => {
  const COMMON: [string, string][] = [
    ['how many teachers are absent today', 'TEACHER_ABSENT_COUNT'],
    ['which class has lowest attendance today', 'LOWEST_ATTENDANCE_CLASS'],
    ['total fees outstanding', 'TOTAL_FEES_OUTSTANDING'],
    ['fee defaulters of class 7', 'FEE_DEFAULTERS'],
    ['kitni fees pending hai', 'TOTAL_FEES_OUTSTANDING'],
    ['kaun kaun teacher kal chutti pe hai', 'TEACHERS_ON_LEAVE'],
    ['pending leave requests', 'PENDING_LEAVE_REQUESTS'],
    ['students below 75% attendance', 'LOW_ATTENDANCE_STUDENTS'],
    ['top 5 students of class 8', 'TOP_BOTTOM_STUDENTS'],
    ['failed students in class 9', 'FAILED_STUDENTS'],
    ['aaj kitni enquiry aayi', 'TODAYS_ENQUIRIES'],
    ['open maintenance requests', 'OPEN_MAINTENANCE'],
    ['salary status this month', 'PAYROLL_SUMMARY'],
    ['आज कितने शिक्षक अनुपस्थित हैं', 'TEACHER_ABSENT_COUNT'],
  ];

  for (const [question, intentId] of COMMON) {
    it(`"${question}" → ${intentId} with no model call`, async () => {
      const r = await ask(question);
      expect(fetched).toEqual([intentId]);
      expect(llm.complete).not.toHaveBeenCalled();
      expect(llm.embed).not.toHaveBeenCalled();
      expect(text(r)).toBeTruthy();
      expect(text(r)).not.toMatch(/undefined|\[object Object\]|NaN/);
    });
  }

  it('answers greetings, thanks and out-of-scope asks with fixed replies', async () => {
    for (const m of ['hello', 'thank you', "what's the weather in delhi", 'delete all student records']) {
      const r = await ask(m);
      expect(text(r)).toBeTruthy();
    }
    expect(llm.complete).not.toHaveBeenCalled();
    expect(fetched).toEqual([]);
  });

  it('opens a screen with no model call', async () => {
    const r = await ask('open fee collection');
    expect(llm.complete).not.toHaveBeenCalled();
    expect((r as { type: string }).type).toBe('navigate');
  });

  it('a reasoning question gets exactly one compact write-up call', async () => {
    llm.complete.mockResolvedValue({ content: 'Class 10-B is lowest because…', model: 'gpt-4o-mini', promptTokens: 300, completionTokens: 40, totalTokens: 340, durationMs: 5 });
    const r = await ask('why is fee collection lowest in class 10b, suggest what to do');
    expect(llm.complete).toHaveBeenCalledTimes(1);
    const call = llm.complete.mock.calls[0][0] as { systemPrompt: string; userPrompt: string; maxTokens: number };
    expect(call.maxTokens).toBeLessThanOrEqual(350);
    expect((call.systemPrompt + call.userPrompt).length).toBeLessThan(4000);
    expect(text(r)).toContain('10-B');
  });

  it('an unclear question reaches the model as one small shortlist call, not the full menu', async () => {
    llm.complete.mockResolvedValue({ content: '{"id":"FEE_SUMMARY","student":null,"teacher":null}', model: 'gpt-4o-mini', promptTokens: 200, completionTokens: 10, totalTokens: 210, durationMs: 5 });
    await ask('give me the money picture for this term overall please');
    expect(llm.embed).not.toHaveBeenCalled();
    const routerCalls = llm.complete.mock.calls.map((c) => c[0] as { systemPrompt: string; userPrompt: string; maxTokens: number });
    expect(routerCalls.length).toBeLessThanOrEqual(1);
    for (const c of routerCalls) {
      expect(c.maxTokens).toBeLessThanOrEqual(40);
      // ~4 chars a token: the old unscoped router prompt was ~21,000 characters.
      expect((c.systemPrompt + c.userPrompt).length).toBeLessThan(6000);
    }
  });

  it('still answers from code when the model is unavailable', async () => {
    llm.isAvailable.mockReturnValueOnce(false);
    const r = await ask('total fees collected');
    expect(text(r)).toContain('₹41,20,000');
    expect(llm.complete).not.toHaveBeenCalled();
  });
});
