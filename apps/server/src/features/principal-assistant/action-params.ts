// Small pure helpers for action parameter extraction (no database, no network).

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Today is Friday 2026-12-04 …" plus the coming week, so the model never works out weekdays itself. */
export function dateContext(today: string): string {
  const at = (offset: number): string => {
    const d = new Date(Date.parse(`${today}T12:00:00Z`) + offset * 86400000);
    return `${DAY_NAMES[d.getUTCDay()]} ${d.toISOString().slice(0, 10)}`;
  };
  return `Today is ${at(0)} (India time). The coming days are: ${[1, 2, 3, 4, 5, 6, 7].map(at).join(', ')}. A date given without a year means the next time it comes, never one already past.`;
}

/**
 * Removes a section letter the message never stated ("class 8 defaulters" was
 * read as section "d"). Hindi-script messages are left alone.
 */
export function dropUnstatedSection(params: Record<string, unknown>, message: string): void {
  const section = params.section;
  if (typeof section !== 'string' || !/^[A-Za-z]$/.test(section) || /[ऀ-ॿ]/.test(message)) return;
  const stated = new RegExp(`(?:\\d|\\b[IVX]+)(?:st|nd|rd|th)?\\s*[-–]?\\s*${section}\\b|\\bsection\\s+${section}\\b`, 'i');
  if (!stated.test(message)) delete params.section;
}
