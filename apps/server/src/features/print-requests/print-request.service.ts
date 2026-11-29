import { z } from 'zod';
import { AuthContext } from '../../lib/auth-context';
import { ForbiddenError, NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import { worksheetService } from '../worksheet-generator/worksheet.service';
import { paperGeneratorService } from '../question-bank/paper-generator.service';
import { PrintRequest, IPrintRequest } from './print-request.model';

// Roles that work the print queue (see + print + mark done). Everyone else
// who can create requests only ever sees their own.
const FRONT_DESK_ROLES = ['reception', 'admin', 'principal'];

export const createPrintRequestSchema = z.object({
  kind: z.enum(['worksheet', 'paper']),
  refId: z.string().min(1),
  copies: z.coerce.number().int().min(1).max(500).default(1),
  note: z.string().trim().max(500).optional(),
});
export type CreatePrintRequestInput = z.infer<typeof createPrintRequestSchema>;

export const listPrintRequestsSchema = z.object({
  status: z.enum(['pending', 'printed', 'cancelled']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const isFrontDesk = (ctx: AuthContext) => FRONT_DESK_ROLES.includes(ctx.role);

export const printRequestService = {
  async create(input: CreatePrintRequestInput, ctx: AuthContext): Promise<IPrintRequest> {
    // Loading the document through its own service re-uses that service's
    // access check, so a teacher can only send material they could open.
    let title: string;
    let className = '';
    let subject = '';
    if (input.kind === 'worksheet') {
      const ws = await worksheetService.getById(input.refId, ctx);
      title = ws.title;
      className = ws.class;
      subject = ws.subject;
    } else {
      const paper = await paperGeneratorService.getById(input.refId, ctx);
      title = `${paper.config.examType} — Class ${paper.config.class} ${paper.config.subject}`;
      className = String(paper.config.class);
      subject = String(paper.config.subject);
    }

    // Re-sending the same document while it's still waiting just updates the
    // pending request instead of stacking duplicates in the front desk's inbox.
    const existing = await PrintRequest.findOne({
      schoolId: ctx.schoolId, kind: input.kind, refId: input.refId, requestedById: ctx.userId, status: 'pending',
    });
    if (existing) {
      existing.copies = input.copies;
      existing.note = input.note;
      existing.title = title;
      await existing.save();
      return existing;
    }

    return PrintRequest.create({
      schoolId: ctx.schoolId,
      kind: input.kind,
      refId: input.refId,
      title,
      className,
      subject,
      copies: input.copies,
      note: input.note,
      requestedById: ctx.userId,
      requestedByName: ctx.displayName,
    });
  },

  async list(query: z.infer<typeof listPrintRequestsSchema>, ctx: AuthContext) {
    const filter: Record<string, unknown> = { schoolId: ctx.schoolId };
    if (!isFrontDesk(ctx)) filter.requestedById = ctx.userId;
    if (query.status) filter.status = query.status;

    const [data, total, pending] = await Promise.all([
      PrintRequest.find(filter)
        .sort({ createdAt: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean<IPrintRequest[]>(),
      PrintRequest.countDocuments(filter),
      PrintRequest.countDocuments({
        schoolId: ctx.schoolId, status: 'pending', ...(isFrontDesk(ctx) ? {} : { requestedById: ctx.userId }),
      }),
    ]);
    return { data, total, pending, page: query.page, limit: query.limit };
  },

  async load(id: string, ctx: AuthContext): Promise<IPrintRequest> {
    const req = await PrintRequest.findOne({ _id: id, schoolId: ctx.schoolId });
    if (!req) throw new NotFoundError('Print request');
    if (!isFrontDesk(ctx) && req.requestedById !== ctx.userId) throw new ForbiddenError('Not your print request');
    return req;
  },

  /** The actual worksheet / paper to render and print — only reachable
   *  through a print request, so the front desk never gets blanket access to
   *  the teachers' question banks. */
  async getDocument(id: string, ctx: AuthContext) {
    const req = await this.load(id, ctx);
    if (req.kind === 'worksheet') {
      return { kind: 'worksheet' as const, request: req, document: await worksheetService.getById(req.refId, ctx) };
    }
    return { kind: 'paper' as const, request: req, document: await paperGeneratorService.getById(req.refId, ctx) };
  },

  async markPrinted(id: string, ctx: AuthContext): Promise<IPrintRequest> {
    if (!isFrontDesk(ctx)) throw new ForbiddenError('Only the front desk can mark a request as printed');
    const req = await this.load(id, ctx);
    if (req.status === 'cancelled') throw new ValidationError('This request was cancelled by the teacher');
    req.status = 'printed';
    req.printedById = ctx.userId;
    req.printedByName = ctx.displayName;
    req.printedAt = new Date();
    await req.save();
    return req;
  },

  async cancel(id: string, ctx: AuthContext): Promise<IPrintRequest> {
    const req = await this.load(id, ctx);
    if (req.requestedById !== ctx.userId && !isFrontDesk(ctx)) throw new ForbiddenError('Not your print request');
    if (req.status !== 'pending') throw new ValidationError('Only a pending request can be cancelled');
    req.status = 'cancelled';
    await req.save();
    return req;
  },
};
