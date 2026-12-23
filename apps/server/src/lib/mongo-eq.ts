/**
 * Exact-match condition for a value that came from a request (URL param,
 * query string or body). Zod already makes these strings, but `$eq` means a
 * crafted object such as `{ "$ne": null }` can never act as a query operator,
 * and static analysis (CodeQL js/sql-injection) can see the value is safe.
 */
export const eq = (value: string): { $eq: string } => ({ $eq: String(value) });
