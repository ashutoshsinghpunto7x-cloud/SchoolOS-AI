import { createHash } from 'crypto';
import { ZodError, type SafeParseReturnType, type ZodIssue } from 'zod';
import { classifyAction, extractActionParams, UNSUPPORTED_ACTION, ActionDefinition, ActionPreview } from './action-registry';
import { classesNamed, leavesSomeoneOut, saysNotTo } from './action-wording';
import { AssistantConfirm } from './assistant-confirm.model';
import { readSlots } from './nlu/slots';
import { readTime } from './action-local-params';
import { attendanceRepository } from '../attendance/attendance.repository';
import { meetingAction } from './actions/meeting.action';
import { timetableMoveAction } from './actions/timetable-move.action';
import { assignTimetablePeriodAction } from './actions/timetable-assign.action';
import {
  reviewLeaveAction,
  createEventAction,
  markTeacherAbsentAction,
  sendNoticeAction,
  sendWhatsAppBroadcastAction,
  callParentsBroadcastAction,
} from './actions/office.actions';
import { reviewPurchaseAction, reviewExpenseAction, reviewMockTestAction, reviewChangeRequestAction } from './actions/approvals.actions';
import { assignSubstituteAction, editEventAction, feeReminderAction } from './actions/operations.actions';
import { reviewCandidateAction, assignReceptionTaskAction, markStudentExcusedAction } from './actions/people.actions';
import { sendStaffMessageAction } from './actions/staff-message.action';
import { remindUnmarkedAttendanceAction } from './actions/attendance-remind.action';
import { previewActionSchema, executeActionSchema } from './principal-assistant.action.validation';
import { aiBudget } from '../ai/ai-budget';
import { AuthContext } from '../../lib/auth-context';
import { hasPermission } from '../../lib/permissions';
import { AppError, ForbiddenError, ValidationError } from '../../middlewares/errorHandler';
import { auditService } from '../audit/audit.service';
import { logger } from '../../lib/logger';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ZodSafe = SafeParseReturnType<any, any>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const actionRegistry: import('./action-registry').ActionDefinition<any, any, any>[] = [
  meetingAction, timetableMoveAction, assignTimetablePeriodAction, reviewLeaveAction, createEventAction, markTeacherAbsentAction, sendNoticeAction,
  sendWhatsAppBroadcastAction, callParentsBroadcastAction,
  reviewPurchaseAction, reviewExpenseAction, reviewMockTestAction, reviewChangeRequestAction,
  assignSubstituteAction, editEventAction, feeReminderAction,
  reviewCandidateAction, assignReceptionTaskAction, markStudentExcusedAction, sendStaffMessageAction,
  remindUnmarkedAttendanceAction,
];

/** The checker's own wording ("String must contain at least 1 character(s)") in plain words; ours is kept. */
function plainIssue(issue: ZodIssue): string {
  if (issue.code === 'too_small') return issue.type === 'string' ? 'it cannot be empty.' : `it must be ${issue.minimum} or more.`;
  if (issue.code === 'too_big') return issue.type === 'string' ? `it is too long (${issue.maximum} letters at most).` : `it must be ${issue.maximum} or less.`;
  if (issue.code === 'invalid_enum_value') return 'choose one of the options.';
  if (issue.code === 'invalid_type') return 'this value cannot be used here.';
  return issue.message;
}

/** A wrong value in an edited field is told in words, not as "fromPeriod: Expected number, received nan". */
function checkParams(action: { paramsSchema: { safeParse: (v: unknown) => ZodSafe } }, raw: unknown) {
  const result = action.paramsSchema.safeParse(raw);
  if (result.success) return result.data;
  const issue = result.error.errors[0];
  const { path } = issue;
  const message = plainIssue(issue);
  const field = path.filter((x) => typeof x === 'string').join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  throw new ValidationError(field ? `Please check the ${field}: ${message}` : message);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyAction = ActionDefinition<any, any, any>;

/** The card, with a fingerprint of everything the person decides on. */
async function cardFor(action: AnyAction, ctx: AuthContext, params: unknown): Promise<ActionPreview> {
  const preview = action.describePreview(await action.buildPreview(ctx, params), params);
  const shown = [action.id, preview.title, preview.target ?? '', ...preview.fields.filter((f) => !f.live).map((f) => [f.key, f.value])];
  return { ...preview, stamp: createHash('sha256').update(JSON.stringify(shown)).digest('hex').slice(0, 24) };
}

/** Yes/no decisions read "don't approve" as a no; everything else must simply not be done. */
const DECIDES = new Set(['REVIEW_LEAVE_REQUEST', 'REVIEW_PURCHASE_REQUEST', 'REVIEW_EXPENSE', 'REVIEW_MOCK_TEST', 'REVIEW_STUDENT_CHANGE_REQUEST', 'REVIEW_CANDIDATE']);
const TO_MANY = new Set(['SEND_NOTICE', 'SEND_WHATSAPP_BROADCAST', 'CALL_PARENTS_BROADCAST', 'SEND_FEE_REMINDER', 'REMIND_UNMARKED_ATTENDANCE']);

/** Things the request said that the card cannot show by itself. */
function extraNotes(action: AnyAction, message: string, params: Record<string, unknown>): string[] {
  const notes: string[] = [];
  if (TO_MANY.has(action.id) && params.className) {
    const named = classesNamed(message);
    const here = `${String(params.className)}${String(params.section ?? '')}`.toUpperCase();
    const others = named.filter((c) => c.toUpperCase() !== here);
    if (named.length > 1 && others.length) notes.push(`This card is only for Class ${here}. Ask me again for Class ${others.join(', ')}.`);
  }
  if (action.id === 'CREATE_EVENT' || action.id === 'SCHEDULE_STAFF_MEETING') {
    const standard = action.paramsSchema.parse({}) as Record<string, unknown>;
    if (params.date === standard.date && !readSlots(message, attendanceRepository.todayString()).date) {
      notes.push(`I couldn't read a date in your message, so this says ${String(params.date)}. Please check it.`);
    }
    if (action.id === 'SCHEDULE_STAFF_MEETING' && params.startTime === standard.startTime && !readTime(message)) {
      notes.push(`I couldn't read a time in your message, so this says ${String(params.startTime)}. Please check it.`);
    }
  }
  return notes;
}

/** How long a first try may still be running before we stop saying "wait". */
const STILL_RUNNING_MS = 2 * 60 * 1000;

/** Does the work once per card, however often Confirm arrives. */
async function onlyOnce(ctx: AuthContext, requestId: string | undefined, work: () => Promise<ActionExecuteResult>, actionId: string): Promise<ActionExecuteResult> {
  if (!requestId) return work();
  const _id = `${ctx.schoolId}:${ctx.userId}:${requestId}`;
  const mine = await AssistantConfirm.create({ _id, schoolId: ctx.schoolId, status: 'running', startedAt: new Date() }).then(() => true, async (err: { code?: number }) => {
    if (err.code !== 11000) throw err;
    // Only a try that is known to have failed may be made again.
    return !!(await AssistantConfirm.findOneAndUpdate({ _id, status: 'failed' }, { $set: { status: 'running', startedAt: new Date() } }));
  });
  if (!mine) {
    const first = await AssistantConfirm.findById(_id).lean();
    if (first?.status === 'done') return { actionId, summary: first.summary ?? 'Done.', notifiedCount: first.notifiedCount };
    const waiting = !!first && Date.now() - first.startedAt.getTime() < STILL_RUNNING_MS;
    throw new AppError(waiting
      ? 'This is already being saved. Please wait a moment.'
      : "I can't tell whether this was saved. Please look at its screen, and ask me again if it is not there.", 409, 'CARD_IN_PROGRESS');
  }
  try {
    const result = await work();
    // The change is made; failing to note it down must not be reported as a failure.
    await AssistantConfirm.updateOne({ _id }, { $set: { status: 'done', summary: result.summary, notifiedCount: result.notifiedCount } })
      .catch((err: Error) => logger.warn('[PrincipalAssistantAction] Could not note a finished card', { err: err.message }));
    return result;
  } catch (err) {
    await AssistantConfirm.updateOne({ _id }, { $set: { status: 'failed' } }).catch(() => undefined);
    throw err;
  }
}

function findAction(actionId: string) {
  const action = actionRegistry.find((a) => a.id === actionId);
  if (!action) throw new ValidationError(`Unknown action id: ${actionId}`);
  return action;
}

export interface ActionPreviewResult {
  actionId: string;
  params: Record<string, unknown>;
  preview: ActionPreview;
}

export interface ActionExecuteResult {
  actionId: string;
  summary: string;
  notifiedCount?: number;
}

export const principalAssistantActionService = {
  /**
   * Returns null when the message doesn't match any registered action — the
   * caller (principal-assistant.service.ts) then falls back to the read-only
   * Q&A intent flow. Never mutates.
   */
  /** Id + description of every registered action, for the unified message router. */
  listActions(role?: string): { id: string; description: string }[] {
    const visible = role
      ? actionRegistry.filter((a) => hasPermission(role as Parameters<typeof hasPermission>[0], a.requiredPermission))
      : actionRegistry;
    return visible.map((a) => ({ id: a.id, description: a.description }));
  },

  async previewFromMessage(message: string, ctx: AuthContext): Promise<ActionPreviewResult | null> {
    const { actionId } = await classifyAction(message, actionRegistry, ctx.schoolId);

    if (actionId === UNSUPPORTED_ACTION) return null;

    return principalAssistantActionService.previewForAction(actionId, message, ctx);
  },

  /** Same as previewFromMessage, but the action was already chosen by the unified router. Never mutates. */
  async previewForAction(actionId: string, message: string, ctx: AuthContext): Promise<ActionPreviewResult> {
    const action = findAction(actionId);

    if (!hasPermission(ctx.role as Parameters<typeof hasPermission>[0], action.requiredPermission)) {
      throw new ForbiddenError(`Required permission: ${action.requiredPermission}`);
    }

    if (!DECIDES.has(action.id) && saysNotTo(message)) {
      throw new ValidationError("All right, I won't. Nothing has been sent or changed.");
    }
    if (TO_MANY.has(action.id) && leavesSomeoneOut(message)) {
      throw new ValidationError("I can't leave some people out of a message, so I haven't prepared anything. Tell me each class that should get it, one at a time.");
    }

    const { params } = await extractActionParams(message, action, ctx.schoolId);

    const card = await cardFor(action, ctx, params);
    const extra = extraNotes(action, message, params as Record<string, unknown>);
    const preview = extra.length ? { ...card, warnings: [...(card.warnings ?? []), ...extra] } : card;

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'ai_action.previewed',
      resource: 'principal-assistant-action',
      resourceId: action.id,
      details: { params },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });

    return { actionId: action.id, params: params as Record<string, unknown>, preview };
  },

  /** Re-runs buildPreview after the Principal edits a field — still never mutates. */
  async preview(rawInput: unknown, ctx: AuthContext): Promise<ActionPreviewResult> {
    const input = previewActionSchema.parse(rawInput);

    if ('message' in input) {
      const result = await aiBudget.run(ctx.schoolId, () => principalAssistantActionService.previewFromMessage(input.message, ctx));
      if (!result) {
        throw new AppError(
          "That doesn't match anything I can do yet. Try rephrasing, or ask a question instead.",
          422,
          'ACTION_UNSUPPORTED',
        );
      }
      return result;
    }

    const action = findAction(input.actionId);

    if (!hasPermission(ctx.role as Parameters<typeof hasPermission>[0], action.requiredPermission)) {
      throw new ForbiddenError(`Required permission: ${action.requiredPermission}`);
    }

    const params = checkParams(action, input.params);
    const preview = await cardFor(action, ctx, params);

    return { actionId: action.id, params: params as Record<string, unknown>, preview };
  },

  async execute(rawInput: unknown, ctx: AuthContext): Promise<ActionExecuteResult> {
    const input = executeActionSchema.parse(rawInput);
    const action = findAction(input.actionId);

    if (!hasPermission(ctx.role as Parameters<typeof hasPermission>[0], action.requiredPermission)) {
      throw new ForbiddenError(`Required permission: ${action.requiredPermission}`);
    }

    // Never trust the client's params as-is — re-validate against the same
    // schema used for preview, even if this call never went through /preview.
    const params = checkParams(action, input.params);

    try {
      return await onlyOnce(ctx, input.requestId, async () => {
        // The same checks as the card, on the records as they are now.
        const card = await cardFor(action, ctx, params);
        if (input.stamp && card.stamp !== input.stamp) {
          throw new AppError('This has changed since the card was shown, so nothing was saved. Please check it again.', 409, 'CARD_CHANGED');
        }
        if (card.blocked) throw new ValidationError(card.blocked);

        const { summary, notifiedCount } = action.describeResult(await action.execute(ctx, params));
        auditService.log({
          userId: ctx.userId,
          userDisplayName: ctx.displayName,
          action: 'ai_action.executed',
          resource: 'principal-assistant-action',
          resourceId: action.id,
          details: { params, summary },
          ip: ctx.ip,
          schoolId: ctx.schoolId,
        });
        return { actionId: action.id, summary, notifiedCount };
      }, action.id);
    } catch (thrown) {
      // A rule of the screen behind this card, told in its own words instead of as raw JSON.
      const err = thrown instanceof ZodError ? new ValidationError(thrown.errors[0]?.message ?? 'Please check the details.') : thrown;
      logger.error('[PrincipalAssistantAction] Execute failed', { actionId: action.id, schoolId: ctx.schoolId, err });
      auditService.log({
        userId: ctx.userId,
        userDisplayName: ctx.displayName,
        action: 'ai_action.failed',
        resource: 'principal-assistant-action',
        resourceId: action.id,
        details: { params, error: (err as Error).message },
        ip: ctx.ip,
        schoolId: ctx.schoolId,
      });
      throw err;
    }
  },
};
