import { describe, it, expect } from 'vitest';
import { agentSelector } from './agent-selector';
import { resolveOptionOwner } from './agent-registry';
import { NAVIGATION_TARGETS } from '../navigation.targets';
import { attendanceIntents } from '../principal-assistant.intents';
import { feeIntents } from '../fees.intents';
import { admissionsIntents } from '../admissions.intents';
import { peopleIntents } from '../people.intents';
import { isIntentAllowed } from '../intent-access';
import { principalAssistantActionService } from '../principal-assistant.action.service';
import { CORPUS } from '../eval/routing-corpus';
import { resolveFollowUp, updateState, emptyState } from '../conversation-state';
import { matchDeterministicRoute } from '../deterministic-router';
import type { RouteOptions } from '../unified-router';
import { EXTRA_QUERIES, type ExtraQuery } from '../eval/routing-corpus-extra';


describe('500+ Query AI Stress Test (Corpus + Extra + Follow-ups + Deterministic + Actions)', () => {
  const allIntents = [...attendanceIntents, ...feeIntents, ...admissionsIntents, ...peopleIntents];
  const opts: RouteOptions = {
    navigation: NAVIGATION_TARGETS.map((t) => ({ id: t.id, description: `${t.label} — ${t.description}` })),
    actions: principalAssistantActionService.listActions('principal'),
    intents: allIntents
      .filter((i) => isIntentAllowed(i.id, 'principal'))
      .map((i) => ({ id: i.id, description: i.description })),
  };

  it('passes 99%+ micro-agent Top-K retrieval across 430+ single-turn corpus + messy queries', async () => {
    const actionableCorpus: ExtraQuery[] = CORPUS.filter(([, kind]) => kind !== 'unsupported').map(
      ([m, k, ids]) => [m, k as 'intent' | 'action' | 'navigate', ids],
    );
    const combined = [...actionableCorpus, ...EXTRA_QUERIES];
    const failures: string[] = [];

    for (const [msg, kind, expectedIds] of combined) {
      const { scopedOptions, selectedAgents } = await agentSelector.selectScopedOptions(msg, opts, 3);
      const pool =
        kind === 'navigate'
          ? scopedOptions.navigation
          : kind === 'action'
            ? scopedOptions.actions
            : scopedOptions.intents;

      const poolIds = new Set(pool.map((o) => o.id));
      const matched = expectedIds.some((id) => poolIds.has(id));
      if (!matched) {
        failures.push(
          `"${msg}" -> want ${kind}:${expectedIds.join('|')} | picked [${selectedAgents.map((a) => `${a.agentId}:${a.score}`).join(', ')}]`,
        );
      }
    }

    if (failures.length) {
      console.log(`\n500-STRESS FAILURES (${failures.length}/${combined.length}):\n` + failures.join('\n'));
    }
    const recall = (combined.length - failures.length) / combined.length;
    console.log(`\nSINGLE-TURN RECALL: ${combined.length - failures.length}/${combined.length} (${(recall * 100).toFixed(1)}%)`);
    expect(combined.length).toBeGreaterThanOrEqual(400);
    expect(recall).toBeGreaterThanOrEqual(0.99);
  });

  it('resolves 40+ multi-turn follow-up & deterministic queries accurately', () => {
    const TODAY = '2026-12-02';
    const studentDisambigState = updateState(emptyState(), {
      message: "Aryan Sharma's fees",
      reply: 'Which Aryan Sharma?',
      intentId: 'STUDENT_LOOKUP',
      topicChanged: false,
      today: TODAY,
      params: { studentName: 'Aryan Sharma' },
    });

    const classFollowUps = ['7 A', '7A', 'class 7 A', '7th A', 'class 6 B', '8C', 'section A'];
    for (const reply of classFollowUps) {
      const stateToUse =
        reply === 'section A'
          ? updateState(studentDisambigState, {
              message: 'Aryan Sharma class 7',
              reply: 'Which section?',
              intentId: 'STUDENT_LOOKUP',
              topicChanged: false,
              today: TODAY,
              params: { studentName: 'Aryan Sharma', className: '7' },
            })
          : studentDisambigState;
      const res = resolveFollowUp(reply, stateToUse, TODAY);
      expect(res.deterministic, `Expected deterministic for "${reply}"`).toBe(true);
      expect(res.message.toLowerCase()).toContain('aryan sharma');
      expect(res.message.toLowerCase()).toContain('fees');
    }

    const attTodayState = updateState(emptyState(), {
      message: "today's attendance",
      reply: 'Class 6-A: 20 present',
      intentId: 'ATTENDANCE_SUMMARY',
      topicChanged: false,
      today: TODAY,
      dateRange: { from: TODAY, to: TODAY, label: 'today' },
    });

    for (const cls of ['6 A', '6A', 'class 6 A', '7 B', '9C', '10 A']) {
      const res = resolveFollowUp(cls, attTodayState, TODAY);
      expect(res.deterministic, `Expected deterministic for "${cls}"`).toBe(true);
      expect(res.message.toLowerCase()).toContain('attendance');
      expect(res.message.toLowerCase()).toContain('today');
    }

    // Deterministic router typo & nav checks
    const detChecks: Array<[string, string]> = [
      ['open attendance page', 'NAV_ATTENDANCE'],
      ['fees page kholo', 'NAV_FEES'],
      ['open leave approvals', 'NAV_LEAVE_APPROVALS'],
      ['open leave requests', 'PENDING_LEAVE_REQUESTS'],
      ['open timetable', 'NAV_SCHOOL_TIMETABLE'],
      ['open settings', 'NAV_SETTINGS'],
      ['open enquiries', 'NAV_ENQUIRIES'],
      ['open transport', 'NAV_TRANSPORT'],
      ['open discount approvals', 'NAV_DISCOUNT_APPROVALS'],
      ['fee summary', 'FEE_SUMMARY'],
      ['total fees collected', 'TOTAL_FEES_COLLECTED'],
      ['total fees pending', 'TOTAL_FEES_OUTSTANDING'],
      ['pending leave requests', 'PENDING_LEAVE_REQUESTS'],
      ['fee defaulters list', 'FEE_DEFAULTERS'],
      ['lowest attendance class', 'LOWEST_ATTENDANCE_CLASS'],
      ['highest attendance class', 'HIGHEST_ATTENDANCE_CLASS'],
    ];
    for (const [q, expectedId] of detChecks) {
      const d = matchDeterministicRoute(q, 'principal');
      expect(d?.id, `Deterministic match for "${q}"`).toBe(expectedId);
    }

    // Verify every single action in the registry maps to a valid micro-agent
    for (const act of opts.actions) {
      const owner = resolveOptionOwner('action', act.id, act.description);
      expect(['attendance', 'fees', 'admissions', 'timetable', 'people', 'comms']).toContain(owner);
    }
  });
});
