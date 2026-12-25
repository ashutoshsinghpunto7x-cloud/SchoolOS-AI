import mongoose, { PipelineStage } from 'mongoose';
import { z } from 'zod';
import { classNameVariants } from '../../lib/class-name';
import { datasetFor, Dataset, Field, LINK_MODELS, LinkId } from './brain.catalog';
import type { BrainScope } from './brain.scope';

// ── Guarded read-only query ──────────────────────────────────────────────────
// The model describes what it wants in this small language; plain code turns that
// into a database read. The model never writes a database query, so there is no
// operator, collection or field it can reach that brain.catalog.ts does not list
// for the person's role. Every read is pinned to the signed-in person's school,
// limited in size and time, and can only read.

const OPS = ['eq', 'ne', 'in', 'not_in', 'contains', 'gt', 'gte', 'lt', 'lte', 'between', 'exists'] as const;
const scalar = z.union([z.string().max(200), z.number(), z.boolean()]);
const filterSchema = z.object({ field: z.string().max(60), op: z.enum(OPS).default('eq'), value: z.union([scalar, z.array(scalar).max(100)]).nullish() })
  .transform((f, ctx) => {
    if (f.op !== 'between') return f;
    // "2026-12-21 to 2026-12-24" as one piece of text is still two ends. One end alone is an error, never a one-day range.
    const ends = typeof f.value === 'string' ? f.value.split(/\s+(?:to|and|till|until|se)\s+|\s*(?:,|\.\.+)\s*/i).filter(Boolean) : f.value;
    if (!Array.isArray(ends) || ends.length !== 2) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `between on ${f.field} needs a list of exactly two values, the first and the last` });
      return z.NEVER;
    }
    return { ...f, value: ends };
  });
const metricSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/i, 'metric names use letters, digits and _'),
  op: z.enum(['count', 'count_distinct', 'sum', 'avg', 'min', 'max', 'percent']),
  field: z.string().max(60).nullish(),
  where: z.array(filterSchema).max(6).nullish(),
});
const havingSchema = z.object({ metric: z.string().max(40), op: z.enum(['eq', 'ne', 'gt', 'gte', 'lt', 'lte']), value: z.number() });
const relatedSchema = z.object({
  by: z.enum(Object.keys(LINK_MODELS) as [LinkId, ...LinkId[]]),
  mode: z.enum(['in', 'not_in']).default('in'),
  dataset: z.string().max(40),
  filters: z.array(filterSchema).max(10).nullish(),
  metrics: z.array(metricSchema).max(3).nullish(),
  having: z.array(havingSchema).max(3).nullish(),
});
export const querySchema = z.object({
  dataset: z.string().max(40),
  filters: z.array(filterSchema).max(12).nullish(),
  related: z.array(relatedSchema).max(3).nullish(),
  group_by: z.array(z.string().max(60)).max(4).nullish(),
  metrics: z.array(metricSchema).max(6).nullish(),
  having: z.array(havingSchema).max(4).nullish(),
  sort: z.array(z.object({ by: z.string().max(60), dir: z.enum(['asc', 'desc']).default('asc') })).max(3).nullish(),
  fields: z.array(z.string().max(60)).max(14).nullish(),
  limit: z.number().nullish(),
});
export type BrainQuery = z.infer<typeof querySchema>;
type Filter = z.infer<typeof filterSchema>;
type Metric = z.infer<typeof metricSchema>;

export interface QueryResult {
  dataset: string;
  /** Records, or groups when grouped, that matched before the limit. */
  total: number;
  columns: string[];
  rows: unknown[][];
  /** One row of figures for everything that matched, so `total` (1) says nothing. */
  figuresOnly?: boolean;
  /** `total` is a number of records, and one person may own several of them. */
  countsRecords?: boolean;
  /** Sum of each countable column over every row, given only when no row was left out. */
  columnTotals?: Record<string, number>;
  /** Why nothing matched, and the closest real values, so the next try can be right. */
  hint?: string;
}

/** A request the model can correct: the text goes back to it, never to the person. */
export class BrainQueryError extends Error {}

const MAX_MS = 8_000;
const MAX_ROWS = 100;
const DEFAULT_ROWS = 25;
const MAX_KEYS = 5_000;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const today0 = (d: string) => new Date(`${d}T00:00:00+05:30`);
const nextDay = (d: string) => new Date(today0(d).getTime() + 86_400_000);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Resolved = { dataset: Dataset; fields: Record<string, Field>; scope: BrainScope; rows: Record<string, unknown> | null };

function open(id: string, scope: BrainScope): Resolved {
  const hit = datasetFor(id, scope.role);
  if (!hit) throw new BrainQueryError(`"${id}" is not available to this login.`);
  return { dataset: hit.dataset, fields: hit.fields, scope, rows: hit.access.rows ? hit.access.rows(scope) : {} };
}

function fieldOf(r: Resolved, key: string): Field {
  const f = Object.prototype.hasOwnProperty.call(r.fields, key) ? r.fields[key] : undefined;
  if (!f) throw new BrainQueryError(`${r.dataset.id} has no field "${key}". Fields: ${Object.keys(r.fields).join(', ')}.`);
  return f;
}
const pathOf = (key: string, f: Field) => f.path ?? key;

// ── Conditions ───────────────────────────────────────────────────────────────

const words = (v: unknown) => String(v).trim().split(/\s+/).filter(Boolean).slice(0, 6);

function asDay(v: unknown): string {
  const text = String(v).trim();
  const s = text.slice(0, 10);
  if (!DAY.test(s) || !/^(?:[T\s]\d{2}:\d{2}.*)?$/.test(text.slice(10)) || Number.isNaN(Date.parse(s))) throw new BrainQueryError(`Dates must be YYYY-MM-DD, got "${String(v)}".`);
  return s;
}
function asNumber(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[₹,\s%]/g, ''));
  if (!Number.isFinite(n)) throw new BrainQueryError(`Expected a number, got "${String(v)}".`);
  return n;
}
/** "6A", "class 6-A", "6" → class spellings (6 / VI) and the section when one was given. */
export function parseClass(v: unknown): { names: string[]; section: string | null } {
  const s = String(v).trim().replace(/^class\s+/i, '');
  const m = /^(\d{1,2})(?:st|nd|rd|th)?\s*-?\s*([a-z])$/i.exec(s);
  return { names: classNameVariants(m ? m[1] : s.replace(/^(\d{1,2})(?:st|nd|rd|th)$/i, '$1')), section: m ? m[2] : null };
}

function valueMatch(key: string, f: Field, v: unknown, whole: boolean): unknown {
  switch (f.type) {
    case 'number': return asNumber(v);
    case 'day': return asDay(v);
    case 'enum': {
      const s = String(v).trim().toLowerCase().replace(/[\s-]+/g, '_');
      if (!f.values!.includes(s)) throw new BrainQueryError(`${key} must be one of: ${f.values!.join(', ')}.`);
      return s;
    }
    // "Route 1" finds "Route 1 — Gomti Nagar", and "Period 1" never finds "Period 10".
    case 'text': return new RegExp(whole ? `(^|\\W)${words(v).map(esc).join('\\s+')}(\\W|$)` : esc(String(v).trim()), 'i');
    default: return new RegExp(whole ? `^\\s*${words(v).map(esc).join('\\s+')}\\s*$` : esc(String(v).trim()), 'i');
  }
}

/** One filter as a condition on `path`. `sectionPath` lets class "6A" also pin the section. */
function condition(key: string, f: Field, path: string, flt: Filter, sectionPath: string | null): Record<string, unknown> {
  const { op } = flt;
  const v = flt.value;
  if (op === 'exists') return !asBool(key, Array.isArray(v) ? v[0] : v) ? { [path]: { $in: [null, ''] } } : { [path]: { $nin: [null, ''] } };
  if (v === undefined || v === null) throw new BrainQueryError(`Filter on ${key} needs a value.`);
  const many = Array.isArray(v) ? v : [v];
  if (!many.length) throw new BrainQueryError(`Filter on ${key} needs a value.`);
  const negate = op === 'ne' || op === 'not_in';
  const wrap = (c: Record<string, unknown>) => (negate ? { $nor: [c] } : c);

  if (f.type === 'class') {
    if (!['eq', 'ne', 'in', 'not_in', 'contains'].includes(op)) {
      // "above class 8": grades are stored as text, so list the grades that qualify.
      const n = many.map(asNumber);
      const ok = Array.from({ length: 12 }, (_, i) => i + 1).filter((g) =>
        op === 'gt' ? g > n[0] : op === 'gte' ? g >= n[0] : op === 'lt' ? g < n[0] : op === 'lte' ? g <= n[0] : g >= n[0] && g <= (n[1] ?? n[0]));
      return { [path]: { $in: ok.flatMap((g) => classNameVariants(String(g))) } };
    }
    return wrap({ $or: many.map((one) => {
      const c = parseClass(one);
      return { [path]: { $in: c.names }, ...(c.section && sectionPath ? { [sectionPath]: new RegExp(`^\\s*${esc(c.section)}\\s*$`, 'i') } : {}) };
    }) });
  }
  if (f.type === 'bool') throw new BrainQueryError(`${key} takes eq yes or eq no.`);
  if (f.type === 'date' || f.type === 'datetime') {
    const d = many.map(asDay);
    switch (op) {
      case 'gt': return { [path]: { $gte: nextDay(d[0]) } };
      case 'gte': return { [path]: { $gte: today0(d[0]) } };
      case 'lt': return { [path]: { $lt: today0(d[0]) } };
      case 'lte': return { [path]: { $lt: nextDay(d[0]) } };
      case 'between': return { [path]: { $gte: today0(d[0]), $lt: nextDay(d[1] ?? d[0]) } };
      default: return wrap({ $or: d.map((x) => ({ [path]: { $gte: today0(x), $lt: nextDay(x) } })) });
    }
  }
  if (['gt', 'gte', 'lt', 'lte', 'between'].includes(op)) {
    if (f.type !== 'number' && f.type !== 'day' && !(f.type === 'text' && /^\d{2}:\d{2}$/.test(String(many[0])))) {
      throw new BrainQueryError(`${op} does not work on ${key}; it works on numbers and dates.`);
    }
    const cast = (x: unknown) => (f.type === 'number' ? asNumber(x) : f.type === 'day' ? asDay(x) : String(x));
    if (op === 'between') return { [path]: { $gte: cast(many[0]), $lte: cast(many[1] ?? many[0]) } };
    return { [path]: { [`$${op}`]: cast(many[0]) } };
  }
  // A name matches when every word of it starts a word in the record: "akshay sharma", "sharma akshay", "aksh".
  if (f.type === 'name') {
    return wrap({ $or: many.map((one) => ({ $and: words(one).map((w) => ({ [path]: new RegExp(`(^|[\\s.])${esc(w)}`, 'i') })) })) });
  }
  const whole = op !== 'contains' && f.type !== 'list';
  return wrap(many.length === 1 ? { [path]: valueMatch(key, f, many[0], whole) } : { [path]: { $in: many.map((x) => valueMatch(key, f, x, whole)) } });
}

/** True or false, however the model writes it. Anything else is an error: read as "no", it would turn the answer round. */
function asBool(key: string, v: unknown): boolean {
  const s = String(v ?? true).trim().toLowerCase();
  if (['true', 'yes', 'y', '1'].includes(s)) return true;
  if (['false', 'no', 'n', '0'].includes(s)) return false;
  throw new BrainQueryError(`${key} takes yes or no, got "${String(v)}".`);
}
function boolValue(flt: Filter): boolean {
  if (!['eq', 'ne', 'in', 'not_in'].includes(flt.op)) throw new BrainQueryError(`${flt.field} takes eq yes or eq no.`);
  const many = Array.isArray(flt.value) ? flt.value : [flt.value];
  if (many.length !== 1) throw new BrainQueryError(`${flt.field} takes one value, yes or no.`);
  const v = asBool(flt.field, many[0]);
  return flt.op === 'ne' || flt.op === 'not_in' ? !v : v;
}
const isObjectId = (v: unknown) => mongoose.isValidObjectId(v) && String(v).length === 24;
/** Link ids are stored as text on the pointing record and as ObjectId on the record itself. */
const castKeys = (path: string, keys: string[]) => (path === '_id' ? keys.filter(isObjectId).map((k) => new mongoose.Types.ObjectId(k)) : keys);

/** Ids of the linked records that satisfy conditions on their own fields. */
async function linkedKeys(link: LinkId, cond: Record<string, unknown>, schoolId: string): Promise<string[]> {
  const Linked = LINK_MODELS[link] as mongoose.Model<unknown>;
  const rows = await Linked.aggregate<{ _id: unknown }>([{ $match: { $and: [{ schoolId }, cond] } }, { $project: { _id: 1 } }, { $limit: MAX_KEYS }])
    .option({ maxTimeMS: MAX_MS });
  return rows.map((r) => String(r._id));
}

/** Turns filters into match conditions. Conditions on a linked record become a list of its ids. */
async function matchAll(r: Resolved, filters: Filter[]): Promise<Record<string, unknown>[]> {
  const sectionField = r.fields.section;
  return Promise.all(filters.map(async (flt) => {
    const f = fieldOf(r, flt.field);
    if (f.expr) {
      if (f.type !== 'bool') throw new BrainQueryError(`${flt.field} cannot be filtered.`);
      return { $expr: { $eq: [f.expr(r.scope.today), boolValue(flt)] } };
    }
    if (f.join) {
      const local = r.dataset.links![f.join.link]!;
      const secPath = sectionField?.join?.link === f.join.link ? sectionField.join.path : null;
      const keys = await linkedKeys(f.join.link, condition(flt.field, f, f.join.path, flt, secPath), r.scope.ctx.schoolId);
      return { [local]: { $in: castKeys(local, keys) } };
    }
    return condition(flt.field, f, pathOf(flt.field, f), flt, sectionField && !sectionField.join ? pathOf('section', sectionField) : null);
  }));
}

/** The same test as an expression, for "count only where…" inside a group. */
function whereExpr(r: Resolved, filters: Filter[]): unknown {
  return { $and: filters.map((flt) => {
    const f = fieldOf(r, flt.field);
    if (f.expr) return { $eq: [f.expr(r.scope.today), boolValue(flt)] };
    const p = `$${f.join ? `_j_${f.join.link}.${f.join.path}` : pathOf(flt.field, f)}`;
    const raw = flt.value;
    if (raw === undefined || raw === null) throw new BrainQueryError(`where on ${flt.field} needs a value.`);
    const many = Array.isArray(raw) ? raw : [raw];
    if (f.type === 'date' || f.type === 'datetime') {
      const d = many.map(asDay);
      if (['eq', 'in', 'ne', 'not_in'].includes(flt.op)) {
        const onDay = { $or: d.map((x) => ({ $and: [{ $gte: [p, today0(x)] }, { $lt: [p, nextDay(x)] }] })) };
        return flt.op === 'ne' || flt.op === 'not_in' ? { $not: [onDay] } : onDay;
      }
      const from = flt.op === 'gt' ? nextDay(d[0]) : flt.op === 'lt' || flt.op === 'lte' ? null : today0(d[0]);
      const to = flt.op === 'lt' ? today0(d[0]) : flt.op === 'gt' || flt.op === 'gte' ? null : nextDay(d[d.length - 1]);
      return { $and: [...(from ? [{ $gte: [p, from] }] : []), ...(to ? [{ $lt: [p, to] }] : [])] };
    }
    const cast = (x: unknown) => (f.type === 'number' ? asNumber(x) : f.type === 'day' ? asDay(x) : f.type === 'enum' ? valueMatch(flt.field, f, x, true) : String(x).trim().toLowerCase());
    const left = f.type === 'number' || f.type === 'day' || f.type === 'enum' ? p : { $toLower: { $ifNull: [p, ''] } };
    const vals = f.type === 'class' ? many.flatMap((x) => parseClass(x).names.map((n) => n.toLowerCase())) : many.map(cast);
    switch (flt.op) {
      case 'eq': case 'in': return { $in: [left, vals] };
      case 'ne': case 'not_in': return { $not: [{ $in: [left, vals] }] };
      case 'gt': case 'gte': case 'lt': case 'lte': return { $and: [{ $ne: [{ $ifNull: [p, null] }, null] }, { [`$${flt.op}`]: [p, vals[0]] }] };
      case 'between': return { $and: [{ $gte: [p, vals[0]] }, { $lte: [p, vals[1] ?? vals[0]] }] };
      case 'contains': return { $regexMatch: { input: { $toString: { $ifNull: [p, ''] } }, regex: esc(String(many[0]).trim()), options: 'i' } };
      default: {
        const empty = { $in: [{ $ifNull: [p, null] }, [null, '']] };
        return asBool(flt.field, many[0]) ? { $not: [empty] } : empty;
      }
    }
  }) };
}

// ── Pipeline ─────────────────────────────────────────────────────────────────

const lookup = (link: LinkId, local: string, schoolId: string): PipelineStage[] => [
  { $lookup: {
    from: (LINK_MODELS[link] as mongoose.Model<unknown>).collection.name,
    let: { k: local === '_id' ? '$_id' : { $convert: { input: `$${local}`, to: 'objectId', onError: null, onNull: null } } },
    pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$_id', '$$k'] }, { $eq: ['$schoolId', schoolId] }] } } }],
    as: `_j_${link}`,
  } },
  { $unwind: { path: `$_j_${link}`, preserveNullAndEmptyArrays: true } },
];

/** Where a field's value sits once its link has been looked up. */
function valueExpr(r: Resolved, key: string, f: Field): unknown {
  if (f.expr) return f.expr(r.scope.today);
  return `$${f.join ? `_j_${f.join.link}.${f.join.path}` : pathOf(key, f)}`;
}

const DATE_PART: Record<string, { format: string; chars: number }> = { day: { format: '%Y-%m-%d', chars: 10 }, month: { format: '%Y-%m', chars: 7 }, year: { format: '%Y', chars: 4 } };

function groupKey(r: Resolved, spec: string): { key: string; field: Field; expr: unknown; labelOf: LinkId | null } {
  const [key, part] = spec.split(':');
  const field = fieldOf(r, key);
  const value = valueExpr(r, key, field);
  if (part && !(field.type === 'day' || field.type === 'date' || field.type === 'datetime')) throw new BrainQueryError(`${key} is not a date; group by "${key}" alone.`);
  if (part && !DATE_PART[part]) throw new BrainQueryError('Dates can be grouped by :day, :month or :year.');
  if (field.type === 'day') return { key: spec, field, expr: part ? { $substrBytes: [{ $ifNull: [value, ''] }, 0, DATE_PART[part].chars] } : value, labelOf: null };
  if (field.type === 'date' || field.type === 'datetime') {
    return { key: spec, field, expr: { $dateToString: { date: value, format: DATE_PART[part ?? 'day'].format, timezone: 'Asia/Kolkata', onNull: null } }, labelOf: null };
  }
  return { key: spec, field, expr: value, labelOf: field.join?.label ? field.join.link : null };
}

function metricExprs(r: Resolved, m: Metric): { group: Record<string, unknown>; final: unknown } {
  const a = `m_${m.name}`;
  const test = m.where?.length ? whereExpr(r, m.where) : null;
  const only = (v: unknown, otherwise: unknown) => (test ? { $cond: [test, v, otherwise] } : v);
  if (m.op === 'count') return { group: { [a]: { $sum: only(1, 0) } }, final: `$${a}` };
  if (m.op === 'percent') {
    if (!test) throw new BrainQueryError(`percent metric "${m.name}" needs a where.`);
    return { group: { [a]: { $avg: { $cond: [test, 100, 0] } } }, final: { $round: [`$${a}`, 2] } };
  }
  if (!m.field) throw new BrainQueryError(`${m.op} metric "${m.name}" needs a field.`);
  if (m.op === 'count_distinct') {
    // Distinct people are counted by their record, so two students with one name stay two.
    const f = Object.prototype.hasOwnProperty.call(r.fields, m.field) ? r.fields[m.field] : undefined;
    const link = f?.join?.label ? r.dataset.links![f.join.link] : r.dataset.links?.[m.field as LinkId] ?? (f?.type === 'name' && m.field === 'student_name' ? r.dataset.links?.student : undefined);
    const v = link ? `$${link}` : valueExpr(r, m.field, fieldOf(r, m.field));
    return { group: { [a]: { $addToSet: only(v, null) } }, final: { $size: { $setDifference: [`$${a}`, [null]] } } };
  }
  const f = fieldOf(r, m.field);
  const v = valueExpr(r, m.field, f);
  if (f.type !== 'number' && !(['min', 'max'].includes(m.op) && ['day', 'date', 'datetime'].includes(f.type))) {
    throw new BrainQueryError(`${m.op} needs a number field; ${m.field} is not one.`);
  }
  const value = only(v, m.op === 'sum' ? 0 : null);
  return { group: { [a]: { [`$${m.op}`]: value } }, final: f.type === 'number' ? { $round: [`$${a}`, 2] } : `$${a}` };
}

const havingMatch = (having: BrainQuery['having'], names: Set<string>) => (having ?? []).map((h) => {
  if (!names.has(h.metric)) throw new BrainQueryError(`having uses "${h.metric}", which is not one of the metrics.`);
  return { $match: { [`f_${h.metric}`]: { [`$${h.op}`]: h.value } } };
});

/** School, soft-delete, role and filter conditions — the part no query can skip. */
async function baseStages(r: Resolved, filters: Filter[], extra: Record<string, unknown>[]): Promise<PipelineStage[]> {
  const conds = [...(await matchAll(r, filters)), ...extra];
  const pre: Record<string, unknown> = { $and: [{ schoolId: r.scope.ctx.schoolId }, r.dataset.base ?? {}, r.rows ?? {}] };
  if (!r.dataset.unwind) return [{ $match: { $and: [pre, ...conds] } }];
  return [
    { $match: pre },
    { $unwind: { path: `$${r.dataset.unwind}`, preserveNullAndEmptyArrays: !!r.dataset.keepEmpty } },
    ...(conds.length ? [{ $match: { $and: conds } }] : []),
  ];
}

const lookupsFor = (r: Resolved, keys: { f: Field }[]): PipelineStage[] => {
  const need = new Set(keys.flatMap(({ f }) => (f.join ? [f.join.link] : [])));
  return [...need].flatMap((l) => lookup(l, r.dataset.links![l]!, r.scope.ctx.schoolId));
};

/** Resolves "only students who also / do not appear in …" into id conditions. The inner read obeys the same rules. */
async function relatedConds(r: Resolved, related: BrainQuery['related']): Promise<Record<string, unknown>[]> {
  return Promise.all((related ?? []).map(async (rel) => {
    const local = r.dataset.links?.[rel.by];
    if (!local) throw new BrainQueryError(`${r.dataset.id} cannot be related by ${rel.by}. It has: ${Object.keys(r.dataset.links ?? {}).join(', ') || 'none'}.`);
    const inner = open(rel.dataset, r.scope);
    const path = inner.dataset.links?.[rel.by];
    if (!path) throw new BrainQueryError(`${rel.dataset} cannot be related by ${rel.by}.`);
    if (inner.rows === null) return rel.mode === 'in' ? { _id: null } : {};
    const metrics = rel.metrics ?? [];
    const parts = metrics.map((m) => ({ m, x: metricExprs(inner, m) }));
    const whereFields = metrics.flatMap((m) => [...(m.where ?? []).map((w) => w.field), ...(m.field ? [m.field] : [])])
      .flatMap((k) => (inner.fields[k] ? [{ f: inner.fields[k] }] : []));
    const rows = await inner.dataset.model.aggregate<{ _id: unknown }>([
      ...(await baseStages(inner, rel.filters ?? [], [])),
      ...lookupsFor(inner, whereFields),
      { $group: { _id: `$${path}`, ...Object.assign({}, ...parts.map((p) => p.x.group)) } },
      ...(parts.length ? [{ $addFields: Object.fromEntries(parts.map((p) => [`f_${p.m.name}`, p.x.final])) }] : []),
      ...havingMatch(rel.having, new Set(metrics.map((m) => m.name))),
      { $project: { _id: 1 } },
      { $limit: MAX_KEYS },
    ] as PipelineStage[]).option({ maxTimeMS: MAX_MS });
    const keys = castKeys(local, rows.filter((x) => x._id).map((x) => String(x._id)));
    return { [local]: { [rel.mode === 'in' ? '$in' : '$nin']: keys } };
  }));
}

function present(v: unknown, f?: Field): unknown {
  if (v === undefined || v === null || v === '') return null;
  if (v instanceof Date) {
    const day = v.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    return f?.type === 'datetime' ? `${day} ${v.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}` : day;
  }
  if (Array.isArray(v)) return v.slice(0, 15).map((x) => present(x)).join(', ');
  if (typeof v === 'object') return null;
  return typeof v === 'string' && v.length > 200 ? `${v.slice(0, 200)}…` : v;
}

const COLLATION = { locale: 'en', numericOrdering: true, strength: 2 } as const;

export async function runQuery(raw: unknown, scope: BrainScope): Promise<QueryResult> {
  const parsed = querySchema.safeParse(raw);
  if (!parsed.success) throw new BrainQueryError(parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  const q = parsed.data;
  const r = open(q.dataset, scope);
  const limit = Math.min(MAX_ROWS, Math.max(1, Math.round(q.limit ?? DEFAULT_ROWS)));
  const filters = q.filters ?? [];
  if (r.rows === null) return { dataset: q.dataset, total: 0, columns: [], rows: [], hint: 'No class or record is linked to this login.' };

  const base = await baseStages(r, filters, await relatedConds(r, q.related));
  const result = q.group_by?.length || q.metrics?.length ? await grouped(r, q, base, limit) : await listed(r, q, base, limit);
  if (!result.total) result.hint = await whyEmpty(r, filters);
  return result;
}

const ADDABLE = /^(?:amount|balance|paid|charged|discount|waived|fine|total)$/;
function columnTotals(columns: string[], rows: unknown[][], total: number, addable: (c: string) => boolean): { columnTotals?: Record<string, number> } {
  if (rows.length < 2 || rows.length < total) return {};
  const sums = columns.flatMap((c, i) => (addable(c) ? [[c, Math.round(rows.reduce((s, r) => s + (Number(r[i]) || 0), 0) * 100) / 100] as const] : []));
  return sums.length ? { columnTotals: Object.fromEntries(sums) } : {};
}

async function listed(r: Resolved, q: BrainQuery, base: PipelineStage[], limit: number): Promise<QueryResult> {
  const columns = [...new Set(q.fields?.length ? q.fields : r.dataset.show)].filter((k) => q.fields?.length || r.fields[k]);
  const cols = columns.map((key) => ({ key, f: fieldOf(r, key) }));
  const sorts = (q.sort ?? []).map((s) => ({ ...s, f: fieldOf(r, s.by) }));
  // Names are looked up after the limit unless the sort itself needs them.
  const early = lookupsFor(r, sorts);
  const done = new Set(sorts.flatMap(({ f }) => (f.join ? [f.join.link] : [])));
  const late = lookupsFor(r, cols.filter(({ f }) => f.join && !done.has(f.join.link)));
  const sortStage: PipelineStage[] = sorts.length
    ? [{ $addFields: Object.fromEntries(sorts.map((s, i) => [`_s${i}`, valueExpr(r, s.by, s.f)])) },
      { $sort: { ...Object.fromEntries(sorts.map((s, i) => [`_s${i}`, s.dir === 'desc' ? -1 : 1])), _id: 1 } as Record<string, 1 | -1> }]
    : r.dataset.sort ? [{ $sort: { ...r.dataset.sort, _id: 1 } }] : [];
  const [rows, count] = await Promise.all([
    r.dataset.model.aggregate<Record<string, unknown>>([
      ...base, ...early, ...sortStage, { $limit: limit }, ...late,
      { $project: { _id: 0, ...Object.fromEntries(cols.map(({ key, f }, i) => [`c${i}`, valueExpr(r, key, f)])) } },
    ]).collation(COLLATION).option({ maxTimeMS: MAX_MS }),
    r.dataset.model.aggregate<{ n: number }>([...base, { $count: 'n' }]).option({ maxTimeMS: MAX_MS }),
  ]);
  const perPerson = ['student', 'teacher', 'employee'].some((l) => { const p = r.dataset.links?.[l as LinkId]; return p && p !== '_id'; });
  const total = count[0]?.n ?? 0;
  const out = rows.map((row) => cols.map(({ f }, i) => present(row[`c${i}`], f)));
  return { dataset: q.dataset, total, countsRecords: perPerson, columns, rows: out, ...columnTotals(columns, out, total, (c) => ADDABLE.test(c)) };
}

async function grouped(r: Resolved, q: BrainQuery, base: PipelineStage[], limit: number): Promise<QueryResult> {
  const metrics: Metric[] = q.metrics?.length ? q.metrics : [{ name: 'count', op: 'count' }];
  const keys = (q.group_by ?? []).map((g) => groupKey(r, g));
  const parts = metrics.map((m) => ({ m, x: metricExprs(r, m) }));
  const metricNames = new Set(metrics.map((m) => m.name));

  // A label (a student's name) is grouped by the record it names and read afterwards.
  const labels = keys.filter((k) => k.labelOf);
  // fee rows carry the student's name themselves: group those by student too, so namesakes stay apart.
  const inlineStudent = keys.some((k) => k.key === 'student_name' && !k.field.join) && r.dataset.links?.student;
  const id: Record<string, unknown> = {};
  keys.forEach((k, i) => { id[`k${i}`] = k.labelOf ? `$${r.dataset.links![k.labelOf]!}` : k.expr; });
  if (inlineStudent) id.sid = `$${inlineStudent}`;

  const inside = [
    ...keys.filter((k) => !k.labelOf).map((k) => ({ f: k.field })),
    ...metrics.flatMap((m) => [...(m.where ?? []).map((w) => w.field), ...(m.field ? [m.field] : [])]).flatMap((k) => (r.fields[k] ? [{ f: r.fields[k] }] : [])),
  ];
  const labelLookups = labels.flatMap((k) => {
    const i = keys.indexOf(k);
    return [
      ...lookup(k.labelOf!, `_id.k${i}`, r.scope.ctx.schoolId),
      { $addFields: { [`g${i}`]: `$_j_${k.labelOf}.${k.field.join!.path}` } },
      { $project: { [`_j_${k.labelOf}`]: 0 } },
    ] as PipelineStage[];
  });
  const sortKey = (by: string): string => {
    if (metricNames.has(by)) return `f_${by}`;
    const i = keys.findIndex((k) => k.key === by || k.key.split(':')[0] === by);
    if (i < 0) throw new BrainQueryError(`sort uses "${by}"; sort by one of the group_by fields or metrics.`);
    return `g${i}`;
  };
  const sorts = q.sort?.length ? q.sort : keys.length ? [{ by: keys[0].key, dir: 'asc' as const }] : [];
  const sort = Object.fromEntries(sorts.map((s) => [sortKey(s.by), s.dir === 'desc' ? -1 : 1])) as Record<string, 1 | -1>;
  const sortsOnLabel = sorts.some((s) => labels.some((k) => k.key === s.by));

  const upToHaving: PipelineStage[] = [
    ...base,
    ...lookupsFor(r, inside),
    { $group: { _id: keys.length ? id : null, ...Object.assign({}, ...parts.map((p) => p.x.group)) } },
    { $addFields: {
      ...Object.fromEntries(parts.map((p) => [`f_${p.m.name}`, p.x.final])),
      ...Object.fromEntries(keys.flatMap((k, i) => (k.labelOf ? [] : [[`g${i}`, `$_id.k${i}`]]))),
    } },
    ...(havingMatch(q.having, metricNames) as PipelineStage[]),
  ];
  const sortStage: PipelineStage[] = Object.keys(sort).length ? [{ $sort: { ...sort, _id: 1 } }] : [];
  const [rows, count] = await Promise.all([
    r.dataset.model.aggregate<Record<string, unknown>>([
      ...upToHaving,
      ...(sortsOnLabel ? [...labelLookups, ...sortStage, { $limit: limit }] : [...sortStage, { $limit: limit }, ...labelLookups]),
    ]).collation(COLLATION).option({ maxTimeMS: MAX_MS }),
    r.dataset.model.aggregate<{ n: number }>([...upToHaving, { $count: 'n' }]).collation(COLLATION).option({ maxTimeMS: MAX_MS }),
  ]);
  const total = count[0]?.n ?? 0;
  const columns = [...keys.map((k) => k.key), ...metrics.map((m) => m.name)];
  const out = rows.map((row) => [...keys.map((k, i) => present(row[`g${i}`], k.field)), ...metrics.map((m) => present(row[`f_${m.name}`]))]);
  const adds = new Set(metrics.filter((m) => m.op === 'count' || m.op === 'sum').map((m) => m.name));
  return { dataset: q.dataset, total, ...(keys.length || !total ? {} : { figuresOnly: true }), columns, rows: out, ...columnTotals(columns, out, total, (c) => adds.has(c)) };
}

// ── "Nothing found" help ─────────────────────────────────────────────────────

function closeness(a: string, b: string): number {
  const grams = (s: string) => { const x = `  ${s.toLowerCase()} `; return new Set(Array.from({ length: x.length - 1 }, (_, i) => x.slice(i, i + 2))); };
  const A = grams(a); const B = grams(b);
  let hit = 0;
  for (const g of A) if (B.has(g)) hit += 1;
  return (2 * hit) / (A.size + B.size);
}

/** When a text filter matched nothing, the closest real values this person may see. */
async function whyEmpty(r: Resolved, filters: Filter[]): Promise<string> {
  const suspects = filters.filter((flt) => ['eq', 'in', 'contains'].includes(flt.op) && ['name', 'text', 'class', 'section', 'list'].includes(r.fields[flt.field]?.type));
  const notes = await Promise.all(suspects.slice(0, 3).map(async (flt) => {
    const f = r.fields[flt.field];
    const alone = await baseStages(r, [flt], []);
    const [hit] = await r.dataset.model.aggregate([...alone, { $limit: 1 }, { $project: { _id: 1 } }]).option({ maxTimeMS: MAX_MS });
    if (hit) return null;
    const values = await r.dataset.model.aggregate<{ _id: unknown }>([
      ...(await baseStages(r, [], [])), ...lookupsFor(r, [{ f }]), { $group: { _id: valueExpr(r, flt.field, f) } }, { $limit: 3000 },
    ]).option({ maxTimeMS: MAX_MS });
    const wanted = String(Array.isArray(flt.value) ? flt.value[0] : flt.value);
    const all = [...new Set(values.flatMap((v) => (Array.isArray(v._id) ? v._id : [v._id])).filter((v) => v !== null && v !== undefined && v !== '').map(String))];
    if (!all.length) return `there are no ${r.dataset.topic} here at all`;
    const near = f.type === 'name'
      ? all.map((v) => ({ v, s: Math.max(closeness(wanted, v), ...v.split(/\s+/).map((w) => closeness(wanted.split(/\s+/)[0], w) * 0.9)) })).filter((x) => x.s >= 0.45).sort((a, b) => b.s - a.s).slice(0, 5).map((x) => x.v)
      : all.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).slice(0, 20);
    return near.length ? `no ${flt.field} matches "${wanted}"; ${f.type === 'name' ? 'closest' : 'existing values'}: ${near.join(', ')}` : `no ${flt.field} is close to "${wanted}"`;
  }));
  const said = notes.filter(Boolean);
  return said.length ? `Nothing found: ${said.join('. ')}.` : 'Nothing matched all the filters together.';
}

