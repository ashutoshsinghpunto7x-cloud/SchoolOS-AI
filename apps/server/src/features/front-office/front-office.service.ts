import type {
  DeskRegisterKind, FrontOfficeBusRoute, FrontOfficeContact as ContactRow, FrontOfficeStudentSummary,
} from '@schoolos/types';
import { AuthContext } from '../../lib/auth-context';
import { NotFoundError } from '../../middlewares/errorHandler';
import { auditService } from '../audit/audit.service';
import type { AuditAction } from '../audit/audit.model';
import { examRepository } from '../exams/exam.repository';
import { Marks, type IMarks } from '../marks/marks.model';
import { studentRepository } from '../students/student.repository';
import { StudentTransportAssignment, Vehicle, type IVehicle } from '../transport/transport.model';
import { Vendor, type IVendor } from '../vendors/vendor.model';
import { DeskRegisterEntry, FrontOfficeContact, type IDeskRegisterEntry, type IFrontOfficeContact } from './front-office.model';
import { createRegisterEntrySchema, listRegisterSchema, markDoneSchema, saveContactSchema } from './front-office.validation';

/** India's national helplines: the same in every school, so never stored. */
const NATIONAL_CONTACTS: ContactRow[] = [
  { _id: 'national-112',  name: 'Emergency',       work: 'Police, fire, ambulance', phone: '112',  group: 'emergency', source: 'national' },
  { _id: 'national-108',  name: 'Ambulance',       work: 'Medical emergency',       phone: '108',  group: 'emergency', source: 'national' },
  { _id: 'national-101',  name: 'Fire brigade',    work: 'Fire',                    phone: '101',  group: 'emergency', source: 'national' },
  { _id: 'national-1098', name: 'Child helpline',  work: 'Child safety',            phone: '1098', group: 'emergency', source: 'national' },
];

const toRow = (c: IFrontOfficeContact): ContactRow => ({
  _id: String(c._id), name: c.name, work: c.work, phone: c.phone, group: c.group, source: 'school',
});

function audit(ctx: AuthContext, action: AuditAction, resourceId: string, details: Record<string, unknown>): void {
  auditService.log({
    userId: ctx.userId, userDisplayName: ctx.displayName, action, resource: 'front_office',
    resourceId, details, ip: ctx.ip, schoolId: ctx.schoolId,
  });
}

export const frontOfficeService = {
  // ── Contacts ──────────────────────────────────────────────────────────────

  /** The whole phone book: emergency numbers first, then by name. Vendors come
   *  from the accountant's list with name, work and phone only, never GST,
   *  bills or notes. */
  async listContacts(ctx: AuthContext): Promise<ContactRow[]> {
    const [own, vendors] = await Promise.all([
      FrontOfficeContact.find({ schoolId: ctx.schoolId, isDeleted: false }).lean<IFrontOfficeContact[]>(),
      Vendor.find({ schoolId: ctx.schoolId, isDeleted: false, status: 'active', phone: { $nin: [null, ''] } })
        .select('name category phone').lean<IVendor[]>(),
    ]);
    const vendorRows = vendors.map((v): ContactRow => ({
      _id: String(v._id), name: v.name, work: v.category.charAt(0).toUpperCase() + v.category.slice(1),
      phone: v.phone!, group: 'vendor', source: 'vendor',
    }));
    const byName = (a: ContactRow, b: ContactRow) => a.name.localeCompare(b.name);
    const rest = [...own.map(toRow), ...vendorRows].sort(byName);
    return [
      ...rest.filter((c) => c.group === 'emergency'),
      ...NATIONAL_CONTACTS,
      ...rest.filter((c) => c.group !== 'emergency'),
    ];
  },

  async createContact(rawInput: unknown, ctx: AuthContext): Promise<ContactRow> {
    const data = saveContactSchema.parse(rawInput);
    const contact = await FrontOfficeContact.create({ ...data, schoolId: ctx.schoolId, createdBy: ctx.userId });
    audit(ctx, 'front_office_contact.created', String(contact._id), { name: data.name });
    return toRow(contact);
  },

  async updateContact(id: string, rawInput: unknown, ctx: AuthContext): Promise<ContactRow> {
    const data = saveContactSchema.parse(rawInput);
    const contact = await FrontOfficeContact.findOneAndUpdate(
      { _id: id, schoolId: ctx.schoolId, isDeleted: false },
      { $set: { ...data, work: data.work ?? '' } },
      { new: true },
    );
    if (!contact) throw new NotFoundError('Contact');
    audit(ctx, 'front_office_contact.updated', id, { name: data.name });
    return toRow(contact);
  },

  async deleteContact(id: string, ctx: AuthContext): Promise<void> {
    const contact = await FrontOfficeContact.findOneAndUpdate(
      { _id: id, schoolId: ctx.schoolId, isDeleted: false },
      { $set: { isDeleted: true, deletedAt: new Date(), deletedBy: ctx.userId } },
    );
    if (!contact) throw new NotFoundError('Contact');
    audit(ctx, 'front_office_contact.deleted', id, { name: contact.name });
  },

  // ── Desk registers ────────────────────────────────────────────────────────

  async listRegister(kind: DeskRegisterKind, rawQuery: unknown, ctx: AuthContext) {
    const { status, page, limit } = listRegisterSchema.parse(rawQuery);
    const query: Record<string, unknown> = { schoolId: ctx.schoolId, kind, isDeleted: false };
    if (status) query.status = status;
    const [entries, total] = await Promise.all([
      DeskRegisterEntry.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean<IDeskRegisterEntry[]>(),
      DeskRegisterEntry.countDocuments(query),
    ]);
    return { entries, total, page, limit };
  },

  async createRegisterEntry(kind: DeskRegisterKind, rawInput: unknown, ctx: AuthContext): Promise<IDeskRegisterEntry> {
    const data = createRegisterEntrySchema.parse(rawInput);
    const entry = await DeskRegisterEntry.create({
      ...data, kind, schoolId: ctx.schoolId, recordedById: ctx.userId, recordedByName: ctx.displayName,
    });
    audit(ctx, 'desk_register.created', String(entry._id), { kind, subject: data.subject });
    return entry;
  },

  async markRegisterEntryDone(kind: DeskRegisterKind, id: string, rawInput: unknown, ctx: AuthContext): Promise<IDeskRegisterEntry> {
    const { doneNote } = markDoneSchema.parse(rawInput ?? {});
    const entry = await DeskRegisterEntry.findOneAndUpdate(
      { _id: id, kind, schoolId: ctx.schoolId, isDeleted: false, status: 'open' },
      { $set: { status: 'done', doneAt: new Date(), ...(doneNote ? { doneNote } : {}) } },
      { new: true },
    );
    if (!entry) throw new NotFoundError('Open entry');
    audit(ctx, 'desk_register.done', id, { kind, doneNote });
    return entry;
  },

  async deleteRegisterEntry(kind: DeskRegisterKind, id: string, ctx: AuthContext): Promise<void> {
    const entry = await DeskRegisterEntry.findOneAndUpdate(
      { _id: id, kind, schoolId: ctx.schoolId, isDeleted: false },
      { $set: { isDeleted: true, deletedAt: new Date(), deletedBy: ctx.userId } },
    );
    if (!entry) throw new NotFoundError('Entry');
    audit(ctx, 'desk_register.deleted', id, { kind, subject: entry.subject });
  },

  // ── Student card ──────────────────────────────────────────────────────────

  /** Bus route and exam results for the desk's student card. Results are
   *  published ones only (a locked batch is one that was published and then
   *  frozen), so the desk can never read out marks parents cannot see yet. */
  async getStudentSummary(studentId: string, ctx: AuthContext): Promise<FrontOfficeStudentSummary> {
    const student = await studentRepository.findById(studentId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');

    const [marks, assignment] = await Promise.all([
      Marks.find({ schoolId: ctx.schoolId, studentId, isDeleted: false, workflowStatus: { $in: ['published', 'locked'] } })
        .select('examId subjectName total percentage grade').sort({ subjectName: 1 }).lean<IMarks[]>(),
      StudentTransportAssignment.findOne({ schoolId: ctx.schoolId, studentId }).lean<{ vehicleId: string }>(),
    ]);

    const examIds = [...new Set(marks.map((m) => m.examId))];
    const [exams, vehicle] = await Promise.all([
      Promise.all(examIds.map((id) => examRepository.findById(id, ctx.schoolId))),
      assignment
        ? Vehicle.findOne({ _id: assignment.vehicleId, schoolId: ctx.schoolId, isDeleted: false }).lean<IVehicle>()
        : null,
    ]);

    return {
      busRoute: vehicle?.routeName,
      exams: examIds
        .map((examId, i) => {
          const subjects = marks.filter((m) => m.examId === examId).map((m) => ({
            subject: m.subjectName, total: m.total, percentage: m.percentage, grade: m.grade,
          }));
          const scored = subjects.flatMap((s) => (typeof s.percentage === 'number' ? [s.percentage] : []));
          return {
            examId,
            examName: exams[i]?.name ?? 'Exam',
            termLabel: exams[i]?.termLabel,
            overallPercentage: scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : undefined,
            subjects,
          };
        })
        // Newest exam first; ObjectIds sort by creation time.
        .sort((a, b) => (a.examId < b.examId ? 1 : -1)),
    };
  },

  // ── Bus routes (read only: admin and principal manage them) ───────────────

  async listBusRoutes(ctx: AuthContext): Promise<FrontOfficeBusRoute[]> {
    const [vehicles, assignments] = await Promise.all([
      Vehicle.find({ schoolId: ctx.schoolId, isDeleted: false }).sort({ routeName: 1 }).lean<IVehicle[]>(),
      StudentTransportAssignment.find({ schoolId: ctx.schoolId }).lean<{ studentId: string; vehicleId: string }[]>(),
    ]);
    const students = await studentRepository.findByIds(assignments.map((a) => a.studentId), ctx.schoolId);
    const studentById = new Map(students.map((s) => [String(s._id), s]));

    return vehicles.map((v) => ({
      _id: String(v._id),
      routeName: v.routeName,
      vehicleNumber: v.vehicleNumber,
      driverName: v.driverName,
      active: v.status === 'active',
      students: assignments
        .filter((a) => a.vehicleId === String(v._id))
        .flatMap((a) => {
          const s = studentById.get(a.studentId);
          return s ? [{ _id: a.studentId, fullName: s.fullName, class: s.class, section: s.section, parentPhone: s.parentPhone }] : [];
        })
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    }));
  },
};
