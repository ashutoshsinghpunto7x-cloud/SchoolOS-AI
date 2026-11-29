export interface RosterStudent { studentId: string; name: string; rollNumber?: string }
export interface MarkRow { studentId: string; percentage?: number | null; result?: string }

export interface WeakSuggestion extends RosterStudent {
  percent: number;
  examsCounted: number;
}

/** Average percentage per student over usable marks only.
 *  Usable = a real percentage, and not an 'na' (absent / exempt / not assessed) result —
 *  a student who simply missed a test must never look weak because of it. */
export function averagePercentages(rows: MarkRow[]): Map<string, { percent: number; count: number }> {
  const sums = new Map<string, { total: number; count: number }>();
  for (const r of rows) {
    if (r.percentage == null || Number.isNaN(r.percentage) || r.result === 'na') continue;
    const cur = sums.get(r.studentId) ?? { total: 0, count: 0 };
    cur.total += r.percentage;
    cur.count += 1;
    sums.set(r.studentId, cur);
  }
  const out = new Map<string, { percent: number; count: number }>();
  for (const [id, { total, count }] of sums) out.set(id, { percent: Math.round((total / count) * 10) / 10, count });
  return out;
}

/** Students below the cutoff the teacher has not reviewed yet, lowest first.
 *  `reviewedIds` = anyone already flagged weak OR explicitly marked not-weak. */
export function buildSuggestions(
  roster: RosterStudent[],
  averages: Map<string, { percent: number; count: number }>,
  cutoffPercent: number,
  reviewedIds: Set<string>,
): WeakSuggestion[] {
  const out: WeakSuggestion[] = [];
  for (const s of roster) {
    if (reviewedIds.has(s.studentId)) continue;
    const avg = averages.get(s.studentId);
    if (!avg || avg.percent >= cutoffPercent) continue;
    out.push({ ...s, percent: avg.percent, examsCounted: avg.count });
  }
  return out.sort((a, b) => a.percent - b.percent || a.name.localeCompare(b.name));
}

export interface OverviewFlag {
  studentId: string;
  class: string;      // canonical class key as stored on the flag
  section: string;
  subject: string;
  markedByName?: string;
  markedAt?: Date;
  percentAtFlag?: number;
}
export interface OverviewStudent {
  studentId: string;
  name: string;
  class: string;      // as written on the student record
  section: string;
  rollNumber?: string;
}
export interface OverviewRow extends OverviewStudent {
  subjects: { subject: string; markedByName?: string; markedAt?: Date; percentAtFlag?: number }[];
}

/** Groups weak flags by student for the principal. A flag only counts while the
 *  student is still active in the same class and section it was raised for — a
 *  student who left or moved never shows up as someone else's problem.
 *  Most subjects first (those need help everywhere), then class, then name. */
export function groupWeakByStudent(
  flags: OverviewFlag[],
  students: OverviewStudent[],
  classKey: (cls: string) => string,
): OverviewRow[] {
  const byId = new Map(students.map((s) => [s.studentId, s]));
  const rows = new Map<string, OverviewRow>();
  for (const f of flags) {
    const st = byId.get(f.studentId);
    if (!st || classKey(st.class) !== f.class || st.section !== f.section) continue;
    const row = rows.get(f.studentId) ?? { ...st, subjects: [] };
    if (!row.subjects.some((x) => x.subject === f.subject)) {
      row.subjects.push({ subject: f.subject, markedByName: f.markedByName, markedAt: f.markedAt, percentAtFlag: f.percentAtFlag });
    }
    rows.set(f.studentId, row);
  }
  for (const r of rows.values()) r.subjects.sort((a, b) => a.subject.localeCompare(b.subject));
  return [...rows.values()].sort((a, b) =>
    b.subjects.length - a.subjects.length
    || a.class.localeCompare(b.class, undefined, { numeric: true })
    || a.section.localeCompare(b.section)
    || a.name.localeCompare(b.name));
}
