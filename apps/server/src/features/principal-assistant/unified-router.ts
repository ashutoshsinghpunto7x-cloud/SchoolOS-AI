import { openaiProvider } from '../ai/providers/llm/openai.provider';
import { LLMCompletionOutput } from '../ai/providers/llm/llm-provider.interface';
import { agentSelector } from './agents/agent-selector';
import type { AgentMatch } from './agents/agent.types';
import { routeLocally, LocalRoute } from './nlu/local-router';
import { attendanceRepository } from '../attendance/attendance.repository';

// ── Tier 1: one small routing call ────────────────────────────────────────────
// Reached only when the zero-token local router (nlu/local-router.ts) is unsure.
// The model sees the local router's shortlist — usually 2-6 options with one-line
// descriptions — instead of every screen, action and data question (~5,300 tokens
// before). The same call also reads any person's name, so the data fetchers do not
// pay for a second extraction call. No embedding call is made.

export type RouteKind = 'navigate' | 'action' | 'intent' | 'unsupported';

export interface RouteDecision {
  kind: RouteKind;
  id: string | null;
}

interface Option {
  id: string;
  description: string;
}

export interface RouteOptions {
  /** Who the routing call is counted under (Ops Centre → AI Usage). */
  schoolId?: string;
  navigation: Option[];
  actions: Option[];
  intents: Option[];
}

export interface RoutingResult {
  decision: RouteDecision;
  usage: LLMCompletionOutput;
  selectedAgents?: AgentMatch[];
  /** Names the model read from the message (English letters), if any. */
  names?: { studentName: string | null; teacherName: string | null };
  /** How many options the model was shown — logged so prompt size stays visible. */
  optionCount?: number;
}

const MAX_OPTIONS = 12;

/** First clause of a description, at most ~90 characters: enough to tell options apart. */
export function shortDescription(d: string): string {
  const first = d.split(/\s+—\s+|\.\s|\s\(|;\s/)[0].trim();
  return first.length > 90 ? `${first.slice(0, 87)}…` : first;
}

type Tagged = Option & { kind: Exclude<RouteKind, 'unsupported'> };

async function buildShortlist(message: string, opts: RouteOptions, local: LocalRoute, contextHint?: string): Promise<{ list: Tagged[]; agents?: AgentMatch[] }> {
  const all: Tagged[] = [
    ...opts.navigation.map((o) => ({ ...o, kind: 'navigate' as const })),
    ...opts.actions.map((o) => ({ ...o, kind: 'action' as const })),
    ...opts.intents.map((o) => ({ ...o, kind: 'intent' as const })),
  ];
  const byId = new Map(all.map((o) => [o.id, o]));
  const picked = new Map<string, Tagged>();
  for (const c of local.candidates) {
    const o = byId.get(c.id);
    if (o) picked.set(o.id, o);
  }

  let agents: AgentMatch[] | undefined;
  if (picked.size < 3) {
    // Top up from the two best-matching areas (lexical only — no embedding call).
    const { scopedOptions, selectedAgents } = await agentSelector.selectScopedOptions(message, opts, 2, contextHint, true);
    agents = selectedAgents;
    const scopedIntents = scopedOptions.intents.length < opts.intents.length ? scopedOptions.intents : [];
    const scopedNav = scopedOptions.navigation.length < opts.navigation.length ? scopedOptions.navigation : [];
    for (const o of [...scopedIntents, ...scopedNav]) {
      if (picked.size >= MAX_OPTIONS) break;
      const t = byId.get(o.id);
      if (t) picked.set(t.id, t);
    }
  }
  // A command must always be able to reach its action: when it looks like one and no action is listed, list them all.
  const looksLikeCommand = ['SEND', 'REMIND', 'APPROVE', 'REJECT', 'MARK', 'ASSIGN', 'CREATE', 'CANCEL', 'EDIT', 'CALL', 'WHATSAPP', 'TASK']
    .some((k) => local.concepts.has(k as never));
  if (looksLikeCommand && ![...picked.values()].some((o) => o.kind === 'action')) {
    for (const o of all.filter((x) => x.kind === 'action')) picked.set(o.id, o);
  }
  // Nothing to go on. With not one school word recognised (gibberish, a stray
  // key, small talk the canned replies missed) no option can fit, and the full
  // list costs ~2,400 tokens to learn that: answer "none" without a call.
  // Otherwise every option, with one-line descriptions.
  if (!picked.size && local.concepts.size === 0) return { list: [], agents };
  if (!picked.size) for (const o of all) picked.set(o.id, o);
  return { list: [...picked.values()], agents };
}

const KIND_LABEL: Record<Tagged['kind'], string> = { navigate: 'screen', action: 'do', intent: 'answer' };

function buildPrompt(list: Tagged[]): string {
  return [
    "Route a school Principal's message to ONE option. It may be English, Hindi or Hinglish, typed or spoken, with spelling mistakes; judge the meaning.",
    '"screen" opens a page, "do" changes data (it is previewed before anything happens), "answer" looks up live numbers.',
    'Reply "none" for greetings, general knowledge, or anything no option covers — never for a request an option fits.',
    'If a person is named, also give the name in English letters without titles; a name with sir/madam/ji is a teacher.',
    'Options:',
    ...list.map((o) => `${o.id} [${KIND_LABEL[o.kind]}]: ${shortDescription(o.description)}`),
    'JSON only: {"id":"<option id or none>","student":null,"teacher":null}',
  ].join('\n');
}

export async function routeMessage(
  message: string,
  opts: RouteOptions,
  contextHint?: string,
  local?: LocalRoute,
): Promise<RoutingResult> {
  const localRoute = local ?? routeLocally(message, attendanceRepository.todayString());
  const { list, agents } = await buildShortlist(message, opts, localRoute, contextHint);
  if (!list.length) {
    return {
      decision: { kind: 'unsupported', id: null }, selectedAgents: agents, optionCount: 0,
      usage: { content: '', model: 'none', promptTokens: 0, completionTokens: 0, totalTokens: 0, durationMs: 0 },
    };
  }

  const result = await openaiProvider.complete({
    usage: { schoolId: opts.schoolId, feature: 'principal_assistant' },
    systemPrompt: buildPrompt(list),
    userPrompt: contextHint ? `Earlier context: ${contextHint}\nMessage: ${message}` : message,
    temperature: 0,
    maxTokens: 40,
    jsonResponse: true,
  });

  const byId = new Map(list.map((o) => [o.id, o]));
  let decision: RouteDecision = { kind: 'unsupported', id: null };
  let names: RoutingResult['names'];
  try {
    const parsed = JSON.parse(result.content) as { id?: string | null; kind?: string; student?: string | null; teacher?: string | null };
    const hit = parsed.id ? byId.get(parsed.id) : undefined;
    // The id decides the kind: ids are unique across screens, actions and answers.
    if (hit) decision = { kind: hit.kind, id: hit.id };
    const clean = (v: unknown) => (typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'null' ? v.trim() : null);
    names = { studentName: clean(parsed.student), teacherName: clean(parsed.teacher) };
  } catch {
    // Malformed JSON — treat as unsupported rather than guessing.
  }

  return { decision, usage: result, selectedAgents: agents, names, optionCount: list.length };
}
