// Telling a question from a request to do something, so an instant built-in reply or a
// draft voucher never swallows "how many students have dues?".

const POLITE = /^\s*(?:(?:please|can\s+you|could\s+you|will\s+you|kya\s+aap)\s+)+/i;

const ASKS =
  /\?\s*$|^\s*(?:how|what|which|who|whose|whom|when|where|why|is|are|was|were|do|does|did|has|have|show|list|tell|give\s+me)\b|\b(?:kitn[aei]\w*|kaun\w*|kon|kab|kya|kyu\w*|kyon|kahan?|kaise|kis|kin|bata\w*|dikha\w*)\b|कितन|कौन|कब|क्या|क्यों|कहाँ|कहां|कैसे|किस|बताओ|बताइ|दिखा/i;

const RECORDS =
  /\b(?:defaulters?|dues?|pending|unpaid|overdue|baa?ki|bakaya|report|total|summary|history|collections?|list|details?|status)\b|बकाया|बाकी|सूची|कुल/i;

const DOES = /\b(?:collect|jama|receive|invoice|voucher|pay|bana\w*)\b|जमा|वाउचर|इन्?वॉ/i;

/** "Can you collect Priya's fee" is a request; "who owes fees" and "class 8 pending dues" want an answer. */
export function wantsAnAnswer(text: string): boolean {
  const t = text.replace(POLITE, '');
  return ASKS.test(t) || (RECORDS.test(t) && !DOES.test(t));
}

const FILLER = new Set(
  ('what whats which are is am do does i me my mine the a an of on for to in at please can you show open go tell give see view have have got today now aaj ke ki ka ko mera meri mere '
    + 'kya hai hain batao dikhao page screen full all any there right currently').split(' '),
);

/** True when nothing meaningful is left over: "my classes" yes, "my classes with low attendance" no. */
export function saysOnly(text: string, pattern: RegExp): boolean {
  const hit = text.match(pattern);
  if (!hit) return false;
  return text.replace(pattern, ' ').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).every((w) => !w || w === 's' || FILLER.has(w));
}

/** "How do I add homework", the kind of question the built-in guides answer. */
export const asksHow = (text: string): boolean => /^\s*(?:how|where)\s+(?:do|can|to|should|is)\b/i.test(text);
