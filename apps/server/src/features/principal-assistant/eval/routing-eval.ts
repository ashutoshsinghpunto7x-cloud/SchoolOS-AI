import 'dotenv/config';
import { routeMessage } from '../unified-router';
import { NAVIGATION_TARGETS } from '../navigation.targets';
import { attendanceIntents } from '../principal-assistant.intents';
import { feeIntents } from '../fees.intents';
import { admissionsIntents } from '../admissions.intents';
import { peopleIntents } from '../people.intents';
import { isIntentAllowed } from '../intent-access';
import { principalAssistantActionService } from '../principal-assistant.action.service';
import { CORPUS } from './routing-corpus';

// Read-only: only calls the routing LLM. Touches no database and executes no action.
async function main() {
  const all = [...attendanceIntents, ...feeIntents, ...admissionsIntents, ...peopleIntents];
  const opts = {
    navigation: NAVIGATION_TARGETS.map((t) => ({ id: t.id, description: `${t.label} — ${t.description}` })),
    actions: principalAssistantActionService.listActions(),
    intents: all.filter((i) => isIntentAllowed(i.id, 'principal')).map((i) => ({ id: i.id, description: i.description })),
  };
  const only = process.argv[2];
  const cases = CORPUS.filter(([m]) => !only || m.includes(only));
  const fails: string[] = [];
  let pass = 0;
  for (let i = 0; i < cases.length; i += 8) {
    await Promise.all(cases.slice(i, i + 8).map(async ([msg, kind, ids]) => {
      let got = 'ERROR';
      try {
        const r = (await routeMessage(msg, opts)).decision;
        got = `${r.kind}:${r.id ?? '-'}`;
        const ok = r.kind === kind && (kind === 'unsupported' || ids.includes(r.id ?? ''));
        if (ok) { pass++; return; }
      } catch (e) { got = `ERROR ${(e as Error).message}`; }
      fails.push(`${msg}\n     want ${kind}:${ids.join('|') || '-'}  got ${got}`);
    }));
  }
  console.log(`\nPASS ${pass}/${cases.length}\n`);
  fails.forEach((f) => console.log('FAIL ' + f));
  process.exit(0);
}
main();
