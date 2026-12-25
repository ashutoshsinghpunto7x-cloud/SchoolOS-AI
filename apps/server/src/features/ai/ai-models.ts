// ── What each AI model costs, and which one is really used ───────────────────
// Prices: USD per million tokens, Standard tier, from developers.openai.com/api/docs/pricing
// (checked 2026-12-25). `write` is what the GPT-6 family charges for text it stores for reuse.

interface Price { input: number; cached: number; output: number; write?: number }

const PRICES: Record<string, Price> = {
  'gpt-6-luna':   { input: 0.10, cached: 0.01,  output: 0.50, write: 0.125 },
  'gpt-6-sol':    { input: 2.00, cached: 0.20,  output: 10.00, write: 2.50 },
  'gpt-4.1':      { input: 2.00, cached: 0.50,  output: 8.00 },
  'gpt-4.1-mini': { input: 0.40, cached: 0.10,  output: 1.60 },
  'gpt-4o':       { input: 2.50, cached: 1.25,  output: 10.00 },
  'gpt-4o-mini':  { input: 0.15, cached: 0.075, output: 0.60 },
  'gpt-4-turbo':  { input: 10.0, cached: 10.0,  output: 30.00 },
  'text-embedding-3-small': { input: 0.02, cached: 0.02, output: 0 },
};
/** A model nobody priced is counted as an expensive one, so it can never look free. */
const UNKNOWN: Price = { input: 10, cached: 10, output: 30 };

export const WHISPER_USD_PER_MINUTE = 0.006;
/** Reuse of a prompt only starts at this length. */
const CACHE_MIN_TOKENS = 1024;

/** "gpt-4.1-2025-04-14" is priced as "gpt-4.1". */
const baseName = (model: string): string => model.replace(/-\d{4}-\d{2}-\d{2}$/, '');
export const isPriced = (model: string): boolean => baseName(model) in PRICES;

/** Leans high where the bill is not certain, so the daily limit is never kinder than the real cost. */
export function costUsd(model: string, promptTokens: number, completionTokens: number, cachedTokens = 0): number {
  const p = PRICES[baseName(model)] ?? UNKNOWN;
  const cached = Math.min(Math.max(cachedTokens, 0), promptTokens);
  const fresh = promptTokens - cached;
  const freshRate = p.write && promptTokens >= CACHE_MIN_TOKENS ? p.write : p.input;
  return (fresh * freshRate + cached * p.cached + completionTokens * p.output) / 1_000_000;
}

// ── Models OpenAI is switching off ───────────────────────────────────────────
// developers.openai.com/api/docs/deprecations: these stop working on 14 January 2027.
// The day before, every caller moves to the replacement by itself. OpenAI names
// gpt-6-luna for all four; the two larger ones move to gpt-6-sol, their equal in price,
// because marks and question papers were tuned on the larger models.
/** Shown in the Ops Centre. */
export const MODELS_END_ON = '2027-01-14';
const RETIRE_FROM = Date.parse('2027-01-13T00:00:00+05:30');
const SUCCESSOR: Record<string, string> = {
  'gpt-4o-mini': 'gpt-6-luna', 'gpt-4.1-mini': 'gpt-6-luna', 'gpt-4o': 'gpt-6-sol', 'gpt-4.1': 'gpt-6-sol', 'gpt-4-turbo': 'gpt-6-sol',
};
export const successorOf = (model: string): string | undefined => SUCCESSOR[baseName(model)];
export const liveModel = (model: string, now = Date.now()): string => (now >= RETIRE_FROM ? successorOf(model) ?? model : model);

/** GPT-5 and later name the length limit differently and think before answering unless told not to. */
export const isNewFamily = (model: string): boolean => /^(?:gpt-[5-9]|o\d)/.test(model);
