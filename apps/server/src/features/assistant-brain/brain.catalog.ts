import type { Model } from 'mongoose';
import { Student } from '../students/student.model';
import { Teacher } from '../teachers/teacher.model';
import { Employee } from '../employees/employee.model';
import { Attendance } from '../attendance/attendance.model';
import { StaffAttendanceRecord } from '../staff-attendance/staff-attendance.model';
import { FeeRecord } from '../fees/fee.model';
import { FeePayment } from '../fees/fee.payment.model';
import { FeeStructure } from '../fees/fee-structure.model';
import { FeeDiscountRequest } from '../fees/fee-discount-request.model';
import { Marks } from '../marks/marks.model';
import { Exam } from '../exams/exam.model';
import { Enquiry } from '../enquiries/enquiry.model';
import { FollowUp } from '../follow-ups/follow-up.model';
import { Visitor } from '../visitors/visitor.model';
import { AdmissionForm } from '../admission-forms/admission-form.model';
import { Candidate } from '../candidates/candidate.model';
import { Interview } from '../interviews/interview.model';
import { LeaveRequest } from '../leave-requests/leave-request.model';
import { Timetable } from '../timetable/timetable.model';
import { PeriodSlot } from '../timetable/timetable.period.model';
import { TimetableSubstitute } from '../timetable/timetable.substitute.model';
import { ClassTeacherAssignment } from '../classes/class-teacher.model';
import { ExpenseRecord } from '../expenses/expense.model';
import { SalaryRecord } from '../salary/salary.model';
import { Vendor } from '../vendors/vendor.model';
import { VendorBill } from '../vendors/vendor.bill.model';
import { PurchaseRequest } from '../purchases/purchase-request.model';
import { PurchaseOrder } from '../purchases/purchase-order.model';
import { InventoryItem } from '../inventory/inventory-item.model';
import { Asset } from '../assets/asset.model';
import { FacilityRequest } from '../facility-requests/facility-request.model';
import { SchoolEvent } from '../events/event.model';
import { Vehicle, StudentTransportAssignment } from '../transport/transport.model';
import { BehaviorRecord } from '../behavior/behavior-record.model';
import { SchoolPost } from '../school-posts/school-post.model';
import { AcademicPlan } from '../academic-plan/academic-plan.model';
import { ReceptionTask } from '../reception-tasks/reception-task.model';
import { FrontOfficeContact, DeskRegisterEntry } from '../front-office/front-office.model';
import type { BrainRole, BrainScope } from './brain.scope';

// ── The brain's map of the school's records ──────────────────────────────────
// Every record the assistant can ever read is listed here, field by field, with
// the roles that may read it. Default deny: a collection, a field or a role that
// is not written down does not exist as far as the model is concerned. Login
// details, internal ids, uploads and audit trails are left out on purpose.
//
// Access mirrors the API routes (authorize(...) in each *.routes.ts): the
// assistant must never answer what the person's own screens would refuse.
// To teach the assistant about a new module, add one entry here.

export type FieldType = 'text' | 'name' | 'class' | 'section' | 'enum' | 'number' | 'day' | 'date' | 'datetime' | 'bool' | 'list';

/** Collections a record can point at. Joined fields come only from these. */
export const LINK_MODELS = {
  student: Student, teacher: Teacher, employee: Employee, exam: Exam, period: PeriodSlot, enquiry: Enquiry, candidate: Candidate, vehicle: Vehicle,
} as const;
export type LinkId = keyof typeof LINK_MODELS;

export interface Field {
  type: FieldType;
  /** Mongo path, when it differs from the field name shown to the model. */
  path?: string;
  values?: readonly string[];
  about?: string;
  /** The value lives on a linked record. `label` = it names that record, so grouping by it groups by the record itself. */
  join?: { link: LinkId; path: string; label?: boolean };
  /** A yes/no or number worked out by the database (one definition, same as the dashboards). */
  expr?: (today: string) => unknown;
}

export interface Access {
  /** Fields this role may not see, filter by or sort by. */
  hide?: readonly string[];
  /** Extra row filter for this role. Null = no rows at all. */
  rows?: (scope: BrainScope) => Record<string, unknown> | null;
}

export interface Dataset {
  id: string;
  about: string;
  /** Plain-English topic, used to tell a role what it cannot see. */
  topic: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: Model<any>;
  base?: Record<string, unknown>;
  /** Array expanded to one row per item. `keepEmpty` keeps records whose array is empty. */
  unwind?: string;
  keepEmpty?: boolean;
  fields: Record<string, Field>;
  /** Mongo path holding the id of each linked record ('_id' = the record itself). */
  links?: Partial<Record<LinkId, string>>;
  /** Fields returned when the model asks for none in particular. */
  show: readonly string[];
  sort?: Record<string, 1 | -1>;
  access: Partial<Record<BrainRole, Access>>;
}

// ── Role helpers ─────────────────────────────────────────────────────────────

const ALL: Access = {};
const LEAD = { admin: ALL, principal: ALL, incharge: ALL } as const;
const ADMIN = { admin: ALL } as const;
const EVERY_STAFF = { ...LEAD, teacher: ALL, accountant: ALL, reception: ALL, operations_manager: ALL, academic_coordinator: ALL } as const;

const same = (v: string) => new RegExp(`^\\s*${v.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');

/** Only the classes this teacher teaches or looks after. */
const ownClasses = (s: BrainScope): Record<string, unknown> | null =>
  s.teacher?.classes.length ? { $or: s.teacher.classes.map((c) => ({ class: same(c.class), section: same(c.section) })) } : null;
const ownTeacherId = (path: string) => (s: BrainScope): Record<string, unknown> | null => (s.teacher?.id ? { [path]: s.teacher.id } : null);

// ── Field helpers ────────────────────────────────────────────────────────────

const t = (path?: string, about?: string): Field => ({ type: 'text', path, about });
const name = (path?: string, about?: string): Field => ({ type: 'name', path, about });
const num = (path?: string, about?: string): Field => ({ type: 'number', path, about });
const date = (path?: string, about?: string): Field => ({ type: 'date', path, about });
const at = (path?: string, about?: string): Field => ({ type: 'datetime', path, about });
const day = (path?: string, about?: string): Field => ({ type: 'day', path, about });
const list = (path?: string, about?: string): Field => ({ type: 'list', path, about });
const e = (values: readonly string[], path?: string, about?: string): Field => ({ type: 'enum', values, path, about });
const cls: Field = { type: 'class' };
const sec: Field = { type: 'section' };
const flag = (expr: (today: string) => unknown, about: string): Field => ({ type: 'bool', expr, about });
const joined = (type: FieldType, link: LinkId, path: string, extra: Partial<Field> & { label?: boolean } = {}): Field => {
  const { label, ...rest } = extra;
  return { type, join: { link, path, label }, ...rest };
};
const studentName = joined('name', 'student', 'fullName', { label: true });
const studentFields = {
  student_name: studentName,
  admission_number: joined('text', 'student', 'admissionNumber'),
  gender: joined('enum', 'student', 'gender', { values: ['male', 'female', 'other'] }),
};

const startOfDayIst = (today: string) => new Date(`${today}T00:00:00+05:30`);
const UNPAID = ['pending', 'partially_paid', 'overdue'];
const isUnpaid = { $and: [{ $in: ['$status', UNPAID] }, { $gt: ['$balance', 0] }] };
const NOT_DELETED = { isDeleted: { $ne: true } };
const PAYMENT_MODES = ['cash', 'upi', 'sse_upi', 'online', 'sse_online', 'challan', 'cheque', 'bank_transfer', 'demand_draft', 'card'];

// ── Datasets ─────────────────────────────────────────────────────────────────

const DATASETS: Dataset[] = [
  {
    id: 'students', topic: 'student records', model: Student, base: NOT_DELETED,
    about: 'One row per student. Students currently on roll have status active or enrolled; filter on that unless former students are asked for.',
    links: { student: '_id' },
    fields: {
      name: name('fullName'), admission_number: t('admissionNumber'), roll_number: t('rollNumber'), class: cls, section: sec,
      gender: e(['male', 'female', 'other']), date_of_birth: date('dateOfBirth'), father_name: name('fatherName'), mother_name: name('motherName'),
      parent_phone: t('parentPhone'), alternate_phone: t('alternatePhone'), address: t(), locality: t(),
      status: e(['active', 'enrolled', 'transferred', 'graduated', 'inactive', 'withdrawn', 'admission_pending'], 'admissionStatus'),
      admission_year: num('admissionYear'), added_on: date('createdAt'),
      monthly_tuition_fee: num('monthlyTuitionFee'), approved_discount: num('approvedDiscountAmount'),
    },
    show: ['name', 'class', 'section', 'roll_number', 'admission_number'], sort: { class: 1, section: 1, fullName: 1 },
    access: { ...LEAD, reception: ALL, accountant: ALL, teacher: { rows: ownClasses, hide: ['monthly_tuition_fee', 'approved_discount', 'address', 'locality'] } },
  },
  {
    id: 'student_attendance', topic: 'student attendance', model: Attendance, base: NOT_DELETED,
    about: 'One row per student per school day. Attended = status present, late or half_day; attendance % = percent of rows where status in [present, late, half_day]. No rows for a day means attendance was not marked (holiday, Sunday or not taken yet).',
    links: { student: 'studentId' },
    fields: {
      ...studentFields, class: cls, section: sec, date: day(),
      status: e(['present', 'absent', 'late', 'half_day', 'leave_approved']), note: t(), marked_by: name('markedByName'),
    },
    show: ['student_name', 'class', 'section', 'date', 'status'], sort: { date: -1, class: 1, section: 1 },
    access: { ...LEAD, reception: ALL, accountant: ALL, teacher: { rows: ownClasses } },
  },
  {
    id: 'marks', topic: 'exam marks and results', model: Marks, base: NOT_DELETED,
    about: 'One row per student per subject per exam. percentage is out of 100. A student overall = avg of percentage. State which exam the figures are for.',
    links: { student: 'studentId', exam: 'examId' },
    fields: {
      ...studentFields, class: cls, section: sec, exam: joined('name', 'exam', 'name', { label: true }), subject: t('subjectName'),
      marks: num('total'), percentage: num(), grade: t(), result: e(['pass', 'fail', 'na']), remark: t(),
      state: e(['draft', 'submitted', 'needs_correction', 'approved', 'published', 'locked', 'reopened'], 'workflowStatus', 'published/locked = parents can see it'),
      entered_by: name('enteredByName'),
    },
    show: ['student_name', 'class', 'section', 'exam', 'subject', 'marks', 'percentage', 'grade'], sort: { class: 1, section: 1, subjectName: 1 },
    access: { ...LEAD, teacher: { rows: ownClasses }, reception: { rows: () => ({ workflowStatus: { $in: ['published', 'locked'] } }), hide: ['state', 'entered_by'] } },
  },
  {
    id: 'exams', topic: 'exam schedules', model: Exam, base: NOT_DELETED, about: 'One row per exam or test.',
    links: { exam: '_id' },
    fields: {
      name: name(), type: e(['unit_test', 'monthly_test', 'half_yearly', 'annual', 'practical', 'internal_assessment', 'other'], 'examType'),
      classes: list('classesApplicable'), subjects: list(), start_date: date('startDate'), end_date: date('endDate'), result_date: date('resultDate'),
      question_paper_due: date('questionPaperDueDate'), pass_percent: num('passPercent'), status: e(['draft', 'configured', 'locked']),
    },
    show: ['name', 'type', 'classes', 'start_date', 'end_date'], sort: { startDate: 1 }, access: EVERY_STAFF,
  },
  {
    id: 'fee_dues', topic: 'fee dues', model: FeeRecord, base: NOT_DELETED,
    about: 'One row per fee charged to a student (each month of tuition is its own row). What is still owed = sum of balance where unpaid is true. overdue = unpaid and past its due date. A student paid a month in full when no unpaid row remains for it.',
    links: { student: 'studentId' },
    fields: {
      student_name: { ...name('studentName') }, admission_number: t('admissionNumber'), class: cls, section: sec,
      fee_type: e(['tuition', 'admission', 'examination', 'transport', 'hostel', 'miscellaneous'], 'feeHead'),
      month: t('month', 'month name such as April; tuition only'), academic_year: t('academicYear'),
      charged: num('totalAmount'), discount: num('discountAmount'), waived: num('waivedAmount'), fine: num('fineAmount'), paid: num('paidAmount'), balance: num(),
      due_date: date('dueDate'), status: e(['pending', 'partially_paid', 'paid', 'overdue', 'waived']),
      unpaid: flag(() => isUnpaid, 'money still owed on this row'),
      overdue: flag((d) => ({ $and: [isUnpaid, { $lt: ['$dueDate', startOfDayIst(d)] }] }), 'unpaid and past due date'),
    },
    show: ['student_name', 'class', 'section', 'fee_type', 'month', 'balance', 'due_date'], sort: { dueDate: 1 },
    access: { ...LEAD, accountant: ALL, reception: ALL },
  },
  {
    id: 'fee_payments', topic: 'fee payments received', model: FeePayment, base: NOT_DELETED,
    about: 'One row per payment line received. Money collected in a period = sum of amount by payment_date. One receipt can hold several lines.',
    links: { student: 'studentId' },
    fields: {
      ...studentFields, class: joined('class', 'student', 'class'), section: joined('section', 'student', 'section'),
      amount: num(), payment_date: date('paymentDate'), payment_mode: e(PAYMENT_MODES, 'paymentMode'),
      receipt_number: t('receiptNumber'), received_by: name('recordedByName'),
    },
    show: ['student_name', 'class', 'section', 'amount', 'payment_date', 'payment_mode', 'receipt_number'], sort: { paymentDate: -1 },
    access: { ...LEAD, accountant: ALL, reception: ALL },
  },
  {
    id: 'fee_structure', topic: 'fee structure', model: FeeStructure, about: 'The standard fee amount set for each class and fee type.',
    fields: { class: cls, fee_type: t('feeHead'), academic_year: t('academicYear'), month: t(), amount: num() },
    show: ['class', 'fee_type', 'month', 'amount', 'academic_year'], sort: { class: 1 }, access: { ...LEAD, accountant: ALL },
  },
  {
    id: 'fee_discounts', topic: 'fee discounts', model: FeeDiscountRequest, about: 'Fee discount requests and their decision.',
    links: { student: 'studentId' },
    fields: {
      student_name: name('studentName'), class: cls, section: sec, amount: num('requestedAmount'), reason: t(),
      status: e(['pending', 'approved', 'rejected']), requested_by: name('requestedByName'), reviewed_by: name('reviewedByName'), requested_on: date('createdAt'),
    },
    show: ['student_name', 'class', 'section', 'amount', 'reason', 'status'], sort: { createdAt: -1 }, access: { ...LEAD, accountant: ALL },
  },
  {
    id: 'teachers', topic: 'teacher records', model: Teacher, base: NOT_DELETED, about: 'One row per teacher. Currently working = status active or on_leave.',
    links: { teacher: '_id' },
    fields: {
      name: name('fullName'), employee_code: t('employeeId'), gender: e(['male', 'female', 'other']), department: t(), subjects: list(), assigned_classes: list('assignedClasses'),
      phone: t(), email: t(), address: t(), date_of_birth: date('dateOfBirth'), qualification: t('qualification.degree'), experience_years: num('experienceYears'), joining_date: date('joiningDate'),
      status: e(['applicant', 'active', 'on_leave', 'suspended', 'resigned', 'retired', 'inactive'], 'employmentStatus'),
    },
    show: ['name', 'department', 'subjects', 'phone'], sort: { fullName: 1 },
    access: {
      ...LEAD, reception: ALL, accountant: ALL,
      teacher: { hide: ['phone', 'email', 'address', 'date_of_birth', 'employee_code', 'status', 'joining_date', 'experience_years', 'qualification'] },
      operations_manager: { hide: ['address', 'date_of_birth'] },
      academic_coordinator: { hide: ['phone', 'email', 'address', 'date_of_birth'] },
    },
  },
  {
    id: 'employees', topic: 'employee records', model: Employee, base: NOT_DELETED, about: 'Every staff member, teaching and non-teaching (peon, driver, accountant…).',
    links: { employee: '_id' },
    fields: {
      name: name('fullName'), employee_code: t('employeeId'), designation: t(), department: t(), gender: e(['male', 'female', 'other']), phone: t(), email: t(), address: t(),
      date_of_birth: date('dateOfBirth'), joining_date: date('joiningDate'), monthly_salary: num('monthlySalary'),
      role: e(['teacher', 'principal', 'vice_principal', 'receptionist', 'accountant', 'librarian', 'driver', 'peon', 'other']), status: e(['active', 'inactive']),
    },
    show: ['name', 'designation', 'department', 'phone'], sort: { fullName: 1 },
    access: {
      ...LEAD, accountant: ALL,
      reception: { hide: ['monthly_salary', 'address', 'date_of_birth'] }, operations_manager: { hide: ['monthly_salary', 'address', 'date_of_birth'] },
    },
  },
  {
    id: 'staff_attendance', topic: 'staff attendance', model: StaffAttendanceRecord,
    about: 'One row per staff member per day they checked in. Attended = status present, late or half_day. Someone with no row that day has not checked in; to list them use employees with related mode not_in.',
    links: { employee: 'employeeObjectId' },
    fields: {
      name: joined('name', 'employee', 'fullName', { label: true }), designation: joined('text', 'employee', 'designation'), role: joined('text', 'employee', 'role'), date: day(),
      status: e(['present', 'late', 'half_day', 'absent']), check_in: at('checkIn.time'), check_out: at('checkOut.time'), minutes_worked: num('workingMinutes'),
    },
    show: ['name', 'designation', 'date', 'status', 'check_in', 'check_out'], sort: { date: -1 },
    access: {
      ...LEAD, operations_manager: ALL, reception: { hide: ['minutes_worked'] },
      teacher: { rows: (s) => (s.employeeIds.length ? { employeeObjectId: { $in: s.employeeIds } } : null) },
    },
  },
  {
    id: 'leave_requests', topic: 'staff leave requests', model: LeaveRequest, about: 'Teacher leave requests. On leave on day D = status approved, from_date <= D and to_date >= D.',
    links: { teacher: 'teacherId' },
    fields: {
      teacher_name: name('teacherName'), type: e(['full_day', 'half_day'], 'leaveType'), from_date: day('dateFrom'), to_date: day('dateTo'), reason: t(),
      status: e(['pending', 'approved', 'rejected']), reviewed_by: name('reviewedByName'), requested_on: date('createdAt'),
    },
    show: ['teacher_name', 'type', 'from_date', 'to_date', 'reason', 'status'], sort: { dateFrom: -1 },
    access: { ...LEAD, teacher: { rows: ownTeacherId('teacherId') } },
  },
  {
    id: 'timetable', topic: 'timetables', model: Timetable, base: { ...NOT_DELETED, status: { $in: ['draft', 'published'] } }, unwind: 'entries',
    about: 'One row per period in the weekly timetable. weekday 1 = Monday … 6 = Saturday. Sort a day by start_time. To find who is free in a period, use teachers with related mode not_in.',
    links: { teacher: 'entries.teacherId', period: 'entries.slotId' },
    fields: {
      class: cls, section: sec, weekday: num('entries.dayOfWeek', '1 Monday … 6 Saturday'),
      period: joined('text', 'period', 'name', { label: true, about: 'such as Period 3' }),
      start_time: joined('text', 'period', 'startTime', { about: 'HH:MM' }), end_time: joined('text', 'period', 'endTime'),
      subject: t('entries.subjectName'), teacher_name: name('entries.teacherName'), room: t('entries.roomNumber'),
    },
    show: ['weekday', 'period', 'start_time', 'class', 'section', 'subject', 'teacher_name'], sort: { 'entries.dayOfWeek': 1 }, access: EVERY_STAFF,
  },
  {
    id: 'substitutions', topic: 'substitutions', model: TimetableSubstitute, base: { ...NOT_DELETED, status: 'active' }, about: 'Periods covered by another teacher.',
    links: { teacher: 'substituteTeacherId', period: 'slotId' },
    fields: {
      date: date(), class: cls, section: sec, period: joined('text', 'period', 'name'), subject: t('subjectName'),
      absent_teacher: name('originalTeacherName'), covered_by: name('substituteTeacherName'), reason: t(),
    },
    show: ['date', 'class', 'section', 'period', 'subject', 'absent_teacher', 'covered_by'], sort: { date: -1 },
    access: { ...LEAD, teacher: { hide: ['reason'] }, reception: ALL },
  },
  {
    id: 'class_teachers', topic: 'class teachers', model: ClassTeacherAssignment, about: 'Which teacher is class teacher of each class and section.',
    links: { teacher: 'teacherId' }, fields: { class: cls, section: sec, teacher_name: name('teacherName') },
    show: ['class', 'section', 'teacher_name'], sort: { class: 1, section: 1 }, access: { ...LEAD, accountant: ALL, reception: ALL },
  },
  {
    id: 'behaviour_notes', topic: 'behaviour notes', model: BehaviorRecord, base: NOT_DELETED, about: 'Behaviour notes about students: praise and concerns.',
    links: { student: 'studentId' },
    fields: { ...studentFields, class: cls, section: sec, date: day(), kind: e(['positive', 'neutral', 'negative'], 'category'), behaviour: t('optionLabel'), note: t(), noted_by: name('markedByName') },
    show: ['student_name', 'class', 'section', 'date', 'kind', 'behaviour', 'note'], sort: { date: -1 },
    access: { ...LEAD, teacher: { rows: ownClasses } },
  },
  {
    id: 'school_posts', topic: 'homework and school posts', model: SchoolPost, base: NOT_DELETED, unwind: 'classes', keepEmpty: true,
    about: 'Homework, news and activities posted for parents: one row per post per class it was sent to (blank class = whole school).',
    fields: {
      kind: e(['homework', 'news', 'activity']), title: t(), description: t(), class: { type: 'class', path: 'classes.class' }, section: { type: 'section', path: 'classes.section' },
      subject: t(), due_date: day('dueDate'), activity_date: day('activityDate'), posted_by: name('createdByName'), posted_on: date('createdAt'),
    },
    show: ['kind', 'title', 'class', 'section', 'subject', 'posted_by', 'posted_on', 'due_date'], sort: { createdAt: -1 }, access: { ...LEAD, teacher: ALL },
  },
  {
    id: 'lesson_plan', topic: 'academic plans', model: AcademicPlan, unwind: 'days',
    about: 'Academic plan (syllabus): one row per planned lesson day per class and subject. Progress = percent of teach rows with status completed. Behind schedule = behind eq yes; a lesson planned for today or later is not behind.',
    links: { teacher: 'teacherId' },
    fields: {
      class: cls, section: sec, subject: t(), teacher_name: joined('name', 'teacher', 'fullName', { label: true }), date: date('days.date'),
      type: e(['teach', 'revision', 'assessment', 'buffer'], 'days.blockType'), chapter: t('days.chapterName'), topic: t('days.topicTitle'),
      status: e(['pending', 'completed', 'partial', 'carried_forward', 'needs_extra_class'], 'days.status'), class_work: t('days.classWork'), home_work: t('days.homeWork'),
      behind: flag((d) => ({ $and: [{ $eq: ['$days.blockType', 'teach'] }, { $ne: ['$days.status', 'completed'] }, { $lt: ['$days.date', startOfDayIst(d)] }] }), 'due before today and not completed, half-taught ones included'),
    },
    show: ['date', 'class', 'section', 'subject', 'chapter', 'topic', 'status'], sort: { 'days.date': 1 },
    access: { ...LEAD, academic_coordinator: ALL, teacher: { rows: ownTeacherId('teacherId') } },
  },
  {
    id: 'enquiries', topic: 'admission enquiries', model: Enquiry, base: NOT_DELETED, about: 'Admission enquiries (leads). converted = admitted, lost = did not join; every other stage is still open.',
    links: { enquiry: '_id' },
    fields: {
      student_name: name('studentName'), interested_class: { type: 'class', path: 'interestedClass' }, parent_name: name('parentName'), parent_phone: t('parentPhone'),
      stage: e(['new_enquiry', 'contacted', 'follow_up_scheduled', 'campus_visit', 'application_submitted', 'documents_pending', 'admission_approved', 'converted', 'lost']),
      source: e(['walk_in', 'website', 'referral', 'social_media', 'phone', 'email', 'other']), counsellor: name('assignedCounsellor'), current_school: t('currentSchool'),
      follow_up_date: date('followUpDate'), last_contacted: date('lastContactedAt'), enquiry_date: date('createdAt'), remarks: t(),
    },
    show: ['student_name', 'interested_class', 'parent_name', 'parent_phone', 'stage', 'source', 'enquiry_date'], sort: { createdAt: -1 }, access: { ...LEAD, reception: ALL },
  },
  {
    id: 'follow_ups', topic: 'enquiry follow-ups', model: FollowUp, base: NOT_DELETED, about: 'Follow-up calls due on admission enquiries.',
    links: { enquiry: 'enquiryId' },
    fields: {
      student_name: joined('name', 'enquiry', 'studentName', { label: true }), parent_name: joined('name', 'enquiry', 'parentName'), parent_phone: joined('text', 'enquiry', 'parentPhone'),
      due_date: date('dueDate'), channel: e(['call', 'whatsapp', 'email', 'in_person']), status: e(['pending', 'completed', 'missed', 'rescheduled']), outcome: t(),
    },
    show: ['student_name', 'parent_name', 'parent_phone', 'due_date', 'channel', 'status'], sort: { dueDate: 1 }, access: { ...LEAD, reception: ALL },
  },
  {
    id: 'admission_forms', topic: 'admission forms', model: AdmissionForm, base: NOT_DELETED, about: 'Admission forms issued.',
    links: { enquiry: 'enquiryId' },
    fields: {
      form_number: t('formNumber'), student_name: joined('name', 'enquiry', 'studentName'), interested_class: joined('class', 'enquiry', 'interestedClass'), issued_on: date('dateIssued'), form_fee: num('formFee'),
      payment: e(['pending', 'paid', 'waived'], 'paymentStatus'), submitted_on: date('submissionDate'),
      verification: e(['not_submitted', 'pending_verification', 'verified', 'rejected'], 'verificationStatus'), rejection_reason: t('rejectionReason'),
    },
    show: ['form_number', 'student_name', 'interested_class', 'issued_on', 'payment', 'verification'], sort: { dateIssued: -1 }, access: { ...LEAD, reception: ALL },
  },
  {
    id: 'visitors', topic: 'visitor log', model: Visitor, base: NOT_DELETED, about: 'Visitors at the front desk.',
    fields: {
      name: name(), phone: t('contactNumber'), purpose: e(['meet_student', 'meet_staff', 'admission_enquiry', 'fee_payment', 'delivery', 'vendor', 'interview', 'other']), meeting: name('personToVisit'),
      status: e(['waiting', 'approved', 'in_meeting', 'completed', 'cancelled']), check_in: at('checkInTime'), check_out: at('checkOutTime'), pass_number: t('passNumber'),
    },
    show: ['name', 'phone', 'purpose', 'meeting', 'status', 'check_in', 'check_out'], sort: { checkInTime: -1 }, access: { ...LEAD, reception: ALL },
  },
  {
    id: 'job_candidates', topic: 'job candidates', model: Candidate, base: NOT_DELETED, about: 'People who applied for a job at the school.',
    links: { candidate: '_id' },
    fields: {
      name: name(), phone: t('mobile'), position: t('positionApplied'), department: t(), qualification: t(), experience_years: num('experienceYears'), received_on: date('dateReceived'),
      status: e(['new', 'forwarded_to_hr', 'forwarded_to_principal', 'under_review', 'interview_scheduled', 'interview_completed', 'selected', 'hold', 'rejected']),
      offered_salary: num('offeredSalary'), joining_date: date('joiningDate'),
    },
    show: ['name', 'position', 'qualification', 'experience_years', 'status'], sort: { dateReceived: -1 }, access: { ...LEAD, reception: { hide: ['offered_salary'] } },
  },
  {
    id: 'interviews', topic: 'job interviews', model: Interview, base: NOT_DELETED, about: 'Interviews with job candidates.',
    links: { candidate: 'candidateId' },
    fields: {
      candidate_name: joined('name', 'candidate', 'name'), position: joined('text', 'candidate', 'positionApplied'), scheduled_at: at('scheduledAt'), round: num(), mode: t(),
      interviewers: list('interviewerNames'), status: t(undefined, 'scheduled, completed, cancelled…'),
    },
    show: ['candidate_name', 'position', 'scheduled_at', 'round', 'mode', 'status'], sort: { scheduledAt: 1 }, access: { ...LEAD, reception: ALL },
  },
  {
    id: 'reception_tasks', topic: 'front-desk tasks', model: ReceptionTask, base: NOT_DELETED, about: 'Front-desk to-do list.',
    fields: { title: t(), description: t(), priority: t(undefined, 'low, medium, high…'), due_date: date('dueDate'), status: t(undefined, 'open, in_progress, completed…'), created_on: date('createdAt') },
    show: ['title', 'priority', 'due_date', 'status'], sort: { dueDate: 1 }, access: { ...LEAD, reception: ALL },
  },
  {
    id: 'phone_contacts', topic: 'front-desk contacts', model: FrontOfficeContact, base: NOT_DELETED, about: 'Useful phone numbers kept at the desk (vendors, police, ambulance).',
    fields: { name: name(), work: t(), phone: t(), group: e(['vendor', 'emergency', 'other']) }, show: ['name', 'work', 'phone', 'group'], sort: { name: 1 }, access: { ...LEAD, reception: ALL },
  },
  {
    id: 'desk_register', topic: 'desk registers', model: DeskRegisterEntry, base: NOT_DELETED, about: 'Front-desk registers: calls, parcels, lost and found, certificates asked for.',
    fields: { kind: e(['call', 'parcel', 'lost_found', 'certificate']), person: name('personName'), phone: t(), subject: t(), note: t(), status: e(['open', 'done']), recorded_on: date('createdAt') },
    show: ['kind', 'person', 'subject', 'status', 'recorded_on'], sort: { createdAt: -1 }, access: { ...LEAD, reception: ALL },
  },
  {
    id: 'events', topic: 'school calendar', model: SchoolEvent, base: { ...NOT_DELETED, status: { $nin: ['draft', 'cancelled'] } }, about: 'School calendar: holidays, PTMs, functions, staff meetings.',
    fields: {
      title: t(), description: t(), type: e(['holiday', 'ptm', 'examination', 'school_event', 'staff_meeting', 'fee_due_date', 'admission_event', 'general'], 'eventType'),
      start_date: date('startDate'), end_date: date('endDate'), start_time: t('startTime'), end_time: t('endTime'), location: t(), audience: list(),
    },
    show: ['title', 'type', 'start_date', 'end_date', 'start_time', 'location'], sort: { startDate: 1 }, access: EVERY_STAFF,
  },
  {
    id: 'vehicles', topic: 'school transport', model: Vehicle, base: NOT_DELETED, about: 'School buses, their routes and drivers.',
    links: { vehicle: '_id' }, fields: { vehicle_number: t('vehicleNumber'), route: t('routeName'), driver: name('driverName'), status: e(['active', 'inactive']) },
    show: ['vehicle_number', 'route', 'driver', 'status'], sort: { routeName: 1 }, access: { ...LEAD, reception: ALL },
  },
  {
    id: 'bus_students', topic: 'school transport', model: StudentTransportAssignment, about: 'Which student travels on which bus.',
    links: { student: 'studentId', vehicle: 'vehicleId' },
    fields: {
      ...studentFields, class: joined('class', 'student', 'class'), section: joined('section', 'student', 'section'),
      route: joined('text', 'vehicle', 'routeName', { label: true }), vehicle_number: joined('text', 'vehicle', 'vehicleNumber'), driver: joined('name', 'vehicle', 'driverName'),
    },
    show: ['student_name', 'class', 'section', 'route', 'vehicle_number'], access: { ...LEAD, reception: ALL },
  },
  {
    id: 'expenses', topic: 'school expenses', model: ExpenseRecord, base: NOT_DELETED, about: 'Money spent by the school (not salaries).',
    fields: { title: t(), category: e(['electricity', 'maintenance', 'fuel', 'supplies', 'other']), amount: num(), date: date(), status: e(['pending', 'approved']), payment_mode: e(PAYMENT_MODES, 'paymentMode'), notes: t() },
    show: ['title', 'category', 'amount', 'date', 'status'], sort: { date: -1 }, access: { ...LEAD, accountant: ALL },
  },
  {
    id: 'salaries', topic: 'staff salaries', model: SalaryRecord, base: NOT_DELETED, about: 'One row per staff member per month of salary. month is a name such as December, with year.',
    fields: {
      employee_name: name('employeeName'), designation: t(), month: t(), year: num(), amount: num(), status: e(['scheduled', 'pending', 'paid']), due_date: date('dueDate'), paid_on: date('paidDate'),
      payment_mode: t('paymentMode'), unpaid_leave_days: num('lwpDays'), unpaid_leave_deduction: num('lwpAmount'),
    },
    // Principals get school totals from the PAYROLL_SUMMARY report; person-wise salaries stay with admin and accounts, as on the screens.
    show: ['employee_name', 'designation', 'month', 'year', 'amount', 'status'], sort: { year: -1, dueDate: -1 }, access: { ...ADMIN, accountant: ALL },
  },
  {
    id: 'vendors', topic: 'vendors', model: Vendor, base: NOT_DELETED, about: 'Suppliers.',
    fields: { name: name(), category: t(), status: e(['active', 'inactive']), contact_person: name('contactPerson'), phone: t(), email: t(), address: t(), gst_number: t('gstNumber') },
    show: ['name', 'category', 'contact_person', 'phone', 'status'], sort: { name: 1 }, access: { ...ADMIN, accountant: ALL, operations_manager: ALL },
  },
  {
    id: 'vendor_bills', topic: 'vendor bills', model: VendorBill, base: NOT_DELETED, about: 'Bills from suppliers. Still to pay = sum of balance.',
    fields: { vendor: name('vendorName'), bill_number: t('billNumber'), description: t(), category: t(), amount: num(), paid: num('paidAmount'), balance: num(), bill_date: date('billDate'), due_date: date('dueDate'), status: e(['unpaid', 'partially_paid', 'paid']) },
    show: ['vendor', 'bill_number', 'amount', 'balance', 'due_date', 'status'], sort: { billDate: -1 }, access: { ...ADMIN, accountant: ALL },
  },
  {
    id: 'purchase_requests', topic: 'purchase requests', model: PurchaseRequest, base: NOT_DELETED, about: 'Things staff asked the school to buy.',
    fields: {
      request_number: t('requestNo'), raised_by: name('raisedByName'), department: t(), category: t(), items: list('items.name'), justification: t(),
      status: e(['pending', 'approved', 'rejected', 'converted']), requested_on: date('createdAt'),
    },
    show: ['request_number', 'raised_by', 'items', 'status', 'requested_on'], sort: { createdAt: -1 }, access: { ...LEAD, operations_manager: ALL },
  },
  {
    id: 'purchase_orders', topic: 'purchase orders', model: PurchaseOrder, base: NOT_DELETED, about: 'Orders placed with suppliers.',
    fields: { order_number: t('poNumber'), vendor: name('vendorName'), items: list('lineItems.itemName'), total: num('totalAmount'), delivery_date: date('deliveryDate'), status: e(['issued', 'partially_received', 'received', 'closed']), ordered_on: date('createdAt') },
    show: ['order_number', 'vendor', 'items', 'total', 'status', 'delivery_date'], sort: { createdAt: -1 }, access: { ...ADMIN, operations_manager: ALL },
  },
  {
    id: 'inventory', topic: 'inventory', model: InventoryItem, base: NOT_DELETED, about: 'Stock items.',
    fields: {
      item: name('itemName'), code: t('sku'), category: t(), quantity: num('qtyAvailable'), minimum: num('minStockLevel'), unit_price: num('unitPrice'), location: t('storageLocation'),
      low_stock: flag(() => ({ $lte: ['$qtyAvailable', '$minStockLevel'] }), 'at or below minimum'),
    },
    show: ['item', 'category', 'quantity', 'minimum', 'location'], sort: { itemName: 1 }, access: { ...ADMIN, operations_manager: ALL },
  },
  {
    id: 'assets', topic: 'school assets', model: Asset, base: NOT_DELETED, about: 'School equipment.',
    fields: {
      name: name(), code: t('assetId'), category: t(), location: t(), purchase_date: date('purchaseDate'), cost: num('purchaseCost'), warranty_until: date('warrantyExpiry'), amc_until: date('amcExpiry'),
      status: e(['active', 'under_repair', 'disposed']),
    },
    show: ['name', 'category', 'location', 'status'], sort: { name: 1 }, access: { ...ADMIN, operations_manager: ALL, accountant: ALL },
  },
  {
    id: 'repair_requests', topic: 'repair requests', model: FacilityRequest, base: NOT_DELETED, about: 'Facility and repair tickets. Open = status open, assigned or in_progress.',
    fields: {
      ticket: t('ticketNo'), raised_by: name('raisedByName'), issue: e(['electrical', 'plumbing', 'furniture', 'computer', 'ac', 'other'], 'issueType'), priority: e(['low', 'medium', 'high', 'urgent']), location: t(), description: t(),
      assigned_to: name('assignedToName'), status: e(['open', 'assigned', 'in_progress', 'completed', 'cancelled']), raised_on: date('createdAt'), resolved_on: date('resolvedAt'),
    },
    show: ['ticket', 'issue', 'location', 'priority', 'status', 'raised_on'], sort: { createdAt: -1 }, access: { ...ADMIN, operations_manager: ALL, accountant: ALL },
  },
];

const BY_ID = new Map(DATASETS.map((d) => [d.id, d]));

export const allDatasets = (): readonly Dataset[] => DATASETS;

/** The dataset as this role may see it, or null. The only way the rest of the brain reaches a dataset. */
export function datasetFor(id: string, role: BrainRole): { dataset: Dataset; access: Access; fields: Record<string, Field> } | null {
  const dataset = BY_ID.get(id);
  const access = dataset?.access[role];
  if (!dataset || !access) return null;
  const hidden = new Set(access.hide ?? []);
  return { dataset, access, fields: Object.fromEntries(Object.entries(dataset.fields).filter(([k]) => !hidden.has(k))) };
}

export const datasetsFor = (role: BrainRole): Dataset[] => DATASETS.filter((d) => d.access[role]);

/** Topics this role cannot see, so the model can say "not available to your login" instead of guessing. */
export const closedTopics = (role: BrainRole): string[] => {
  const open = new Set(datasetsFor(role).map((d) => d.topic));
  return [...new Set(DATASETS.map((d) => d.topic).filter((x) => !open.has(x)))];
};

const TYPE_NOTE: Partial<Record<FieldType, string>> = { number: 'num', day: 'date', date: 'date', datetime: 'date and time', bool: 'yes/no', list: 'list' };

/** Compact description of a role's datasets for the system prompt. */
export function describeCatalog(role: BrainRole): string {
  return datasetsFor(role).map((d) => {
    const { fields } = datasetFor(d.id, role)!;
    const parts = Object.entries(fields).map(([k, f]) => {
      const note = f.values ? f.values.join('|') : [TYPE_NOTE[f.type], f.about].filter(Boolean).join(', ');
      return note ? `${k}(${note})` : k;
    });
    const by = Object.keys(d.links ?? {});
    const own = role === 'teacher' && d.access.teacher?.rows ? ' [only this teacher\'s own classes or records]' : '';
    return `${d.id}: ${d.about}${own}\n  fields: ${parts.join(', ')}${by.length ? `\n  related by: ${by.join(', ')}` : ''}`;
  }).join('\n');
}
