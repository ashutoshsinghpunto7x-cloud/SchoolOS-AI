import type { BrainTurn } from './brain.memory';
import { TOPICS } from './brain.routing';

// ── Simple or hard? ──────────────────────────────────────────────────────────
// The hard model costs several times the simple one. These rules come from asking both
// the same questions on 2026-12-24: the simple one was right about one person, one
// count, one list, one class or two months side by side, and wrong or silent on what is
// listed here. Whatever slips through is caught afterwards: brain.service checks the
// simple model's answer and asks the hard one when it does not hold up.

export type Tier = 'simple' | 'hard';

const HARD: [string, RegExp][] = [
  ['doubt', /\b(?:are\s+(?:you|u)\s+sure|(?:that'?s|this\s+is|its|it'?s|you'?re)\s+(?:wrong|incorrect|not\s+right)|check\s+again|re-?check|galat|pakka)\b|गलत|ग़लत|पक्का/i],
  ['reasoning', /\b(?:why|kyon|kyun|kyu|reasons?|explain|analy[sz]e|analysis|insights?|suggest\w*|recommend\w*|advi[sc]e|should|worr(?:y|ied|ying)|focus\s+on|improv\w*|summar(?:y|ise|ize)\s+(?:of\s+)?(?:the\s+)?(?:school|day|week|month)|priorit\w*|attention)\b|क्यों|सुझाव|समझाओ/i],
  ['trend', /\b(?:trend|month\s*(?:wise|by\s+month)|week\s*(?:wise|by\s+week)|better\s+or\s+worse|getting\s+(?:better|worse)|over\s+time|each\s+month|average|median|ratio)\b/i],
  ['comparison', /\b(?:compare\w*|comparison|versus|vs\.?|difference\s+between|tulna|farak)\b|तुलना/i],
  ['who has not', /\b(?:not|never|without|except|excluding|haven'?t|hasn'?t|didn'?t|no\s+one|nahi+n?|bina)\b|नहीं|बिना/i],
  ['free teachers', /\bfree\b.*\b(?:period|teacher|slot|now|abhi)|\b(?:period|teacher)s?\b.*\b(?:free|khali)\b|खाली|फ्री|\b(?:who|someone|kaun)\b.*\b(?:cover|substitut\w*)\b/i],
  ['pass or fail', /\b(?:fail(?:ed|ing|s)?|pass(?:ed|ing)?)\b|फेल/i],
  ['both conditions', /\b(?:both|as\s+well\s+as|along\s+with|who\s+also|but\s+(?:not|have|has|with|still))\b/i],
];
/** Comparing two months of one figure is one the simple model got right every time. */
const TWO_PERIODS = /\bcompared?\s+(?:to|with)\s+(?:last|previous|the\s+last)\s+(?:month|week|year)\b|\b(?:last|this|previous|january|february|march|april|may|june|july|august|september|october|november|december)\b.*\b(?:vs\.?|versus|compared?\s+(?:to|with))\b.*\b(?:last|this|previous|month|week|january|february|march|april|may|june|july|august|september|october|november|december)\b/i;
/** Points at a group from the last answer ("their parents", "the students there", "inke"). One person ("his number") is simple. */
const POINTS_AT_GROUP = /\b(?:them|their|they|those|these|(?<!\b(?:is|are|was|were|will|be)\s)there|inke|inki|inka|unke|unki|unka|inhe|unhe|inme[in]*|unme[in]*|wahan)\b|उनके|उनकी|इनके|इनकी|उनमें|इनमें/i;
const THRESHOLD = /\b(?:more|less|greater|fewer|higher|lower|zyada|jyada|kam)\s+(?:than|se)\b|\b(?:above|over|under|below|at\s+least|at\s+most|exceed\w*)\s+(?:rs\.?|₹)?\s*\d/gi;

export function pickTier(message: string, turns: BrainTurn[] = []): { tier: Tier; why: string } {
  for (const [why, re] of HARD) {
    if (re.test(message) && !(why === 'comparison' && TWO_PERIODS.test(message) && !/\bclass(?:es)?\b.*\bclass/i.test(message))) return { tier: 'hard', why };
  }
  if (TOPICS.filter((re) => re.test(message)).length > 1) return { tier: 'hard', why: 'two subjects' };
  if ((message.match(THRESHOLD) ?? []).length > 1) return { tier: 'hard', why: 'two limits' };
  if (turns.length && POINTS_AT_GROUP.test(message)) return { tier: 'hard', why: 'follow-up on a group' };
  if (message.trim().split(/\s+/).length > 30) return { tier: 'hard', why: 'long question' };
  return { tier: 'simple', why: 'one direct question' };
}
