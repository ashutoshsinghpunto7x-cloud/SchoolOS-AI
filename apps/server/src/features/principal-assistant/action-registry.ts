import { z, ZodType } from 'zod';
import { AuthContext } from '../../lib/auth-context';
import { Permission } from '../../lib/permissions';
import { openaiProvider } from '../ai/providers/llm/openai.provider';
import { LLMCompletionOutput } from '../ai/providers/llm/llm-provider.interface';
import { attendanceRepository } from '../attendance/attendance.repository';
import { dateContext, dropUnstatedSection } from './action-params';
import { localActionParams } from './action-local-params';
import { readDecision } from './action-wording';
import { routeLocally } from './nlu/local-router';
import { logger } from '../../lib/logger';

// ── AI Action Engine ──────────────────────────────────────────────────────────
// Sibling registry to intent-router.ts's read-only IntentDefinition. Actions
// differ from intents in three ways: they extract structured params (not just
// classify), they build an editable, non-mutating preview, and mutation only
// happens in a separate execute() step gated on explicit approval. Adding a
// new action means adding a new actions/*.action.ts file and registering it
// below — this file and the routes/controller/service around it never change.

export interface PreviewField {
  key: string;
  label: string;
  value: unknown;
  /** 'choice' is one tap out of `options`. */
  type: 'text' | 'date' | 'time' | 'multiselect' | 'textarea' | 'choice';
  editable: boolean;
  /** Changes by itself while the card is open (how many are reached), so a new value is not a different card. */
  live?: true;
  options?: { value: string; label: string }[];
}

export interface ActionPreview {
  title: string;
  fields: PreviewField[];
  warnings?: string[];
  /** Why this cannot be confirmed as it stands. The button is off, and execute refuses with these words. */
  blocked?: string;
  /** The one record it changes, so a different one can never take its place unseen. */
  target?: string;
  /** Fingerprint of what was shown; sent back with Confirm. */
  stamp?: string;
}

/** What stops the card first, then what is only worth knowing. */
export function cardNotes(problems: (string | undefined | false)[], notes: (string | undefined | false)[] = []): Pick<ActionPreview, 'warnings' | 'blocked'> {
  const stop = problems.filter((p): p is string => !!p);
  const all = [...stop, ...notes.filter((n): n is string => !!n)];
  return { ...(stop.length ? { blocked: stop[0] } : {}), warnings: all.length ? all : undefined };
}

export interface ActionResultSummary {
  summary: string;
  notifiedCount?: number;
}

export interface ActionDefinition<TParams = Record<string, unknown>, TPreviewData = unknown, TResult = unknown> {
  id: string;
  /** Shown to the router LLM verbatim, same convention as IntentDefinition. */
  description: string;
  /** Checked via hasPermission() before both preview and execute. */
  requiredPermission: Permission;
  /** Validates LLM-extracted params AND re-validates possibly-edited params on execute. Every field must have a safe default — see extractActionParams. */
  paramsSchema: ZodType<TParams, z.ZodTypeDef, unknown>;
  /** Plain-English description of the expected JSON fields, fed to the param-extraction prompt. */
  paramsShapeDescription: string;
  /** Read-only: resolves names, checks conflicts, shapes editable preview data. Must never mutate. */
  buildPreview: (ctx: AuthContext, params: TParams) => Promise<TPreviewData>;
  describePreview: (preview: TPreviewData, params: TParams) => ActionPreview;
  /** The only place that mutates — calls the real feature service, never a model directly. */
  execute: (ctx: AuthContext, params: TParams) => Promise<TResult>;
  describeResult: (result: TResult) => ActionResultSummary;
}

export const UNSUPPORTED_ACTION = 'UNSUPPORTED';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyActionDefinition = ActionDefinition<any, any, any>;

export interface ActionClassification {
  actionId: string;
  usage: LLMCompletionOutput;
}

function buildActionRouterSystemPrompt(actions: AnyActionDefinition[]): string {
  const list = actions.map((a) => `- ${a.id}: ${a.description}`).join('\n');
  return `
You are an action-request classifier for a school ERP Principal AI Copilot.
Given the Principal's message, decide whether they are asking to PERFORM one of the following
actions (not just asking a question):

${list}
- ${UNSUPPORTED_ACTION}: the message is not asking to perform any of the actions above.

Respond ONLY with a JSON object of the form {"action": "<ACTION_ID>"}. Do not explain your choice,
do not invent an action id that isn't in the list above.
`.trim();
}

/** Classifies a free-text message against the action registry. Returns UNSUPPORTED_ACTION if none match. */
export async function classifyAction(message: string, actions: AnyActionDefinition[], schoolId: string): Promise<ActionClassification> {
  const none: LLMCompletionOutput = { content: '', model: 'none', promptTokens: 0, completionTokens: 0, totalTokens: 0, durationMs: 0 };
  // The local router first: no tokens, and it still works when the AI service is down.
  const localTop = routeLocally(message, attendanceRepository.todayString()).candidates.find((c) => c.kind === 'action');
  if (localTop && actions.some((a) => a.id === localTop.id)) return { actionId: localTop.id, usage: none };
  if (!openaiProvider.isAvailable()) return { actionId: UNSUPPORTED_ACTION, usage: none };
  let result: LLMCompletionOutput;
  try {
    result = await openaiProvider.complete({
      usage: { schoolId, feature: 'principal_assistant' },
      systemPrompt: buildActionRouterSystemPrompt(actions),
      userPrompt: message,
      temperature: 0,
      maxTokens: 30,
      jsonResponse: true,
    });
  } catch {
    return { actionId: UNSUPPORTED_ACTION, usage: none };
  }

  const validIds = new Set<string>([...actions.map((a) => a.id), UNSUPPORTED_ACTION]);

  let actionId = UNSUPPORTED_ACTION;
  try {
    const parsed = JSON.parse(result.content) as { action?: string };
    if (parsed.action && validIds.has(parsed.action)) {
      actionId = parsed.action;
    }
  } catch {
    // Malformed JSON from the model — fall back to UNSUPPORTED rather than guessing.
  }

  return { actionId, usage: result };
}

function stripNullish(obj: unknown): Record<string, unknown> {
  if (!obj || typeof obj !== 'object') return {};
  return Object.fromEntries(Object.entries(obj as Record<string, unknown>).filter(([, v]) => v !== null && v !== undefined));
}

export interface ParamExtraction<TParams> {
  params: TParams;
  usage: LLMCompletionOutput;
}

/**
 * Extracts structured params for one action from free text. The model is told to
 * use null for anything the message doesn't clearly state — those fields are
 * stripped before validation so paramsSchema's own defaults fill them in,
 * rather than the model inventing a date/time/name that was never said.
 */
export async function extractActionParams<TParams>(
  message: string,
  action: ActionDefinition<TParams, unknown, unknown>,
  schoolId: string,
): Promise<ParamExtraction<TParams>> {
  const systemPrompt = `
You extract structured parameters for the "${action.id}" action from a school Principal's
natural-language request.

${dateContext(attendanceRepository.todayString())} Resolve relative dates ("tomorrow", "next Monday",
etc.) against these dates, never against your training data.

${action.paramsShapeDescription}

Respond ONLY with a JSON object containing exactly those fields. Use null for any field the
message does not clearly specify or imply — never invent a date, time, or name the Principal
did not state.
`.trim();

  const today = attendanceRepository.todayString();
  const local = localActionParams(message, action.paramsSchema, today);
  const none: LLMCompletionOutput = { content: '', model: 'none', promptTokens: 0, completionTokens: 0, totalTokens: 0, durationMs: 0 };
  if (!openaiProvider.isAvailable()) return { params: local, usage: none };

  let result: LLMCompletionOutput;
  try {
    result = await openaiProvider.complete({
      usage: { schoolId, feature: 'principal_assistant' },
      systemPrompt,
      userPrompt: message,
      temperature: 0,
      maxTokens: 400,
      jsonResponse: true,
    });
  } catch (err) {
    // No key, a bad key or an outage must not break the action: the preview is editable.
    logger.warn('[PrincipalAssistant] Param extraction fell back to local reading', { action: action.id, err: (err as Error).message });
    return { params: local, usage: none };
  }

  let raw: unknown = {};
  try {
    raw = JSON.parse(result.content);
  } catch {
    raw = {};
  }

  const cleaned = stripNullish(raw);
  dropUnstatedSection(cleaned, message);
  // A refusal read by code always wins: the model must never turn "don't approve" into an approval.
  if ('decision' in cleaned && readDecision(message) === 'reject') cleaned.decision = 'reject';
  const parsed = action.paramsSchema.safeParse({ ...(local as Record<string, unknown>), ...cleaned });
  // Every action's paramsSchema must supply a default for every field, so this
  // fallback always succeeds even when extraction returns nothing usable.
  const params = parsed.success ? parsed.data : local;

  return { params, usage: result };
}
