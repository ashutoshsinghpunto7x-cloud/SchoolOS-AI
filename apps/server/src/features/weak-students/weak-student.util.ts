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
