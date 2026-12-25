import { z } from 'zod';
import { ActionDefinition, ActionPreview, ActionResultSummary, cardNotes } from '../action-registry';
import { choose, Choice } from '../action-choice';
import { pickField, wordField } from '../action-fields';
import { AuthContext } from '../../../lib/auth-context';
import { PERMISSIONS } from '../../../lib/permissions';
import { ValidationError } from '../../../middlewares/errorHandler';
import { PurchaseRequest } from '../../purchases/purchase-request.model';
import { purchaseService } from '../../purchases/purchase.service';
import { ExpenseRecord } from '../../expenses/expense.model';
import { expenseService } from '../../expenses/expense.service';
import { MockTest } from '../../mock-tests/mock-test.model';
import { mockTestService } from '../../mock-tests/mock-test.service';
import { StudentChangeRequest } from '../../student-change-requests/student-change-request.model';
import { studentChangeRequestService } from '../../student-change-requests/student-change-request.service';

// ── Approve / reject actions for items the assistant already lists ────────────
// All four follow the leave-review pattern in office.actions.ts: the preview
// resolves exactly ONE pending item (or offers the ones it could be), and
// execute re-resolves it and calls the real feature service, so every
// existing rule and audit entry of that service still applies.

interface Candidate { id: string; label: string; also?: string; hint?: string; details: { key: string; label: string; value: string }[] }

const reviewSchema = z.object({
  query: z.string().trim().max(120).default(''),
  decision: wordField(['', 'approve', 'reject'], ''),
  note: z.string().trim().max(500).default(''),
  pick: pickField,
});
type ReviewParams = z.infer<typeof reviewSchema>;

const PARAMS_SHAPE = (what: string, queryHelp: string) => `
Fields:
- query (string): ${queryHelp}. Empty string if not stated.
- decision ("approve" | "reject"): "approve" only if the Principal said approve/accept/sanction/pass; "reject" if they said reject/decline/refuse; null if they said neither.
- note (string): the reason for a rejection, else empty. (${what})`.trim();

function makeReviewAction(cfg: {
  id: string;
  title: string; // "purchase request"
  description: string;
  queryHelp: string;
  canReject: boolean;
  /** Everything of this kind that is waiting. */
  pending: (ctx: AuthContext) => Promise<Candidate[]>;
  approve: (ctx: AuthContext, id: string) => Promise<void>;
  reject?: (ctx: AuthContext, id: string, note: string) => Promise<void>;
}): ActionDefinition<ReviewParams, Choice<Candidate>, { summary: string }> {
  const find = async (ctx: AuthContext, p: ReviewParams) => choose(await cfg.pending(ctx), {
    typed: p.query, pick: p.pick, id: (c) => c.id, name: (c) => c.label, also: (c) => c.also ?? '',
    label: (c) => (c.hint ? `${c.label} (${c.hint})` : c.label), offerAll: true,
    ask: `Tell me which ${cfg.title} (${cfg.queryHelp}).`, none: `No pending ${cfg.title} found for "${p.query}".`,
  });
  const stops = (c: Choice<Candidate>, p: ReviewParams) => [
    c.problem,
    !p.decision && `Choose whether to approve${cfg.canReject ? ' or reject' : ''} it.`,
    p.decision === 'reject' && !cfg.canReject && `Rejecting a ${cfg.title} is not supported here. Please use the normal screen.`,
  ];
  return {
    id: cfg.id,
    description: cfg.description,
    requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
    paramsSchema: reviewSchema,
    paramsShapeDescription: PARAMS_SHAPE(cfg.title, cfg.queryHelp),
    buildPreview: find,
    describePreview(choice, params): ActionPreview {
      const { one, field } = choice;
      return {
        title: `${params.decision === 'approve' ? 'Approve' : params.decision === 'reject' ? 'Reject' : 'Decide on'} ${cfg.title}`,
        target: one?.id,
        fields: [
          ...(field ? [field] : []),
          { key: 'query', label: field ? 'You asked for' : 'Which one', value: one?.label ?? params.query, type: 'text', editable: true },
          { key: 'decision', label: 'Decision', value: params.decision, type: 'choice', editable: true,
            options: [{ value: 'approve', label: 'Approve' }, ...(cfg.canReject ? [{ value: 'reject', label: 'Reject' }] : [])] },
          ...(one ? one.details.map((d) => ({ key: d.key, label: d.label, value: d.value, type: 'text' as const, editable: false })) : []),
          ...(params.decision === 'reject' && cfg.canReject
            ? [{ key: 'note', label: 'Reason', value: params.note, type: 'textarea' as const, editable: true }] : []),
        ],
        ...cardNotes(stops(choice, params)),
      };
    },
    async execute(ctx, params) {
      const choice = await find(ctx, params);
      const problem = stops(choice, params).find(Boolean);
      if (problem || !choice.one) throw new ValidationError(problem || `No pending ${cfg.title} found.`);
      const { id, label } = choice.one;
      if (params.decision === 'reject') await cfg.reject!(ctx, id, params.note);
      else await cfg.approve(ctx, id);
      return { summary: `${cfg.title[0].toUpperCase()}${cfg.title.slice(1)} "${label}" ${params.decision === 'approve' ? 'approved' : 'rejected'}.` };
    },
    describeResult: (r): ActionResultSummary => ({ summary: r.summary }),
  };
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

// ── Purchase requests ────────────────────────────────────────────────────────
export const reviewPurchaseAction = makeReviewAction({
  id: 'REVIEW_PURCHASE_REQUEST',
  title: 'purchase request',
  description: 'Approve or reject a pending PURCHASE request — "approve purchase request PR-0012", "reject the projector purchase", "stationery wali purchase approve karo".',
  queryHelp: 'the request number (like PR-0012), who raised it, or an item / category word',
  canReject: true,
  async pending(ctx) {
    const rows = await PurchaseRequest.find({
      schoolId: ctx.schoolId, isDeleted: false, status: 'pending',
    }).sort({ createdAt: -1 }).limit(200).lean<{ _id: unknown; requestNo: string; raisedByName: string; category: string; items: { name: string; quantity: number; estimatedCost?: number }[] }[]>();
    return rows.map((r) => ({
      id: String(r._id), label: r.requestNo, hint: `${r.items[0]?.name ?? r.category}, ${r.raisedByName}`,
      also: `${r.raisedByName} ${r.category} ${r.items.map((i) => i.name).join(' ')}`,
      details: [
        { key: 'by', label: 'Raised by', value: r.raisedByName },
        { key: 'items', label: 'Items', value: r.items.map((i) => `${i.quantity} × ${i.name}`).join(', ') },
        { key: 'total', label: 'Estimated total', value: inr(r.items.reduce((s, i) => s + (i.estimatedCost ?? 0) * i.quantity, 0)) },
      ],
    }));
  },
  async approve(ctx, id) { await purchaseService.decideRequest(id, 'approved', {}, ctx); },
  async reject(ctx, id, note) { await purchaseService.decideRequest(id, 'rejected', { rejectionReason: note || undefined }, ctx); },
});

// ── Expenses (the system only has pending → approved) ────────────────────────
export const reviewExpenseAction = makeReviewAction({
  id: 'REVIEW_EXPENSE',
  title: 'expense',
  description: 'Approve a pending EXPENSE entry — "approve the electricity bill expense", "fuel expense approve karo". (Expenses can only be approved, not rejected.)',
  queryHelp: 'the expense title or category word',
  canReject: false,
  async pending(ctx) {
    const rows = await ExpenseRecord.find({
      schoolId: ctx.schoolId, isDeleted: false, status: 'pending',
    }).sort({ createdAt: -1 }).limit(200).lean<{ _id: unknown; title: string; category: string; amount: number; date: Date }[]>();
    return rows.map((r) => ({
      id: String(r._id), label: r.title, also: r.category, hint: `${inr(r.amount)}, ${r.date.toISOString().slice(0, 10)}`,
      details: [
        { key: 'amount', label: 'Amount', value: inr(r.amount) },
        { key: 'category', label: 'Category', value: r.category },
        { key: 'date', label: 'Date', value: r.date.toISOString().slice(0, 10) },
      ],
    }));
  },
  async approve(ctx, id) { await expenseService.updateExpenseRecord(id, { status: 'approved' }, ctx); },
});

// ── Mock tests ───────────────────────────────────────────────────────────────
export const reviewMockTestAction = makeReviewAction({
  id: 'REVIEW_MOCK_TEST',
  title: 'mock test',
  description: 'Approve or reject a MOCK TEST / question paper waiting for the Principal — "approve the class 8 maths mock test", "reject the science test".',
  queryHelp: 'the test title, subject or class',
  canReject: true,
  async pending(ctx) {
    const rows = await MockTest.find({
      schoolId: ctx.schoolId, status: 'pending_approval',
    }).sort({ createdAt: -1 }).limit(200).lean<{ _id: unknown; title: string; class: string; subject: string }[]>();
    return rows.map((r) => ({
      id: String(r._id), label: r.title, also: `${r.subject} ${r.class}`, hint: `${r.subject}, Class ${r.class}`,
      details: [{ key: 'class', label: 'Class', value: r.class }, { key: 'subject', label: 'Subject', value: r.subject }],
    }));
  },
  async approve(ctx, id) { await mockTestService.approve(id, ctx); },
  async reject(ctx, id, note) { await mockTestService.reject(id, note || undefined, ctx); },
});

// ── Student profile change requests ──────────────────────────────────────────
export const reviewChangeRequestAction = makeReviewAction({
  id: 'REVIEW_STUDENT_CHANGE_REQUEST',
  title: 'student change request',
  description: 'Approve or reject a teacher\'s pending request to EDIT a student\'s details — "approve the change request for Riya", "reject Aman\'s profile edit".',
  queryHelp: 'the student\'s name',
  canReject: true,
  async pending(ctx) {
    const rows = await StudentChangeRequest.find({
      schoolId: ctx.schoolId, status: 'pending',
    }).sort({ createdAt: -1 }).limit(200).lean<{ _id: unknown; studentName: string; requestedByName: string; changes: Record<string, unknown> }[]>();
    return rows.map((r) => ({
      id: String(r._id), label: r.studentName, hint: Object.keys(r.changes).join(', '),
      details: [
        { key: 'by', label: 'Requested by', value: r.requestedByName },
        { key: 'changes', label: 'Changes', value: Object.entries(r.changes).map(([k, v]) => `${k}: ${String(v)}`).join('; ') },
      ],
    }));
  },
  async approve(ctx, id) { await studentChangeRequestService.approve(id, ctx); },
  async reject(ctx, id, note) { await studentChangeRequestService.reject(id, { reviewNote: note || undefined }, ctx); },
});
