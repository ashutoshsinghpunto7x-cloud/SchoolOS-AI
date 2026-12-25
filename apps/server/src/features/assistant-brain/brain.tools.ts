import type { LLMTool } from '../ai/providers/llm/llm-provider.interface';
import type { AuthContext } from '../../lib/auth-context';
import { logger } from '../../lib/logger';
import type { IntentDefinition } from '../principal-assistant/intent-router';
import { attendanceIntents } from '../principal-assistant/principal-assistant.intents';
import { feeIntents } from '../principal-assistant/fees.intents';
import { admissionsIntents } from '../principal-assistant/admissions.intents';
import { peopleIntents } from '../principal-assistant/people.intents';
import { isIntentAllowed } from '../principal-assistant/intent-access';
import { compactJson } from '../principal-assistant/principal-assistant.prompts';
import { buildMorningBriefing } from '../principal-assistant/briefing.data';
import { principalAssistantActionService, ActionPreviewResult } from '../principal-assistant/principal-assistant.action.service';
import { datasetsFor, closedTopics, LINK_MODELS } from './brain.catalog';
import { BrainQueryError, QueryResult, runQuery } from './brain.query';
import { calculate } from './brain.calc';
import { howToFor, screensFor } from './brain.screens';
import type { BrainScope } from './brain.scope';
import type { DeclineReason } from './brain.guard';

// ── What the brain can do ────────────────────────────────────────────────────
// Everything here reads or prepares; nothing changes a record. The model asks for
// a tool by name, this file checks the request against the person's scope and does it.

/** Ready-made school-wide reports worth offering besides query_data: they join several modules or use a house formula. */
const REPORT_IDS = [
  'DAILY_BRIEFING', 'ATTENTION_ALERTS', 'FEE_SUMMARY', 'FEE_TREND', 'ATTENDANCE_TREND', 'RESULTS_ANALYSIS', 'SYLLABUS_PROGRESS', 'PLAN_COMPLIANCE', 'TEACHER_PROFILE',
  'EXAMS_MISSING_MARKS', 'PENDING_TEST_APPROVALS', 'PAYROLL_SUMMARY', 'EXPENSE_SUMMARY', 'STOCK_AND_ASSETS', 'OPEN_MAINTENANCE', 'PENDING_PURCHASES_EXPENSES',
  'SUBSTITUTIONS_TODAY', 'BIRTHDAYS_TODAY', 'HOMEWORK_STATUS', 'ADMISSION_STATUS', 'ACCOUNT_LOGS',
];
const INTENTS: IntentDefinition<AuthContext, unknown>[] = [...attendanceIntents, ...feeIntents, ...admissionsIntents, ...peopleIntents];
const reportsFor = (role: string) => INTENTS.filter((i) => REPORT_IDS.includes(i.id) && isIntentAllowed(i.id, role));

const isLeadership = (role: string) => role === 'admin' || role === 'principal' || role === 'incharge';
/** Actions run through /principal-assistant/action/execute, which only leadership can reach. */
const actionsFor = (role: string) => (isLeadership(role) ? principalAssistantActionService.listActions(role) : []);

export type Final =
  | { kind: 'decline'; reason: DeclineReason }
  | { kind: 'ask'; question: string; options: string[] }
  | { kind: 'open'; path: string; label: string }
  | { kind: 'action'; result: ActionPreviewResult };

export interface ToolOutcome {
  /** What the model reads back. */
  text: string;
  /** Ends the turn. */
  final?: Final;
  /** Counts as a source of facts for the answer check. */
  facts?: boolean;
  query?: QueryResult;
  /** Topic of what was read or refused, for the audit log. */
  touched?: string;
  refused?: boolean;
}

const str = (description: string) => ({ type: 'string', description });
const obj = (properties: Record<string, unknown>, required: string[]) => ({ type: 'object', properties, required });

const filterSchema = obj({
  field: str('field name'),
  op: { type: 'string', enum: ['eq', 'ne', 'in', 'not_in', 'contains', 'gt', 'gte', 'lt', 'lte', 'between', 'exists'] },
  value: { description: 'value, or a list for in / not_in / between. Dates YYYY-MM-DD. Class like "6" or "6A".', anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'number' }] } }] },
}, ['field', 'op', 'value']);
const filters = (description: string) => ({ type: 'array', description, items: filterSchema });
const metrics = {
  type: 'array',
  description: 'figures to work out per group (or overall when group_by is empty)',
  items: obj({
    name: str('short name, letters and _'),
    op: { type: 'string', enum: ['count', 'count_distinct', 'sum', 'avg', 'min', 'max', 'percent'], description: 'percent = share of rows matching where' },
    field: str('field to sum/avg/min/max; for count_distinct a field, or "student" / "teacher" / "employee"'),
    where: filters('count or sum only rows matching these'),
  }, ['name', 'op']),
};
const having = { type: 'array', description: 'keep only groups whose metric passes', items: obj({ metric: str('metric name'), op: { type: 'string', enum: ['eq', 'ne', 'gt', 'gte', 'lt', 'lte'] }, value: { type: 'number' } }, ['metric', 'op', 'value']) };

export function toolsFor(scope: BrainScope): LLMTool[] {
  const { role } = scope;
  const datasets = datasetsFor(role).map((d) => d.id);
  const reports = reportsFor(role);
  const actions = actionsFor(role);
  const tools: LLMTool[] = [
    {
      name: 'query_data',
      description: 'Read school records: list, count, total, average, rank, compare or cross-check. Returns columns, rows and total (all matches, before the limit). Call it several times for several facts.',
      parameters: obj({
        dataset: { type: 'string', enum: datasets },
        filters: filters('all must match'),
        related: {
          type: 'array',
          description: 'keep only records that do (in) or do not (not_in) appear in another dataset, e.g. students not_in fee_dues with unpaid = yes; teachers not_in timetable for a period',
          items: obj({
            by: { type: 'string', enum: Object.keys(LINK_MODELS) }, mode: { type: 'string', enum: ['in', 'not_in'] }, dataset: { type: 'string', enum: datasets },
            filters: filters('conditions in that dataset'), metrics, having,
          }, ['by', 'mode', 'dataset']),
        },
        group_by: { type: 'array', items: { type: 'string' }, description: 'fields to group by; add :day, :month or :year to a date, e.g. payment_date:month' },
        metrics, having,
        sort: { type: 'array', items: obj({ by: str('field, or metric name when grouped'), dir: { type: 'string', enum: ['asc', 'desc'] } }, ['by', 'dir']) },
        fields: { type: 'array', items: { type: 'string' }, description: 'columns to return when not grouped' },
        limit: { type: 'number', description: 'max rows, default 25, up to 100' },
      }, ['dataset']),
    },
    {
      name: 'calculate',
      description: 'Arithmetic on numbers already looked up. Use for every difference, total, share or average you state that a lookup did not return.',
      parameters: obj({ expression: str('e.g. (338800-341200)/341200*100') }, ['expression']),
    },
    { name: 'software_help', description: 'How to do something in SchoolOS or where a screen is. Returns the screens and how-to notes this person has.', parameters: obj({ topic: str('what they want to do') }, ['topic']) },
    {
      name: 'open_screen',
      description: 'Open a screen, ONLY when the person asks to open, go to or see a page.',
      parameters: obj({ screen: { type: 'string', enum: screensFor(role).map((s) => s.id) } }, ['screen']),
    },
    {
      name: 'ask_user',
      description: 'Ask one short question when the answer truly depends on a choice only they can make, e.g. two people with the same name. Never for something you can look up or reasonably assume.',
      parameters: obj({ question: str('in their language'), options: { type: 'array', items: { type: 'string' }, description: '2 to 5 short answers they can tap' } }, ['question']),
    },
    {
      name: 'reply_without_lookup',
      description: 'Only for: rewording, translating or explaining your last answer, or drafting a school notice, message or letter. Never for facts, figures or general knowledge.',
      parameters: obj({ why: { type: 'string', enum: ['reword_last_answer', 'draft_school_text'] } }, ['why']),
    },
    {
      name: 'decline',
      description: 'Refuse. off_topic = not about this school (general knowledge, homework help, news, jokes, coding, personal advice). about_software_company = who made or owns the software, its price, technology or AI. not_permitted = this login has no dataset for it. cannot_change = asks to add, edit or delete a record.',
      parameters: obj({ reason: { type: 'string', enum: ['off_topic', 'about_software_company', 'not_permitted', 'cannot_change'] } }, ['reason']),
    },
  ];
  if (reports.length) {
    tools.push({
      name: 'school_report',
      description: `Ready-made school reports. Prefer query_data for anything specific.\n${reports.map((r) => `${r.id}: ${r.description.split(/ [—-] "/)[0].slice(0, 150)}`).join('\n')}`,
      parameters: obj({ report: { type: 'string', enum: reports.map((r) => r.id) }, question: str('the full standalone question, with any class, name or period') }, ['report', 'question']),
    });
  }
  if (actions.length) {
    tools.push({
      name: 'prepare_action',
      description: `Prepare a change for the person to check and approve. Nothing happens until they approve.\n${actions.map((a) => `${a.id}: ${a.description.slice(0, 130)}`).join('\n')}`,
      parameters: obj({ action: { type: 'string', enum: actions.map((a) => a.id) }, request: str('the full standalone request, with names, dates and wording') }, ['action', 'request']),
    });
  }
  return tools;
}

const MAX_RESULT = 7_000;
const cut = (s: string) => (s.length > MAX_RESULT ? `${s.slice(0, MAX_RESULT)}…(cut: ask for fewer rows)` : s);

export async function runTool(name: string, rawArgs: string, scope: BrainScope): Promise<ToolOutcome> {
  let args: Record<string, unknown>;
  try {
    args = JSON.parse(rawArgs || '{}') as Record<string, unknown>;
  } catch {
    return { text: 'Error: the arguments were not valid JSON. Try again.' };
  }
  const { ctx, role } = scope;
  try {
    switch (name) {
      case 'query_data': {
        const query = await runQuery(args, scope);
        return {
          facts: true, query, touched: query.dataset,
          text: cut(JSON.stringify({ ...(query.figuresOnly ? {} : { total: query.total, shown: query.rows.length }), ...(query.countsRecords ? { total_counts: 'records; one person can appear several times' } : {}), columns: query.columns, rows: query.rows, ...(query.columnTotals ? { sum_of_all_rows: query.columnTotals } : {}), ...(query.hint ? { note: query.hint } : {}) })),
        };
      }
      case 'school_report': {
        const report = reportsFor(role).find((r) => r.id === args.report);
        if (!report) return { text: 'Error: that report is not available to this login.', refused: true, touched: String(args.report).slice(0, 60) };
        const data = report.id === 'DAILY_BRIEFING' ? await buildMorningBriefing(ctx) : await report.fetchData(ctx, String(args.question ?? ''));
        return { facts: true, touched: report.id, text: cut(typeof data === 'string' ? data : compactJson(data)) };
      }
      case 'calculate': {
        const expression = String(args.expression ?? '');
        return { facts: true, text: `${expression} = ${calculate(expression)}` };
      }
      case 'software_help':
        return {
          facts: true,
          text: cut(JSON.stringify({
            screens: screensFor(role).map((s) => `${s.label}: ${s.hint}`),
            ...(howToFor(role).length ? { how_to: howToFor(role).map((h) => `${h.q} ${h.a}`) } : {}),
            note: 'Describe only what is listed here. If the exact steps are not listed, name the screen and stop.',
          })),
        };
      case 'open_screen': {
        const screen = screensFor(role).find((s) => s.id === args.screen);
        return screen ? { text: 'Opening.', final: { kind: 'open', path: screen.path, label: screen.label } } : { text: 'Error: no such screen for this login.' };
      }
      case 'ask_user': {
        const question = String(args.question ?? '').trim();
        if (!question) return { text: 'Error: the question was empty.' };
        const options = Array.isArray(args.options) ? args.options.map((o) => String(o).slice(0, 80)).filter(Boolean).slice(0, 5) : [];
        return { text: 'Asked.', final: { kind: 'ask', question, options } };
      }
      case 'prepare_action': {
        const action = actionsFor(role).find((a) => a.id === args.action);
        if (!action) return { text: 'Error: that action is not available to this login.', refused: true, touched: String(args.action).slice(0, 60) };
        return { text: 'Prepared.', touched: action.id, final: { kind: 'action', result: await principalAssistantActionService.previewForAction(action.id, String(args.request ?? ''), ctx) } };
      }
      case 'reply_without_lookup':
        return { text: args.why === 'draft_school_text' ? 'Write the text now. Leave a blank like ____ for any date, name or figure you were not given.' : 'Reword your last answer now. Keep every figure and name exactly as it was.' };
      case 'decline': {
        const reason = (['off_topic', 'about_software_company', 'not_permitted', 'cannot_change'] as const).find((r) => r === args.reason) ?? 'off_topic';
        return { text: 'Declined.', final: { kind: 'decline', reason }, refused: reason === 'not_permitted' };
      }
      default:
        return { text: `Error: there is no tool called ${name.slice(0, 40)}.` };
    }
  } catch (err) {
    if (err instanceof BrainQueryError) {
      const refused = /not available to this login/.test(err.message);
      return { text: `Error: ${err.message}`, refused, touched: refused ? String(args.dataset).slice(0, 60) : undefined };
    }
    logger.warn('[AssistantBrain] Tool failed', { schoolId: ctx.schoolId, tool: name, err: (err as Error).message });
    return { text: name === 'calculate' ? `Error: ${(err as Error).message}` : 'Error: that lookup did not work just now. Try a simpler one.' };
  }
}

/** One line for the prompt: what this login cannot see. */
export const closedLine = (scope: BrainScope): string => closedTopics(scope.role).join(', ');
