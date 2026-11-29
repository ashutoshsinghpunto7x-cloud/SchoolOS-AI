import { z } from 'zod';
import { ActionDefinition, ActionPreview, ActionResultSummary } from '../action-registry';
import { AuthContext } from '../../../lib/auth-context';
import { PERMISSIONS } from '../../../lib/permissions';
import { ValidationError } from '../../../middlewares/errorHandler';
import { escapeRegex } from '../query-params';
import { User } from '../../users/user.model';
import { internalMessageService } from '../../internal-messages/internal-message.service';

// ── Internal chat: message one staff member (or a whole staff group) ─────────
// Same contract as the other actions: buildPreview only reads, execute calls the
// real internalMessageService.send, and the Principal confirms before it goes.

const STAFF_ROLES = ['teacher', 'reception', 'accountant', 'operations_manager', 'academic_coordinator'] as const;
const GROUP_ROLES = ['teacher', 'reception', 'accountant'] as const;

const schema = z.object({
  recipientName: z.string().trim().max(120).default(''),
  recipientGroup: z.enum(['', ...GROUP_ROLES]).default(''),
  subject: z.string().trim().max(120).default(''),
  body: z.string().trim().max(1000).default(''),
  priority: z.enum(['normal', 'high']).default('normal'),
});
type Params = z.infer<typeof schema>;

interface UserHit { _id: unknown; firstName: string; lastName: string; role: string }

const TITLES = /\b(mr|mrs|ms|miss|sir|madam|mam|maam|ma'am|dr|shri|smt|ji)\b\.?/gi;

/** Finds active staff whose first/last name contains every word typed (titles like "sir"/"madam" ignored). */
async function findStaff(ctx: AuthContext, rawName: string): Promise<UserHit[]> {
  const words = rawName.replace(TITLES, ' ').split(/\s+/).filter((w) => w.length > 1).slice(0, 3);
  if (!words.length) return [];
  return User.find({
    schoolId: ctx.schoolId, status: 'active', deletedAt: { $exists: false }, role: { $in: STAFF_ROLES },
    $and: words.map((w) => { const re = new RegExp(escapeRegex(w), 'i'); return { $or: [{ firstName: re }, { lastName: re }] }; }),
  }).select('firstName lastName role').limit(6).lean<UserHit[]>();
}

const fullName = (u: UserHit) => `${u.firstName} ${u.lastName}`.trim();
const GROUP_LABEL: Record<string, string> = { teacher: 'All teachers', reception: 'Reception staff', accountant: 'Accountants' };

export const sendStaffMessageAction: ActionDefinition<Params, { matches: UserHit[] }, { sent: number; label: string }> = {
  id: 'SEND_STAFF_MESSAGE',
  description:
    'Send a private internal chat MESSAGE to ONE named staff member (teacher, reception, accountant) or to a staff group — ' +
    '"message Rahul sir to meet me after school", "Mrs Gupta ko message bhejo ki file leke aaye", "reception ko bolo visitor ko bhejo", ' +
    '"accountant ko message karo". (Notices to ALL parents / all teachers → SEND_NOTICE; a meeting → SCHEDULE_STAFF_MEETING.)',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: schema,
  paramsShapeDescription: `Fields:
- recipientName (string): the staff member's name only, no titles like sir/madam, ALWAYS written in English letters (transliterate a Hindi/Devanagari name, e.g. रवि → "Ravi"); empty when the message is for a whole group.
- recipientGroup ("teacher" | "reception" | "accountant" | ""): only when the message is for a whole group of staff, otherwise "".
- subject (string): a short heading (3-6 words) made from the message.
- body (string): the message text written clearly from what the Principal said (keep their language; do not translate).
- priority ("normal" | "high"): "high" ONLY if they literally say urgent / zaroori / turant / emergency. Being asked to come early or quickly is NOT urgent.`,
  async buildPreview(ctx, params) {
    return { matches: params.recipientGroup ? [] : await findStaff(ctx, params.recipientName) };
  },
  describePreview(preview, params): ActionPreview {
    const warnings: string[] = [];
    if (!params.recipientGroup) {
      if (!params.recipientName) warnings.push('Say who the message is for.');
      else if (!preview.matches.length) warnings.push(`No staff member matching "${params.recipientName}" was found.`);
      else if (preview.matches.length > 1) warnings.push(`Several people match: ${preview.matches.map(fullName).join(', ')}. Use the full name.`);
    }
    if (!params.body) warnings.push('The message is empty — add what you want to say.');
    const to = params.recipientGroup ? GROUP_LABEL[params.recipientGroup] : preview.matches.length === 1 ? fullName(preview.matches[0]) : params.recipientName;
    return {
      title: 'Send message',
      fields: [
        { key: 'recipientName', label: 'To', value: to, type: 'text', editable: !params.recipientGroup },
        { key: 'subject', label: 'Subject', value: params.subject || 'Message from the Principal', type: 'text', editable: true },
        { key: 'body', label: 'Message', value: params.body, type: 'textarea', editable: true },
        { key: 'priority', label: 'Priority', value: params.priority === 'high' ? 'High (needs acknowledgement)' : 'Normal', type: 'text', editable: false },
      ],
      warnings: warnings.length ? warnings : undefined,
    };
  },
  async execute(ctx, params) {
    if (!params.body) throw new ValidationError('The message is empty.');
    const subject = params.subject || 'Message from the Principal';
    if (params.recipientGroup) {
      const r = await internalMessageService.send({ recipientRole: params.recipientGroup, subject, body: params.body, priority: params.priority }, ctx);
      return { sent: r.sent, label: GROUP_LABEL[params.recipientGroup] };
    }
    const m = await findStaff(ctx, params.recipientName);
    if (m.length !== 1) throw new ValidationError(m.length ? 'More than one person matches — use the full name.' : 'No staff member with that name was found.');
    await internalMessageService.send({ recipientUserIds: [String(m[0]._id)], subject, body: params.body, priority: params.priority }, ctx);
    return { sent: 1, label: fullName(m[0]) };
  },
  describeResult: (r): ActionResultSummary => ({ summary: `Message sent to ${r.label}.`, notifiedCount: r.sent }),
};
