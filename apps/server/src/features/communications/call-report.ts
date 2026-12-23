import { Communication } from './communication.model';
import { AiConversation } from '../ai/ai.model';
import { Student } from '../students/student.model';

/** What happened on one call, in the words the office uses. */
export type CallOutcome = 'answered' | 'not_reached' | 'pending' | 'test';

// Vapi/ElevenLabs end reasons that mean nobody picked up (the call itself
// "completed" as far as the provider is concerned).
const NOT_REACHED = /did-not-answer|no-answer|no_answer|busy|voicemail|unreachable|invalid|rejected|declined|failed|error/i;

/**
 * Turns a call record's status and the provider's end reason into an outcome.
 * A test call (no calling provider connected) is never shown as answered.
 * Pure, so the rules can be tested on their own.
 */
export function callOutcome(status: string, provider: string, endedReason?: string, reportedOutcome?: string): CallOutcome {
  if (provider === 'mock') return 'test';
  if (reportedOutcome === 'unknown') return 'pending';
  if (reportedOutcome) {
    if (/^(answered|connected|completed)$/i.test(reportedOutcome)) return 'answered';
    if (NOT_REACHED.test(reportedOutcome)) return 'not_reached';
  }
  if (status === 'FAILED' || status === 'CANCELLED') return 'not_reached';
  if (status === 'COMPLETED' || status === 'DELIVERED' || status === 'READ') {
    return endedReason && NOT_REACHED.test(endedReason) ? 'not_reached' : 'answered';
  }
  return 'pending';
}

export interface CallReportRow {
  communicationId: string;
  studentId: string;
  studentName: string;
  className: string;
  parentName: string;
  phone: string;
  outcome: CallOutcome;
  status: string;
  durationSeconds?: number;
  endedReason?: string;
  summary: string;
  hasTranscript: boolean;
  /** Set when the call was part of a broadcast to many parents. */
  campaignId?: string;
  calledBy: string;
  calledAt: Date;
}

export interface CallReport {
  from: string;
  to: string;
  totals: { placed: number; answered: number; notReached: number; pending: number; test: number };
  rows: CallReportRow[];
}

/** Last 4 digits only: the report is for seeing who was reached, not for redialling from. */
function maskPhone(phone?: string): string {
  const d = (phone ?? '').replace(/\D/g, '');
  return d.length >= 4 ? `••••••${d.slice(-4)}` : '';
}

/**
 * Every voice call to a parent between two IST dates (both included), newest
 * first, with the outcome, length and transcript flag from the call record.
 */
export async function buildCallReport(
  schoolId: string,
  opts: { from: string; to: string; outcome?: CallOutcome; limit?: number },
): Promise<CallReport> {
  const start = new Date(`${opts.from}T00:00:00+05:30`);
  const end = new Date(`${opts.to}T23:59:59.999+05:30`);
  const calls = await Communication.find({ schoolId, type: 'call', createdAt: { $gte: start, $lte: end } })
    .sort({ createdAt: -1 })
    .limit(Math.min(opts.limit ?? 1000, 5000))
    .lean();

  const ids = calls.map((c) => String(c._id));
  const [convs, students] = await Promise.all([
    ids.length
      ? AiConversation.find({ communicationId: { $in: ids } })
          .select('communicationId durationSeconds transcript metadata')
          .lean<Array<{ communicationId: string; durationSeconds?: number; transcript?: string; metadata?: Record<string, unknown> }>>()
      : [],
    calls.length
      ? Student.find({ _id: { $in: [...new Set(calls.map((c) => String(c.studentId)))] }, schoolId })
          .select('fullName class section fatherName motherName parentPhone alternatePhone')
          .lean<Array<{ _id: unknown; fullName: string; class: string; section?: string; fatherName?: string; motherName?: string; parentPhone?: string; alternatePhone?: string }>>()
      : [],
  ]);
  const convById = new Map(convs.map((c) => [c.communicationId, c]));
  const studentById = new Map(students.map((s) => [String(s._id), s]));

  const totals = { placed: 0, answered: 0, notReached: 0, pending: 0, test: 0 };
  const rows: CallReportRow[] = [];
  for (const c of calls) {
    const meta = (c.metadata ?? {}) as Record<string, unknown>;
    const conv = convById.get(String(c._id));
    const endedReason = String(conv?.metadata?.endedReason ?? meta.endedReason ?? '') || undefined;
    const outcome = callOutcome(c.status, c.provider, endedReason, typeof meta.outcome === 'string' ? meta.outcome : undefined);
    totals.placed += 1;
    if (outcome === 'answered') totals.answered += 1;
    else if (outcome === 'not_reached') totals.notReached += 1;
    else if (outcome === 'pending') totals.pending += 1;
    else totals.test += 1;
    if (opts.outcome && outcome !== opts.outcome) continue;

    const s = studentById.get(String(c.studentId));
    const duration = conv?.durationSeconds ?? (typeof meta.durationSeconds === 'number' ? meta.durationSeconds : undefined);
    rows.push({
      communicationId: String(c._id),
      studentId: String(c.studentId),
      studentName: s?.fullName ?? 'Removed student',
      className: s ? `${s.class}${s.section ? `-${s.section}` : ''}` : '',
      parentName: s?.fatherName || s?.motherName || 'Parent',
      phone: maskPhone(typeof meta.phone === 'string' ? meta.phone : s?.parentPhone || s?.alternatePhone),
      outcome,
      status: c.status,
      durationSeconds: duration,
      endedReason,
      summary: c.summary ?? '',
      hasTranscript: Boolean(conv?.transcript || meta.transcript),
      campaignId: c.campaignId,
      calledBy: c.createdBy,
      calledAt: c.createdAt,
    });
  }
  return { from: opts.from, to: opts.to, totals, rows };
}
