/** Local calendar date as YYYY-MM-DD — toISOString() would give yesterday before 5:30am IST. */
export function localDateString(date: Date = new Date()): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}
