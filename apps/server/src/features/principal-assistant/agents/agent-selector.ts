import { openaiProvider } from '../../ai/providers/llm/openai.provider';
import { logger } from '../../../lib/logger';
import { MICRO_AGENTS, resolveOptionOwner } from './agent-registry';
import { AgentCapabilityDoc, AgentMatch, MicroAgentId } from './agent.types';
import type { RouteOptions } from '../unified-router';

// Hinglish & Hindi -> canonical English concept expansion for fast zero-latency lexical matching
const MULTILINGUAL_SYNONYMS: Record<string, string[]> = {
  hazri: ['attendance', 'present'],
  upasthiti: ['attendance', 'present'],
  bache: ['students'],
  bachche: ['students'],
  baccho: ['students'],
  kaksha: ['class'],
  shikshak: ['teacher'],
  shulk: ['fees'],
  fess: ['fees'],
  bakaya: ['pending', 'outstanding', 'fees'],
  baaki: ['pending', 'outstanding'],
  chhutti: ['leave', 'holiday'],
  chutti: ['leave', 'holiday'],
  avkash: ['leave', 'holiday'],
  bhejo: ['send', 'message', 'whatsapp'],
  bhej: ['send', 'message', 'whatsapp'],
  kholo: ['open', 'navigate'],
  dikhao: ['show', 'open', 'navigate'],
  dekhna: ['show', 'open', 'navigate'],
  dekhni: ['show', 'open', 'navigate'],
  attendence: ['attendance'],
  techer: ['teacher'],
  absnt: ['absent'],
  proxy: ['substitute'],
  sir: ['teacher', 'staff', 'profile'],
  madam: ['teacher', 'staff', 'profile'],
  bolo: ['message', 'send', 'staff'],
  bata: ['message', 'notify', 'notice'],
  rakho: ['schedule', 'create', 'event', 'meeting'],
  fail: ['failed', 'results'],
  dhyan: ['attention', 'alerts', 'briefing'],
  zaroori: ['attention', 'alerts', 'briefing'],
  hafta: ['week', 'event', 'upcoming'],
  hafte: ['week', 'event', 'upcoming'],
};

const NAVIGATION_HINT_RE = /\b(open|kholo|dikhao|dekhna|dekhni|go to|take me|show page|screen|settings|password)\b/i;
const PROPER_NAME_HINT_RE = /\b[A-Z][a-z]{2,}\b/;

function tokenizeAndExpand(text: string): string[] {
  const rawTokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const expanded: string[] = [];
  for (const tok of rawTokens) {
    expanded.push(tok);
    const syns = MULTILINGUAL_SYNONYMS[tok];
    if (syns) expanded.push(...syns);
  }
  return expanded;
}

function lexicalScoreAgent(tokens: string[], agent: AgentCapabilityDoc): number {
  if (!tokens.length) return 0;
  const kwSet = new Set(agent.keywords);
  const exampleText = `${agent.description} ${agent.examples.join(' ')}`.toLowerCase();

  let score = 0;
  const seen = new Set<string>();
  for (const tok of tokens) {
    if (seen.has(tok)) continue;
    seen.add(tok);
    if (kwSet.has(tok)) {
      score += 2.0;
    } else if (exampleText.includes(tok)) {
      score += 0.8;
    }
  }
  // Normalize roughly into [0, 1]
  return Math.min(1, score / 6);
}

function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i++) dot += a[i] * b[i];
  return dot;
}

function toNormalizedFloat32(vec: number[]): Float32Array {
  const arr = new Float32Array(vec.length);
  let norm = 0;
  for (let i = 0; i < vec.length; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < vec.length; i++) arr[i] = vec[i] / norm;
  return arr;
}

// ── Vector Index Cache ────────────────────────────────────────────────────────

let _agentVectors: Map<MicroAgentId, Float32Array> | null = null;
let _indexPromise: Promise<Map<MicroAgentId, Float32Array> | null> | null = null;

async function ensureVectorIndex(): Promise<Map<MicroAgentId, Float32Array> | null> {
  if (_agentVectors) return _agentVectors;
  if (process.env.NODE_ENV === 'test' || !openaiProvider.isAvailable() || !openaiProvider.embed) return null;
  if (_indexPromise) return _indexPromise;

  _indexPromise = (async () => {
    try {
      const docs = MICRO_AGENTS.map(
        (a) => `${a.name}: ${a.description} Examples: ${a.examples.join(' | ')}`,
      );
      const embeddings = await openaiProvider.embed!(docs);
      if (embeddings.length !== MICRO_AGENTS.length) return null;

      const map = new Map<MicroAgentId, Float32Array>();
      MICRO_AGENTS.forEach((a, idx) => {
        map.set(a.agentId, toNormalizedFloat32(embeddings[idx]));
      });
      _agentVectors = map;
      logger.info('[AgentSelector] Built semantic vector capability index', {
        agents: map.size,
      });
      return map;
    } catch (err) {
      logger.warn('[AgentSelector] Vector index build failed; using lexical fallback', {
        err: (err as Error).message,
      });
      return null;
    } finally {
      _indexPromise = null;
    }
  })();

  return _indexPromise;
}

export const agentSelector = {
  /**
   * Ranks micro-agents using hybrid vector cosine similarity + multilingual lexical matching.
   * Automatically falls back to <1ms lexical scoring if embeddings are unavailable.
   */
  async selectAgents(
    query: string,
    topK = 3,
    contextHint?: string,
    allowedAgents?: Set<MicroAgentId>,
    lexicalOnly = false,
  ): Promise<AgentMatch[]> {
    const combinedQuery = contextHint ? `${query} (${contextHint})` : query;
    const tokens = tokenizeAndExpand(combinedQuery);

    const candidates = allowedAgents
      ? MICRO_AGENTS.filter((a) => allowedAgents.has(a.agentId))
      : MICRO_AGENTS;

    // Lexical-only skips the embedding call entirely (Tier 1 routing never needs it).
    const vectors = lexicalOnly ? null : await ensureVectorIndex();
    let queryVec: Float32Array | null = null;
    if (vectors && openaiProvider.embed) {
      try {
        const [embedded] = await openaiProvider.embed([combinedQuery]);
        if (embedded) queryVec = toNormalizedFloat32(embedded);
      } catch {
        queryVec = null;
      }
    }

    const scored: AgentMatch[] = candidates.map((agent) => {
      const lex = lexicalScoreAgent(tokens, agent);
      const agentVec = vectors?.get(agent.agentId);
      if (queryVec && agentVec) {
        const sim = Math.max(0, cosineSimilarity(queryVec, agentVec));
        return {
          agentId: agent.agentId,
          score: Number((0.72 * sim + 0.28 * lex).toFixed(4)),
          matchedVia: 'hybrid',
        };
      }
      return {
        agentId: agent.agentId,
        score: Number(lex.toFixed(4)),
        matchedVia: 'lexical',
      };
    });

    scored.sort((a, b) => b.score - a.score);
    const picked = scored.slice(0, topK);

    // Ensure NavigationAgent is included if the user explicitly asks to open/show a screen
    if (
      NAVIGATION_HINT_RE.test(query) &&
      (!allowedAgents || allowedAgents.has('navigation')) &&
      !picked.some((m) => m.agentId === 'navigation')
    ) {
      const navMatch = scored.find((m) => m.agentId === 'navigation');
      if (navMatch) picked[picked.length - 1] = navMatch;
    }

    // Ensure PeopleApprovalsAgent is included whenever a person's name or roll/id appears
    if (
      (PROPER_NAME_HINT_RE.test(query) || /\b(roll|admission|sir|madam)\b/i.test(query)) &&
      (!allowedAgents || allowedAgents.has('people')) &&
      !picked.some((m) => m.agentId === 'people')
    ) {
      const peopleMatch = scored.find((m) => m.agentId === 'people');
      if (peopleMatch) picked[picked.length - 1] = peopleMatch;
    }

    return picked;
  },

  /**
   * Scopes RouteOptions down to only the tools/intents/screens owned by the Top-K
   * selected micro-agents, reducing prompt size by ~65-80% and improving precision.
   */
  async selectScopedOptions(
    query: string,
    opts: RouteOptions,
    topK = 3,
    contextHint?: string,
    lexicalOnly = false,
  ): Promise<{ scopedOptions: RouteOptions; selectedAgents: AgentMatch[] }> {
    const totalOptions = opts.navigation.length + opts.actions.length + opts.intents.length;
    if (totalOptions <= 18) {
      const selectedAgents = await this.selectAgents(query, topK, contextHint, undefined, lexicalOnly);
      return { scopedOptions: opts, selectedAgents };
    }

    // Determine which micro-agents actually have at least one permitted option for this user
    const availableAgents = new Set<MicroAgentId>();
    for (const o of opts.navigation) availableAgents.add(resolveOptionOwner('navigate', o.id, o.description));
    for (const o of opts.actions) availableAgents.add(resolveOptionOwner('action', o.id, o.description));
    for (const o of opts.intents) availableAgents.add(resolveOptionOwner('intent', o.id, o.description));

    const selectedAgents = await this.selectAgents(query, topK, contextHint, availableAgents, lexicalOnly);
    // If all scores are 0 (completely ambiguous query), keep full options rather than guessing blindly
    if (!selectedAgents.length || selectedAgents[0].score === 0) {
      return { scopedOptions: opts, selectedAgents };
    }

    const pickedIds = new Set<MicroAgentId>(selectedAgents.map((m) => m.agentId));
    const scopedOptions: RouteOptions = {
      navigation: opts.navigation.filter((o) => pickedIds.has(resolveOptionOwner('navigate', o.id, o.description))),
      // Actions are never scoped out: a command whose action was not offered got a made-up
      // "here is how you do it" answer, and the list is small enough to send every time.
      actions: opts.actions,
      intents: opts.intents.filter((o) => pickedIds.has(resolveOptionOwner('intent', o.id, o.description))),
    };

    const scopedTotal =
      scopedOptions.navigation.length + scopedOptions.actions.length + scopedOptions.intents.length;
    if (scopedTotal === 0) {
      return { scopedOptions: opts, selectedAgents };
    }

    return { scopedOptions, selectedAgents };
  },
};
