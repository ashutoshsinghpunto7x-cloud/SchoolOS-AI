import type { AccountantHomeClass, AccountantHomeDefaulter } from '@schoolos/types';
import { classNameKey } from '../../lib/class-name';

// Pure calculations behind the accountant's laptop home page. Every date here is
// an India calendar day, whatever timezone the server runs in.

const DAY = 86_400_000;

export const istDay = (d: Date): string => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export interface HomeWindow {
  today: string;
  monthEnd: string;
  dayStart: Date;
  dayEnd: Date;
  monthStartAt: Date;
  /** First instant of next month. */
  monthEndAt: Date;
  receiptsFrom: Date;
}

export function homeWindow(now: Date): HomeWindow {
  const today = istDay(now);
  const [y, m] = today.split('-').map(Number);
  const dayStart = new Date(`${today}T00:00:00+05:30`);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const monthEndAt = new Date(`${next}T00:00:00+05:30`);
  return {
    today,
    monthEnd: istDay(new Date(monthEndAt.getTime() - 1)),
    dayStart,
    dayEnd: new Date(dayStart.getTime() + DAY),
    monthStartAt: new Date(`${today.slice(0, 8)}01T00:00:00+05:30`),
    monthEndAt,
    receiptsFrom: new Date(dayStart.getTime() - 6 * DAY),
  };
}

// ── Class labels ─────────────────────────────────────────────────────────────

const PRE_PRIMARY = ['PLAYGROUP', 'PG', 'PRENURSERY', 'NURSERY', 'MONTESSORI', 'KG', 'LKG', 'UKG', 'PREP'];

function classRank(cls: string): number {
  const key = classNameKey(cls);
  const n = Number(key);
  if (Number.isFinite(n)) return 100 + n;
  const i = PRE_PRIMARY.indexOf(key.replace(/[^A-Z]/g, ''));
  return i >= 0 ? i : 50;
}

const sectionOf = (s: string | undefined): string => (s ?? '').trim().toUpperCase();

/** "4" + "B" → "4B"; "LKG" + "A" → "LKG A". */
export function classLabel(cls: string, section?: string): string {
  const key = classNameKey(cls);
  const isNumber = /^\d+$/.test(key);
  const name = isNumber ? key : cls.trim();
  const sec = sectionOf(section);
  if (!sec) return name;
  return isNumber ? `${name}${sec}` : `${name} ${sec}`;
}

/**
 * Labels for one school: the section is left out when a class has only one ("8", not "8A").
 * Give it every fee row in hand so all the cards name a class the same way.
 */
export function makeClassLabel(rows: { class: string; section: string }[]): (cls: string, section?: string) => string {
  const sections = new Map<string, Set<string>>();
  for (const r of rows) {
    const key = classNameKey(r.class);
    sections.set(key, (sections.get(key) ?? new Set()).add(sectionOf(r.section)));
  }
  return (cls, section) => classLabel(cls, (sections.get(classNameKey(cls))?.size ?? 2) > 1 ? section : undefined);
}

// ── This month's fees by class ───────────────────────────────────────────────

export interface DueRow { studentId: string; class: string; section: string; paidAmount: number; balance: number }

export function summarizeMonth(rows: DueRow[], label = makeClassLabel(rows)) {
  const groups = new Map<string, { cls: string; section: string; students: Map<string, number> }>();
  let collected = 0;
  let pending = 0;
  for (const r of rows) {
    collected += r.paidAmount;
    pending += r.balance;
    const section = sectionOf(r.section);
    const key = `${classNameKey(r.class)}|${section}`;
    const g = groups.get(key) ?? { cls: r.class, section, students: new Map<string, number>() };
    g.students.set(r.studentId, (g.students.get(r.studentId) ?? 0) + r.balance);
    groups.set(key, g);
  }

  const classes: AccountantHomeClass[] = [...groups.entries()]
    .sort(([, a], [, b]) =>
      classRank(a.cls) - classRank(b.cls)
      || a.cls.localeCompare(b.cls, undefined, { numeric: true })
      || a.section.localeCompare(b.section))
    .map(([key, g]) => {
      const unpaid = [...g.students.entries()].filter(([, balance]) => balance > 0.01);
      return {
        key,
        label: label(g.cls, g.section),
        total: g.students.size,
        paid: g.students.size - unpaid.length,
        pendingAmount: unpaid.reduce((s, [, balance]) => s + balance, 0),
        unpaidStudentIds: unpaid.map(([id]) => id),
      };
    });

  return {
    collected,
    pending,
    // Rounded down so 99.6% never reads as "100%" while someone still owes.
    percent: collected + pending > 0 ? Math.floor((collected / (collected + pending)) * 100) : 0,
    pendingStudents: new Set(classes.flatMap((c) => c.unpaidStudentIds)).size,
    classes,
  };
}

// ── Defaulters: two or more months overdue ───────────────────────────────────

export interface OverdueRow {
  studentId: string; studentName: string; class: string; section: string; balance: number; dueDate: Date;
}

export function findDefaulters(
  rows: OverdueRow[],
  phoneByStudent: Map<string, string | undefined>,
  label = makeClassLabel(rows),
): { families: number; rows: AccountantHomeDefaulter[] } {
  const byStudent = new Map<string, { row: OverdueRow; months: Set<string>; amount: number; oldest: string }>();
  for (const r of rows) {
    const cur = byStudent.get(r.studentId) ?? { row: r, months: new Set<string>(), amount: 0, oldest: istDay(r.dueDate) };
    const due = istDay(r.dueDate);
    cur.months.add(due.slice(0, 7));
    if (due < cur.oldest) cur.oldest = due;
    cur.amount += r.balance;
    byStudent.set(r.studentId, cur);
  }

  const families = new Map<string, string>();
  const list = [...byStudent.entries()]
    .filter(([, s]) => s.months.size >= 2)
    .sort(([, a], [, b]) => b.months.size - a.months.size || b.amount - a.amount)
    .map(([studentId, s]) => {
      const phone = (phoneByStudent.get(studentId) ?? '').replace(/\D/g, '').slice(-10);
      const family = phone || studentId;
      if (!families.has(family)) families.set(family, `f${families.size + 1}`);
      return {
        studentId,
        studentName: s.row.studentName,
        classLabel: label(s.row.class, s.row.section),
        months: s.months.size,
        amount: s.amount,
        oldestDue: s.oldest,
        familyKey: families.get(family)!,
        hasPhone: phone.length === 10,
      };
    });
  return { families: families.size, rows: list };
}

// ── Money ────────────────────────────────────────────────────────────────────

export const ONLINE_MODE_LIST = ['upi', 'sse_upi', 'online', 'sse_online', 'bank_transfer'];
const ONLINE_MODES = new Set(ONLINE_MODE_LIST);
export const channelOf = (mode: string | undefined): 'online' | 'counter' =>
  (mode && ONLINE_MODES.has(mode) ? 'online' : 'counter');

export interface PaymentLike {
  _id: unknown; studentId: string; paymentMode: string; amount: number; batchId?: string; createdAt: Date;
}

/**
 * The fee counter saves one payment per month, so a parent clearing three months
 * makes three rows seconds apart. Join those back into one line. Input and output
 * are newest first.
 */
export function joinPayments<T extends PaymentLike>(payments: T[]): { first: T; ids: string[]; amount: number }[] {
  const groups: { first: T; last: T; ids: string[]; amount: number }[] = [];
  for (const p of payments) {
    const match = groups.find((g) =>
      g.first.studentId === p.studentId
      && g.first.paymentMode === p.paymentMode
      && ((!!p.batchId && p.batchId === g.first.batchId)
        || Math.abs(g.last.createdAt.getTime() - p.createdAt.getTime()) <= 2 * 60_000));
    if (match) {
      match.ids.push(String(p._id));
      match.amount += p.amount;
      match.last = p;
    } else {
      groups.push({ first: p, last: p, ids: [String(p._id)], amount: p.amount });
    }
  }
  return groups.map(({ first, ids, amount }) => ({ first, ids, amount }));
}

// ── Fee invoice ──────────────────────────────────────────────────────────────

/** The printed card has room for five lines; fold the rest into the last one. */
export function foldLines(lines: { description: string; amount: number }[], max = 5) {
  if (lines.length <= max) return lines;
  const rest = lines.slice(max - 1);
  return [
    ...lines.slice(0, max - 1),
    { description: `${rest.length} more fees`, amount: rest.reduce((s, l) => s + l.amount, 0) },
  ];
}
