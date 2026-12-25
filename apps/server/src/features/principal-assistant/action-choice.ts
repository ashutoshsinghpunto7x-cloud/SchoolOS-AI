import type { PreviewField } from './action-registry';
import { isSameName } from './people.data';

// Deciding which record an approval card is about. Something is changed only when exactly one
// record is certainly meant. A look-alike ("Ram" inside "Vikram", "PR-1" inside "PR-10") or
// several matches become a choice to tap on the card, never a guess and never a dead end.

const MAX_OPTIONS = 8;
const NOISE = new Set(['mr', 'mrs', 'ms', 'miss', 'sir', 'madam', 'mam', 'maam', 'dr', 'ji', 'shri', 'sri', 'smt', 'the', 'a', 'an', 'of', 'for', 'class', 'ka', 'ki', 'ke', 'ko']);
const words = (s: string): string[] => s.toLowerCase().replace(/['’]s\b/g, '').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
const meaningful = (s: string): string[] => words(s).filter((w) => !NOISE.has(w));
const same = (a: string, b: string): boolean => a === b || (/^\d+$/.test(a) && /^\d+$/.test(b) && Number(a) === Number(b)) || (a.length > 3 && b === `${a}s`) || (b.length > 3 && a === `${b}s`);

function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** Could be what was meant: part of a word, or a letter or two out. */
function resembles(typed: string, hay: string[]): boolean {
  return typed.length >= 2 && hay.some((w) => w.includes(typed) || (w.length >= 4 && typed.includes(w))
    || (typed.length >= 4 && editDistance(typed, w) <= (typed.length >= 6 ? 2 : 1)));
}

export interface ChoiceOptions<T> {
  typed: string;
  /** What the card sent back after one was tapped. */
  pick: string;
  /** The parameter the tap is stored in. */
  key?: string;
  id: (row: T) => string;
  name: (row: T) => string;
  /** Other words this record can be asked for by (who raised it, the subject). */
  also?: (row: T) => string;
  /** Tells two records with the same name apart on the card. */
  label?: (row: T) => string;
  /** "Tell me which teacher." */
  ask: string;
  /** `No pending leave request found for "Ram".` */
  none: string;
  /** Offer the whole (short) list when nothing resembles what was typed. */
  offerAll?: boolean;
}

export interface Choice<T> {
  one: T | null;
  /** Why the card cannot be confirmed yet. */
  problem?: string;
  /** The records to choose between, as a card field. */
  field?: PreviewField;
}

/** Chooses between records already sorted into certain and possible matches. */
export function settle<T>(certain: T[], near: T[], o: Omit<ChoiceOptions<T>, 'also'>): Choice<T> {
  const label = o.label ?? o.name;
  const key = o.key ?? 'pick';
  // The tap belongs to the words it was made for: once the name is edited it no longer counts.
  const token = (row: T) => `${o.id(row)}|${o.typed.toLowerCase()}`.slice(0, 400);
  const picked = [...certain, ...near].find((r) => token(r) === o.pick);
  if (picked) return { one: picked };
  if (certain.length === 1) return { one: certain[0] };

  const rows = certain.length ? certain : near;
  const problem = !o.typed ? o.ask
    : certain.length ? `${certain.length} match "${o.typed}". Tap the right one.`
      : near.length ? `${o.none} Did you mean one of these?` : o.none;
  if (!rows.length) return { one: null, problem };
  const options = rows.slice(0, MAX_OPTIONS).map((r) => ({ value: token(r), label: label(r) }));
  return {
    one: null,
    problem: rows.length > MAX_OPTIONS ? `${problem} Only the first ${MAX_OPTIONS} are shown; the full name narrows it down.` : problem,
    field: { key, label: 'Which one', value: '', type: 'choice', editable: true, options },
  };
}

export function choose<T>(rows: T[], o: ChoiceOptions<T>): Choice<T> {
  const typed = meaningful(o.typed);
  const everything = o.offerAll && rows.length <= MAX_OPTIONS ? rows : [];
  if (!typed.length) return settle([], everything, o);

  const exact = rows.filter((r) => words(o.name(r)).join(' ') === words(o.typed).join(' '));
  if (exact.length) return settle(exact, rows, o);
  const hay = (r: T) => words(`${o.name(r)} ${o.also?.(r) ?? ''}`);
  const certain = rows.filter((r) => isSameName(typed, o.name(r)) || typed.every((t) => hay(r).some((w) => same(t, w))));
  if (certain.length) return settle(certain, rows, o);
  const near = rows.filter((r) => typed.some((t) => resembles(t, hay(r))));
  return settle([], near.length ? near : everything, o);
}
