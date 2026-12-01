import { describe, it, expect } from 'vitest';
import { agentSelector } from './agent-selector';
import { NAVIGATION_TARGETS } from '../navigation.targets';
import { attendanceIntents } from '../principal-assistant.intents';
import { feeIntents } from '../fees.intents';
import { admissionsIntents } from '../admissions.intents';
import { peopleIntents } from '../people.intents';
import { isIntentAllowed } from '../intent-access';
import { principalAssistantActionService } from '../principal-assistant.action.service';
import { CORPUS } from '../eval/routing-corpus';
import type { RouteOptions } from '../unified-router';

describe('Micro-Agent Selector Stress Test against full Routing Corpus (200+ queries)', () => {
  const allIntents = [...attendanceIntents, ...feeIntents, ...admissionsIntents, ...peopleIntents];
  const opts: RouteOptions = {
    navigation: NAVIGATION_TARGETS.map((t) => ({ id: t.id, description: `${t.label} — ${t.description}` })),
    actions: principalAssistantActionService.listActions(),
    intents: allIntents.filter((i) => isIntentAllowed(i.id, 'principal')).map((i) => ({ id: i.id, description: i.description })),
  };

  it('retains the expected target ID inside Top-K scoped options across all corpus queries', async () => {
    const actionableCases = CORPUS.filter(([, kind]) => kind !== 'unsupported');
    const failures: string[] = [];

    for (const [msg, kind, expectedIds] of actionableCases) {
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
          `"${msg}" -> want ${kind}:${expectedIds.join('|')} | picked agents: [${selectedAgents.map((a) => `${a.agentId}:${a.score}`).join(', ')}]`,
        );
      }
    }

    if (failures.length > 0) {
      console.log(`\nCORPUS FAILURES (${failures.length}/${actionableCases.length}):\n` + failures.join('\n'));
    }
    const recall = (actionableCases.length - failures.length) / actionableCases.length;
    console.log(`\nCORPUS RECALL: ${actionableCases.length - failures.length}/${actionableCases.length} (${(recall * 100).toFixed(1)}%)`);
    expect(recall).toBeGreaterThanOrEqual(0.95);
  });

  it('syncs all app-wide actions (text teachers, call everyone, tasks, timetable, approvals) & RBAC', async () => {
    const actionChecks: Array<[string, string]> = [
      ["text Priya ma'am that assembly is at 9am", 'SEND_STAFF_MESSAGE'],
      ['call everyone about school closure tomorrow', 'CALL_PARENTS_BROADCAST'],
      ['send whatsapp to all absent parents', 'SEND_WHATSAPP_BROADCAST'],
      ['assign a reception task to collect TC from Aarav', 'ASSIGN_RECEPTION_TASK'],
      ['assign substitute teacher for class 6A period 3', 'ASSIGN_SUBSTITUTE'],
      ['send fee reminder to defaulters', 'SEND_FEE_REMINDER'],
      ['approve pending leave request for Rahul', 'REVIEW_LEAVE_REQUEST'],
    ];

    for (const [query, expectedActionId] of actionChecks) {
      const { scopedOptions } = await agentSelector.selectScopedOptions(query, opts, 3);
      const actionIds = new Set(scopedOptions.actions.map((a) => a.id));
      expect(actionIds.has(expectedActionId), `Expected ${expectedActionId} for "${query}"`).toBe(true);
    }

    const teacherActions = principalAssistantActionService.listActions('teacher').map((a) => a.id);
    expect(teacherActions).not.toContain('REVIEW_LEAVE_REQUEST');
    const principalActions = principalAssistantActionService.listActions('principal').map((a) => a.id);
    expect(principalActions).toContain('SEND_STAFF_MESSAGE');
    expect(principalActions).toContain('CALL_PARENTS_BROADCAST');
    expect(principalActions).toContain('ASSIGN_RECEPTION_TASK');
  });
});
