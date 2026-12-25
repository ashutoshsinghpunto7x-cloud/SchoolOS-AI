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
