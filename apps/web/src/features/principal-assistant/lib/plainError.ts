import { AxiosError } from 'axios';
import { ApiError, extractErrorMessage } from '@/services/api';

/** Why a request never got a proper answer. Null means the server answered, in words meant for people. */
export type Fault = 'offline' | 'slow' | 'server' | null;

export function faultOf(err: unknown): Fault {
  if (!(err instanceof AxiosError)) return null;
  if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') return 'slow';
  if (!err.response) return 'offline';
  return err.response.status >= 500 ? 'server' : null;
}

export class AssistantError extends ApiError {
  readonly fault: Fault;
  constructor(err: unknown) {
    super(err);
    this.name = 'AssistantError';
    this.fault = faultOf(err);
  }
}

const ASKING: Record<'en' | 'hi', Record<NonNullable<Fault>, string>> = {
  en: {
    offline: "I couldn't reach the school's server. Please check the internet connection and try again.",
    slow: 'That took too long to answer. Please try again.',
    server: "I couldn't get that just now. Please try again in a moment.",
  },
  hi: {
    offline: 'स्कूल के सर्वर से संपर्क नहीं हो पाया। इंटरनेट जाँचकर फिर कोशिश करें।',
    slow: 'जवाब आने में बहुत समय लग गया। कृपया फिर कोशिश करें।',
    server: 'अभी यह जानकारी नहीं मिल पाई। थोड़ी देर में फिर कोशिश करें।',
  },
};

const faultIn = (err: unknown): Fault => (err as { fault?: Fault } | null)?.fault ?? null;

/** What to show when a question got no answer. */
export function plainQuestionError(err: unknown, hindi: boolean): string {
  const fault = faultIn(err);
  return fault ? ASKING[hindi ? 'hi' : 'en'][fault] : extractErrorMessage(err);
}

/** After a Confirm: the message may already have gone out, so "try again" would be the wrong advice. */
export function plainApproveError(err: unknown, hindi = false): string {
  if (!faultIn(err)) return extractErrorMessage(err);
  return hindi
    ? 'यह पूरा हुआ या नहीं, इसकी पुष्टि नहीं हो पाई। दोबारा मंज़ूरी देने से पहले उसकी स्क्रीन पर देख लें।'
    : "I couldn't confirm whether this went through. Please check its screen before you confirm it again.";
}

/** After Confirm on a card. The server does each card once, so pressing it again is safe and tells what happened. */
export function plainConfirmError(err: unknown): string {
  return faultIn(err)
    ? "I couldn't confirm whether this was saved. Press Confirm again to check. It will never be done twice."
    : extractErrorMessage(err);
}
