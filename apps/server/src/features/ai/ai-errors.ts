import { AppError } from '../../middlewares/errorHandler';

/** The school has used what it may spend on the assistant today. */
export class AiLimitError extends Error {
  constructor() { super('Assistant daily limit reached'); this.name = 'AiLimitError'; }
}
/** One question tried to use far more than any question should. */
export class AiQuestionCapError extends Error {
  constructor() { super('Assistant question cost cap reached'); this.name = 'AiQuestionCapError'; }
}
/** The OpenAI account cannot pay, or its key has reached the spend limit set on it. The reason goes to the
 *  log and the Ops Centre; the message is what a school may read, because some screens show it as it is. */
export class AiCreditsError extends AppError {
  constructor() { super("This can't be done just now. Please try again later.", 503, 'AI_UNAVAILABLE'); this.name = 'AiCreditsError'; }
}

type ApiError = { status?: number; code?: string | null; type?: string | null; message?: string; param?: string | null };

export type AiFailure = 'no_credits' | 'bad_key' | 'busy' | 'timeout' | 'model_gone' | 'bad_request' | 'other';
export function failureKind(err: unknown): AiFailure {
  if (err instanceof AiCreditsError) return 'no_credits';
  const e = (err ?? {}) as ApiError;
  const text = `${e.code ?? ''} ${e.type ?? ''} ${e.message ?? ''}`;
  // Seen for real on 2026-12-25: a key at its own limit says code "api_key_spend_limit_exceeded", type "insufficient_quota".
  if (/insufficient_quota|spend_limit|billing_hard_limit|no credits|exceeded your current quota/i.test(text)) return 'no_credits';
  if (e.status === 401 || e.status === 403) return 'bad_key';
  if (e.status === 429) return 'busy';
  if (/model_not_found|has been (?:deprecated|shut ?down)|does not exist/i.test(text)) return 'model_gone';
  if (/timed? ?out|abort/i.test(text)) return 'timeout';
  if (e.status === 400) return 'bad_request';
  return 'other';
}

/** What the school reads when its assistant limit for the day is used up. */
export const limitReply = (lang: 'en' | 'hi'): string => (lang === 'hi'
  ? 'आज के लिए आपके स्कूल की असिस्टेंट लिमिट पूरी हो गई है। यह कल फिर से शुरू हो जाएगी। बाकी सब कुछ पहले की तरह काम कर रहा है।'
  : 'Your school has used its assistant limit for today. It starts again tomorrow. Everything else keeps working as usual.');
