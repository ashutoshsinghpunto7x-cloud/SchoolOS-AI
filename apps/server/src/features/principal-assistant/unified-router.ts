import { openaiProvider } from '../ai/providers/llm/openai.provider';
import { LLMCompletionOutput } from '../ai/providers/llm/llm-provider.interface';
import { agentSelector } from './agents/agent-selector';
import type { AgentMatch } from './agents/agent.types';

// ── Single-call message router ────────────────────────────────────────────────
// Previously every chat message cost up to three sequential OpenAI calls
// (action classifier → intent classifier → formatter). This collapses the first
// two into ONE call that chooses between: open a screen, perform an action
// (with preview/approve), answer a data question, or "unsupported". It also
// understands Hindi / Hinglish, which is what voice input produces.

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
  navigation: Option[];
  actions: Option[];
  intents: Option[];
}

function list(options: Option[]): string {
  return options.map((o) => `- ${o.id}: ${o.description}`).join('\n');
}

function buildPrompt(opts: RouteOptions): string {
  return `
You route messages for the AI Copilot of a school ERP, used by the school Principal. The message may
be typed or spoken, in English, Hindi, or Hinglish (Hindi written in English letters). Choose exactly
ONE route:

1. "navigate" — the Principal wants to OPEN / GO TO / SHOW a screen. Use for "open attendance",
   "take me to leave requests", "fees page dikhao", "show timetable". Also use it when they ask about
   something that has a matching screen but no data answer below (e.g. "show pending test approvals").
${list(opts.navigation)}

2. "action" — the Principal wants the assistant to DO something (create/change data):
${list(opts.actions)}

3. "intent" — the Principal asks a QUESTION that can be answered with live numbers:
${list(opts.intents)}

4. "unsupported" — greetings, chit-chat, or anything not covered above.

Respond ONLY with JSON: {"kind": "navigate" | "action" | "intent" | "unsupported", "id": "<ID from the lists above, or null>"}.
Never invent an id. If a question asks for a number (how many, kitne, total) prefer "intent" over "navigate".

HOW TO READ THE MESSAGE — the Principal is not technical and may be speaking into a microphone:
- Expect spelling mistakes, missing spaces, wrong or phonetic spellings ("attendence", "fess", "techer", "absnt", "kitne bache aaye"),
  speech-to-text errors, half sentences, and mixed English/Hindi. Judge the MEANING, never the exact words.
- Hindi in English letters (Hinglish) is normal. Common words: bachche/bache/baccho/students = students; kaksha/class = class;
  shikshak/teacher/sir/madam/guruji = teacher; upasthiti/hazri/attendance = attendance; shulk/fees/fess = fees; baaki/pending/bakaya = pending/outstanding;
  chhutti/chutti/avkash = leave or holiday; aaj = today; kal = tomorrow (or yesterday — use the verb tense); parso = day after tomorrow;
  is hafte = this week; is mahine = this month; kitne/kitni/kul = how many/how much/total; batao/dikhao/bolo = tell/show;
  bhejo/bhej do/karo/kar do/laga do/rakho = do it; kholo/khol do = open.
- A message that mentions a teacher/staff NAME and wants something DONE (message, mark, approve, assign) is an "action".
  A message that only wants information is an "intent". A request to open/see a page is "navigate".
- If the topic clearly matches one of the options above, choose the closest option even when the wording is rough or incomplete.
  Choose "unsupported" ONLY for greetings, thanks, general knowledge, or topics that nothing above covers.
- Opening a page about the Principal's OWN account (e.g. "mera password badalna hai") is "navigate". Never route a destructive or
  bulk request that is not in the lists (delete records, wipe data, fail everyone, change SOMEONE ELSE's password) — that is "unsupported".
`.trim();
}

export interface RoutingResult {
  decision: RouteDecision;
  usage: LLMCompletionOutput;
  selectedAgents?: AgentMatch[];
}

export async function routeMessage(
  message: string,
  opts: RouteOptions,
  contextHint?: string,
): Promise<RoutingResult> {
  const { scopedOptions, selectedAgents } = await agentSelector.selectScopedOptions(
    message,
    opts,
    3,
    contextHint,
  );

  const userPrompt = contextHint
    ? `Active context: ${contextHint}\nUser message: ${message}`
    : message;

  const result = await openaiProvider.complete({
    systemPrompt: buildPrompt(scopedOptions),
    userPrompt,
    temperature: 0,
    maxTokens: 50,
    jsonResponse: true,
  });

  const valid: Record<Exclude<RouteKind, 'unsupported'>, Set<string>> = {
    navigate: new Set(scopedOptions.navigation.map((o) => o.id)),
    action: new Set(scopedOptions.actions.map((o) => o.id)),
    intent: new Set(scopedOptions.intents.map((o) => o.id)),
  };

  let decision: RouteDecision = { kind: 'unsupported', id: null };
  try {
    const parsed = JSON.parse(result.content) as { kind?: string; id?: string | null };
    const kind = parsed.kind as RouteKind | undefined;
    if (kind && kind !== 'unsupported' && kind in valid && parsed.id && valid[kind].has(parsed.id)) {
      decision = { kind, id: parsed.id };
    } else if (kind !== 'unsupported' && parsed.id) {
      // The model often names a real id but labels it with the wrong kind
      // (e.g. "navigate" + a data intent). Ids are unique across all lists, so
      // trust the id and take the kind from where it actually lives.
      const real = (Object.keys(valid) as (keyof typeof valid)[]).find((k) => valid[k].has(parsed.id as string));
      if (real) decision = { kind: real, id: parsed.id };
    }
  } catch {
    // Malformed JSON — treat as unsupported rather than guessing.
  }

  return { decision, usage: result, selectedAgents };
}
