// Zero-token routing report: how many messages the local (Tier 0) router answers
// on its own, how many of those it gets right, and whether the right answer is in
// the shortlist it hands to Tier 1 when it is unsure. No model, no database.
// Run: npx tsx src/features/principal-assistant/eval/local-eval.ts [--verbose]
import { CORPUS } from './routing-corpus';
import { EXTRA_QUERIES } from './routing-corpus-extra';
import { HOLDOUT } from './routing-corpus-holdout';
import { routeLocally } from '../nlu/local-router';

type Case = [string, string, string[]];
const TODAY = '2026-12-23';

export interface EvalStats { total: number; decided: number; correct: number; wrong: string[]; undecided: string[]; inShortlist: number }

export function evaluate(cases: Case[]): EvalStats {
  const st: EvalStats = { total: 0, decided: 0, correct: 0, wrong: [], undecided: [], inShortlist: 0 };
  for (const [msg, kind, ids] of cases) {
    st.total++;
    const r = routeLocally(msg, TODAY);
    const ok = (k: string, id: string | null) => k === kind && (kind === 'unsupported' || ids.includes(id ?? ''));
    if (r.decision) {
      st.decided++;
      if (ok(r.decision.kind, r.decision.id)) st.correct++;
      else st.wrong.push(`${msg}\n      want ${kind}:${ids.join('|') || '-'}  got ${r.decision.kind}:${r.decision.id ?? '-'}`);
    } else {
      if (r.candidates.some((c) => ok(c.kind, c.id))) st.inShortlist++;
      st.undecided.push(`${msg}  [want ${kind}:${ids.join('|')}]  top: ${r.candidates.slice(0, 3).map((c) => `${c.id}(${c.score})`).join(', ') || 'none'}`);
    }
  }
  return st;
}

function report(name: string, st: EvalStats, verbose: boolean) {
  const pct = (a: number, b: number) => `${b ? Math.round((100 * a) / b) : 0}%`;
  console.log(`\n${name}: ${st.total} messages`);
  console.log(`  answered with zero tokens: ${st.decided} (${pct(st.decided, st.total)})  correct ${st.correct}  wrong ${st.wrong.length} (${pct(st.wrong.length, st.decided)} of answered)`);
  console.log(`  sent to Tier 1: ${st.undecided.length}  — right answer in its shortlist: ${st.inShortlist}/${st.undecided.length}`);
  if (verbose) {
    st.wrong.forEach((w) => console.log(`  WRONG ${w}`));
    st.undecided.forEach((u) => console.log(`  TIER1 ${u}`));
  }
}

if (require.main === module) {
  const verbose = process.argv.includes('--verbose');
  report('routing-corpus', evaluate(CORPUS as Case[]), verbose);
  report('stress-extra', evaluate(EXTRA_QUERIES as Case[]), verbose);
  report('holdout (written after the build)', evaluate(HOLDOUT as Case[]), verbose);
}
