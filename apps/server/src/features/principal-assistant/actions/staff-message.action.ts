import { z } from 'zod';
import { ActionDefinition, ActionPreview, ActionResultSummary, cardNotes } from '../action-registry';
import { choose, Choice } from '../action-choice';
import { pickField, wordField } from '../action-fields';
import { AuthContext } from '../../../lib/auth-context';
import { PERMISSIONS } from '../../../lib/permissions';
import { ValidationError } from '../../../middlewares/errorHandler';
import { User } from '../../users/user.model';
import { internalMessageService } from '../../internal-messages/internal-message.service';

// ── Internal chat: message one staff member (or a whole staff group) ─────────
// Same contract as the other actions: buildPreview only reads, execute calls the
// real internalMessageService.send, and the Principal confirms before it goes.

const STAFF_ROLES = ['teacher', 'reception', 'accountant', 'operations_manager', 'academic_coordinator'] as const;
const GROUP_ROLES = ['teacher', 'reception', 'accountant'] as const;

const schema = z.object({
  recipientName: z.string().trim().max(120).default(''),
  recipientGroup: wordField(['', ...GROUP_ROLES], ''),
  subject: z.string().trim().max(120).default(''),
  body: z.string().trim().max(1000).default(''),
  priority: wordField(['normal', 'high'], 'normal'),
  pick: pickField,
});
type Params = z.infer<typeof schema>;

interface UserHit { _id: unknown; firstName: string; lastName: string; role: string }

const fullName = (u: UserHit) => `${u.firstName} ${u.lastName}`.trim();

async function findStaff(ctx: AuthContext, p: Params): Promise<Choice<UserHit>> {
  if (p.recipientGroup) return { one: null };
  const staff = await User.find({ schoolId: ctx.schoolId, status: 'active', deletedAt: { $exists: false }, role: { $in: STAFF_ROLES } })
    .select('firstName lastName role').sort({ firstName: 1 }).limit(500).lean<UserHit[]>();
  return choose(staff, {
    typed: p.recipientName, pick: p.pick, id: (u) => String(u._id), name: fullName, also: (u) => u.role.replace(/_/g, ' '),
    label: (u) => `${fullName(u)} (${u.role.replace(/_/g, ' ')})`,
    ask: 'Say who the message is for.', none: `No staff member called "${p.recipientName}" was found.`,
  });
}
const messageStops = (c: Choice<UserHit>, p: Params) => [c.problem, !p.body && 'The message is empty. Press Edit to add what you want to say.'];
const GROUP_LABEL: Record<string, string> = { teacher: 'All teachers', reception: 'Reception staff', accountant: 'Accountants' };

export const sendStaffMessageAction: ActionDefinition<Params, Choice<UserHit>, { sent: number; label: string }> = {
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
  buildPreview: findStaff,
  describePreview(choice, params): ActionPreview {
    const { one, field } = choice;
    return {
      title: 'Send message',
      target: one ? String(one._id) : params.recipientGroup || undefined,
      fields: [
        ...(field ? [field] : []),
        { key: 'recipientName', label: field ? 'You asked for' : 'To', value: params.recipientGroup ? GROUP_LABEL[params.recipientGroup] : one ? fullName(one) : params.recipientName,
          type: 'text', editable: !params.recipientGroup },
        { key: 'subject', label: 'Subject', value: params.subject || 'Message from the Principal', type: 'text', editable: true },
        { key: 'body', label: 'Message', value: params.body, type: 'textarea', editable: true },
        { key: 'priority', label: 'Priority', value: params.priority === 'high' ? 'High (needs acknowledgement)' : 'Normal', type: 'text', editable: false },
      ],
      ...cardNotes(messageStops(choice, params)),
    };
  },
  async execute(ctx, params) {
    const choice = await findStaff(ctx, params);
    const problem = messageStops(choice, params).find(Boolean);
    if (problem) throw new ValidationError(problem);
    const subject = params.subject || 'Message from the Principal';
    if (params.recipientGroup) {
      const r = await internalMessageService.send({ recipientRole: params.recipientGroup, subject, body: params.body, priority: params.priority }, ctx);
      return { sent: r.sent, label: GROUP_LABEL[params.recipientGroup] };
    }
    if (!choice.one) throw new ValidationError('No staff member with that name was found.');
    await internalMessageService.send({ recipientUserIds: [String(choice.one._id)], subject, body: params.body, priority: params.priority }, ctx);
    return { sent: 1, label: fullName(choice.one) };
  },
  describeResult: (r): ActionResultSummary => ({ summary: `Message sent to ${r.label}.`, notifiedCount: r.sent }),
};
