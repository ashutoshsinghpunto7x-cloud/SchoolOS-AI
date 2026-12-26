// ── A subject as asked, against the names teachers actually write ───────────
// "SST" is "Social Studies" in one school and "Social Science" in another, and
// "Science" must not pick up "Social Science" or "Computer Science".

import { escapeRegex } from './query-params';

const NAMES: Record<string, RegExp> = {
  maths: /^math/i, science: /^(?!.*(?:social|computer|political|home|domestic|library|data)).*\b(?:science|sci)\b/i, sst: /\bs\.?\s?s\.?\s?t\b|\bsocial\b/i,
  computer: /computer|^\s*(?:ict|it)\s*$/i, gk: /\bg\.?\s?k\b|general knowledge/i, evs: /\be\.?\s?v\.?\s?s\b|environment/i, history: /histor/i, geography: /geograph/i,
};
export const subjectPattern = (subject: string): RegExp => NAMES[subject.trim().toLowerCase()] ?? new RegExp(escapeRegex(subject), 'i');
