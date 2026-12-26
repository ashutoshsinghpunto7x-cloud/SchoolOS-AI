// Plain text work behind voice: what was heard, and how a reply is read aloud. No browser needed, so it can be tested alone.

const squash = (s: string) => s.trim().replace(/\s+/g, ' ');

/**
 * Joins the pieces a recogniser hands over. Desktop Chrome gives separate phrases; Android gives the
 * whole sentence again each time it grows ("how", "how many", "how many absent"), which must not be repeated.
 */
export function joinHeard(pieces: string[]): string {
  const out: string[] = [];
  for (const piece of pieces.map(squash).filter(Boolean)) {
    const heard = out.join(' ').toLowerCase();
    const next = piece.toLowerCase();
    const last = out[out.length - 1]?.toLowerCase();
    if (heard && (next === heard || next.startsWith(`${heard} `))) out.splice(0, out.length, piece);
    else if (last && next.startsWith(`${last} `)) out[out.length - 1] = piece;
    else out.push(piece);
  }
  return out.join(' ');
}

/** Strips markdown symbols so a reply is never read as "asterisk" or "bullet". A line break becomes a pause. */
export function cleanSpeechText(raw: string): string {
  return raw
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[•\-*]\s+/gm, '')
    .replace(/#+\s*/g, '')
    .replace(/([^\s.,:;!?।])[ \t]*\n+/g, '$1. ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Browsers stop in the middle of a long speech (Chrome after about 15 seconds), so it is read in short parts. */
export function speechParts(text: string, max = 180): string[] {
  const parts: string[] = [];
  let now = '';
  const push = (bit: string) => {
    if (now && now.length + bit.length + 1 > max) { parts.push(now); now = ''; }
    now = now ? `${now} ${bit}` : bit;
  };
  for (const sentence of text.split(/(?<=[.!?।])\s+/)) {
    if (sentence.length <= max) push(sentence);
    else for (const word of sentence.split(' ')) push(word);
  }
  if (now) parts.push(now);
  return parts;
}

/** More than this is tiring to listen to; it is on the screen anyway. */
const SPOKEN_LIMIT = 220;
const LIST_ITEM = /^\s*(?:[•\-*]|\d+[.)])\s+|^\s*(?:Class\s+)?\S{1,12}:\s/;

/**
 * What is read out by itself when a reply arrives. A list or a long answer is shown in full,
 * but only its headline is spoken. (The "Listen" button still reads everything.)
 */
export function spokenSummary(reply: string): string {
  const lines = reply.split('\n').map((l) => l.trim()).filter(Boolean);
  const items = lines.filter((l) => LIST_ITEM.test(l)).length;
  if (items < 3 && cleanSpeechText(reply).length <= SPOKEN_LIMIT) return reply;

  const hindi = /[ऀ-ॿ]/.test(reply);
  const onScreen = items >= 3
    ? (hindi ? 'पूरी सूची स्क्रीन पर है।' : 'The full list is on your screen.')
    : (hindi ? 'बाकी जानकारी स्क्रीन पर है।' : 'The rest is on your screen.');
  const prose = lines.filter((l) => !LIST_ITEM.test(l));
  // The first sentence says what the answer is; a heading is often the whole of it.
  const first = (prose[0] ?? '').split(/(?<=[.!?।])\s+/)[0].replace(/:$/, '.');
  if (!first || first.length > SPOKEN_LIMIT) return onScreen;
  return `${first}${/[.!?।]$/.test(first) ? '' : '.'} ${onScreen}`;
}
