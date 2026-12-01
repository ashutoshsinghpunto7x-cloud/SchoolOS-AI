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
});
