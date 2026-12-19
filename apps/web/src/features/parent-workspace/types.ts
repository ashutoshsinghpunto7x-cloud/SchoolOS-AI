// Mirrors the response shapes in apps/server/src/features/parent-workspace. A field
// ending in `Hi` is the Hindi of the field beside it.

import type { TermReportCard, ReportCardTemplate, SchoolSettings } from '@schoolos/types';
import type { SchoolPost, TextTranslation } from '@/features/school-posts/types';
import type { ReportCardStudentHeader } from '../term-report-cards/components/TermReportCardDocument';

export type { TextTranslation };

export interface Both {
  hi: string;
  en: string;
}

export interface ChildRef {
  _id: string;
  name: string;
  nameHi: string;
  grade: string;
  section: string;
}

export interface ChildSummary extends ChildRef {
  rollNumber?: string;
  gender?: 'male' | 'female' | 'other';
  photoUrl?: string;
  status: 'present' | 'late' | 'absent' | 'leave' | 'not_marked';
  /** When the teacher marked the child, e.g. "8:17 AM". Not the time at the gate. */
  markedAt?: string;
  attendancePercent: number;
  homeworkLeft: number;
}

export interface ScheduleEntry {
  _id: string;
  startTime: string;
  endTime: string;
  subject: string;
  subjectHi: string;
  room?: string;
  teacher?: string;
  teacherHi?: string;
  isCurrent: boolean;
  isDone: boolean;
}

export interface FeesDue {
  total: number;
  childIds: string[];
  dueDate?: string;
  overdue: boolean;
}

export interface FeedEvent {
  _id: string;
  eventType: string;
  title: string;
  description?: string;
  location?: string;
  translation?: TextTranslation;
  startDate: string;
  endDate: string;
  startTime?: string;
}

export type NotificationItem = { _id: string; read: boolean } & (
  | { kind: 'post'; postKind: SchoolPost['kind']; title: string; translation?: TextTranslation; subject?: string; subjectHi?: string; date: string }
  | { kind: 'event'; event: FeedEvent }
  | { kind: 'fee'; amount: number }
  | { kind: 'attendance'; percent: number }
  | { kind: 'marks'; subject: string; subjectHi: string; percent: number }
);

export interface ParentWorkspaceBundle {
  parent: { _id: string; name: string; nameHi: string };
  school: { name: string; logoUrl?: string };
  children: ChildSummary[];
  fees: FeesDue;
  nextEvent: FeedEvent | null;
  schedule: ScheduleEntry[];
  notifications: NotificationItem[];
}

export type ParentPost = SchoolPost & { subjectHi?: string; createdByNameHi: string };
export type HomeworkPost = ParentPost & { open: boolean; done: boolean };

export interface SchoolFeedBundle {
  child: ChildRef;
  homework: HomeworkPost[];
  news: ParentPost[];
  activities: ParentPost[];
  events: FeedEvent[];
}

export interface ContactsBundle {
  classTeacher: { name: string; nameHi: string; phone?: string } | null;
  school: { name: string; phone?: string; opens: string; closes: string };
}

export interface ExamSubjectResult {
  subject: string;
  subjectHi: string;
  total?: number;
  outOf?: number;
  percentage?: number;
  grade?: string;
  result: 'pass' | 'fail' | 'na';
  remark?: string;
}

export interface ExamResult {
  examId: string;
  examName: string;
  examNameHi: string;
  examType: string;
  year: number;
  subjects: ExamSubjectResult[];
  overallPercentage?: number;
  lastYearPercentage?: number;
}

export interface AcademicsBundle {
  child: ChildRef;
  currentYear: number;
  exams: ExamResult[];
  hasReportCard: boolean;
}

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'half_day' | 'leave_approved';

export interface AttendanceBundle {
  child: ChildRef;
  month: string;
  records: { date: string; status: AttendanceStatus; note?: string }[];
  monthSummary: { total: number; present: number; absent: number; late: number; attendanceRate: number };
  yearSummary: { total: number; present: number; absent: number; late: number; attendanceRate: number };
}

export interface UnpaidFee {
  _id: string;
  childId: string;
  label: Both;
  balance: number;
  dueDate: string;
  dueNow: boolean;
  overdue: boolean;
}

export interface FeePayment {
  _id: string;
  childId: string;
  label: Both;
  amount: number;
  date: string;
  mode: string;
  receiptNumber?: string;
}

export interface FeesBundle {
  unpaid: UnpaidFee[];
  payments: FeePayment[];
  onlinePayment: boolean;
}

export interface PaymentOrder {
  orderId: string;
  keyId: string;
  amount: number;
}

export interface PaymentResult {
  amount: number;
  paymentIds: string[];
}

export interface ReportCardBundle {
  available: boolean;
  reportCard?: TermReportCard;
  template?: ReportCardTemplate;
  student?: ReportCardStudentHeader;
  schoolSettings?: SchoolSettings;
  qrDataUri?: string;
}
