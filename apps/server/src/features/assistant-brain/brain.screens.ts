import { NAVIGATION_TARGETS } from '../principal-assistant/navigation.targets';
import type { BrainRole } from './brain.scope';

// ── What each dashboard can open, and how to do things in it ─────────────────
// Used for "how do I…", "where is…" and "open…". The model picks from this list
// only, so it can neither invent a screen nor send someone to another role's page.
// Mirrors apps/web/src/features/companion/companionConfigs.ts and teacherFaq.ts.

export interface Screen { id: string; path: string; label: string; hint: string }
export interface HowTo { q: string; a: string; path?: string }

const s = (path: string, label: string, hint: string): Screen => ({ id: path.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '_') || 'home', path, label, hint });

const TEACHER: Screen[] = [
  s('/teacher', 'Home', "Today's classes, attendance to mark and your schedule."),
  s('/teacher/classes', 'My Classes', 'Open a class to take attendance or see its students.'),
  s('/teacher/attendance', 'Attendance', 'Mark each student present or absent, then save.'),
  s('/teacher/behavior', 'Behaviour notes', 'Note good work or concerns for a student.'),
  s('/teacher/history', 'History', "Attendance and work you've already submitted."),
  s('/teacher/timetable', 'Timetable', 'Your periods for the week.'),
  s('/teacher/messages', 'Messages', 'Messages from the principal and staff.'),
  s('/teacher/marks', 'Marks', 'Enter marks for your exams and tests.'),
  s('/teacher/updates', 'Homework & Activities', 'Post homework and class activities for parents.'),
  s('/teacher/question-bank', 'Question Bank', 'Photograph a chapter, then build papers from it.'),
  s('/teacher/academic-plan', 'Academic Plan', 'Your term plan, week by week.'),
  s('/teacher/worksheet-generator', 'Worksheets', 'Make a worksheet for any chapter.'),
  s('/term-report-cards', 'Report Cards', 'Term report cards for your class: the ones parents see.'),
  s('/teacher/add-student', 'Add Student', 'Add a new student to your class.'),
  s('/teacher/profile', 'My Profile', 'Your details and password.'),
  s('/teacher/id-card', 'ID Card', 'Your staff ID card.'),
];

const ACCOUNTANT: Screen[] = [
  s('/accountant', 'Accounts Home', "Today's collections and what needs attention."),
  s('/accountant/collect-fee', 'Collect Fee', 'Take a fee payment and print the receipt.'),
  s('/accountant/pending-fees', 'Pending Fees', 'Families with fees still due.'),
  s('/accountant/fee-records', 'Fee Records', 'Every fee payment received.'),
  s('/accountant/fee-structure', 'Fee Structure', 'Set the fees for each class.'),
  s('/accountant/student-directory', 'Students', 'Look up any student and their fee status.'),
  s('/accountant/teachers', 'Teachers', 'Teacher records and salary details.'),
  s('/accountant/employees', 'Employees', 'Every staff member in one list.'),
  s('/accountant/salary', 'Salary', 'Monthly salary sheet, with leave deductions.'),
  s('/accountant/expenses', 'Expenses', 'Record and review school spending.'),
  s('/accountant/vendors', 'Vendors', 'Suppliers, their bills and payments.'),
  s('/accountant/facility-requests', 'Facility Requests', 'Repairs and facility needs raised by staff.'),
  s('/accountant/reports', 'Reports', 'Financial reports and summaries.'),
  s('/import', 'Data Import', 'Bring in records from a spreadsheet.'),
  s('/classes', 'Classes', 'Classes and sections in the school.'),
  s('/messages', 'Messages', 'Messages with staff.'),
];

const OPERATIONS: Screen[] = [
  s('/operations', 'Operations Home', 'Purchases, stock and facility work at a glance.'),
  s('/operations/attendance', 'Staff Attendance', "Who's in today, from the QR scanner."),
  s('/operations/purchase-requests', 'Purchase Requests', 'Requests from staff waiting to be bought.'),
  s('/operations/purchase-orders', 'Purchase Orders', 'Orders placed with vendors and their status.'),
  s('/operations/inventory', 'Inventory', "What's in stock and what's running low."),
  s('/operations/assets', 'Assets', 'School equipment and where it is.'),
  s('/operations/facility-requests', 'Facility Requests', 'Repairs and maintenance to arrange.'),
];

const COORDINATOR: Screen[] = [
  s('/coordinator', 'Dashboard', 'Syllabus and calendar setup at a glance.'),
  s('/coordinator/academic-plan', 'Academic Plan', 'How far each class has got through the syllabus.'),
  s('/coordinator/syllabus', 'Syllabus Setup', 'Chapters for every class and subject.'),
  s('/coordinator/calendar', 'Academic Calendar', 'Term dates, holidays and exam weeks.'),
  s('/exams', 'Exams', 'Exam and unit test schedules.'),
];

const RECEPTION: Screen[] = [
  s('/reception', 'Front Desk', "Visitors, enquiries and today's front-desk tasks."),
  s('/reception/visitors', 'Visitor Log', 'Check visitors in and out, and print passes.'),
  s('/reception/contacts', 'Contacts', 'Phone numbers of vendors, police, ambulance and others.'),
  s('/reception/gate-pass', 'Gate Pass', 'Let a student leave early and print the pass.'),
  s('/reception/register/calls', 'Call Log', 'Phone calls received at the desk.'),
  s('/reception/register/parcels', 'Parcels', 'Deliveries kept at the desk.'),
  s('/reception/register/lost-found', 'Lost and Found', 'Things handed in at the desk.'),
  s('/reception/register/certificates', 'Certificates', 'Certificates parents have asked for.'),
  s('/reception/id-cards', 'Student ID Cards', 'Print ID cards for a class.'),
  s('/reception/bus-routes', 'Bus Routes', 'Which student travels on which bus.'),
  s('/reception/attendance', 'Attendance Records', 'Print attendance registers for any dates.'),
  s('/reception/tasks', 'Tasks', 'Your front-desk to-do list.'),
  s('/reception/follow-ups', 'Follow-ups', 'Enquiry calls due today and missed ones.'),
  s('/reception/candidates', 'Candidates', 'CVs and interview tracking.'),
  s('/reception/reports', 'Front Office Reports', 'Visitor, enquiry and admission reports.'),
  s('/enquiries', 'Admissions', 'Admission enquiries and where each family is.'),
  s('/students', 'Students', 'Every student record.'),
  s('/teachers', 'Teachers', 'Teacher records.'),
  s('/attendance', 'Attendance', 'Class attendance registers.'),
  s('/fees', 'Fees', 'Fee collection and dues.'),
  s('/calendar', 'Calendar', 'School events and holidays.'),
  s('/timetable', 'Timetable', 'Class timetables.'),
  s('/communication', 'Communication', 'Messages to parents and students.'),
  s('/messages', 'Messages', 'Messages with staff.'),
];

const ADMIN_ONLY: Screen[] = [
  s('/reports', 'Reports', 'School reports you can build and save.'),
  s('/classes', 'Classes & Sections', 'Set up classes and sections.'),
  s('/exams', 'Exams', 'Exam and unit test schedules.'),
  s('/report-card-templates', 'Report Card Templates', 'How report cards are laid out.'),
  s('/term-report-cards', 'Report Cards', 'Term report cards for every class.'),
  s('/teacher-logins', 'Teacher Logins', 'Create and reset teacher logins.'),
  s('/automation', 'Automation', 'Automatic messages and workflows.'),
  s('/import', 'Data Import', 'Bring in records from a spreadsheet.'),
  s('/integrations', 'Integrations', 'Connected apps and services.'),
  s('/administration', 'Administration', 'School-wide settings.'),
  s('/transport', 'Transport', 'Buses, routes and drivers.'),
  s('/admin/employees', 'Employees', 'Every staff member in one list.'),
  s('/admin/attendance-qr', 'Staff Attendance', 'QR attendance for staff.'),
  s('/admin/id-cards', 'ID Cards', 'Print staff ID cards.'),
  s('/admin/qr-management', 'QR Management', 'Attendance QR codes.'),
  s('/admin/payroll', 'Payroll', 'Monthly payroll runs.'),
];

const LEADERSHIP: Screen[] = NAVIGATION_TARGETS.map((n) => ({ id: n.id.toLowerCase(), path: n.path, label: n.label, hint: n.description.replace(/; Hindi:.*$/, '') }));

const SCREENS: Record<BrainRole, Screen[]> = {
  principal: LEADERSHIP, incharge: LEADERSHIP, admin: [...RECEPTION, ...ADMIN_ONLY], teacher: TEACHER, accountant: ACCOUNTANT,
  reception: RECEPTION, operations_manager: OPERATIONS, academic_coordinator: COORDINATOR,
};

const TEACHER_HOW_TO: HowTo[] = [
  { q: 'How do I mark attendance?', a: "Open Attendance (or pick a class from My Classes), choose the class and mark each student as present, absent or late, then save. Parents of absent students can be notified automatically.", path: '/teacher/attendance' },
  { q: 'I marked attendance wrongly. Can I change it?', a: "Same-day attendance can be corrected until the cut-off time your principal has set. Past dates are view-only for teachers — ask your principal to correct an older day." },
  { q: 'Where can I see attendance I already submitted?', a: 'History keeps every attendance register you have submitted. Open a date to see who was present or absent.', path: '/teacher/history' },
  { q: 'How do I record a behaviour note for a student?', a: 'Open Behaviour notes, pick the student, choose whether it is good work or a concern, add a short note and save.', path: '/teacher/behavior' },
  { q: 'How do I enter marks for an exam?', a: "Open Marks, choose the class, section, subject and exam, then type each student's marks and save.", path: '/teacher/marks' },
  { q: 'Can I fill marks from a photo or by speaking?', a: "Yes. The Marks entry screen can fill marks from a photo of your marks sheet or from your voice. Always check the numbers it fills in before saving.", path: '/teacher/marks' },
  { q: 'How do I check and finish report cards?', a: "Term Report Cards are the cards parents see. Open your class, tap Generate all once marks are in, and check any card marked 'items to review'. The principal publishes them to parents.", path: '/term-report-cards' },
  { q: 'How do I add a new student to my class?', a: 'Open Add Student and fill in the details — just a full name is enough to start taking attendance. Roll number, date of birth and phone can be added later.', path: '/teacher/add-student' },
  { q: 'How do I plan what to teach?', a: "Open Academic Plan, pick the class and subject, then tap Generate my plan. It builds a day-by-day plan from the syllabus, school calendar and exam dates.", path: '/teacher/academic-plan' },
  { q: 'Where is my term plan, week by week?', a: "Academic Plan shows your term. The Week tab lists each day (holidays included) and the Month tab gives a quick roll-up of every week — tap a week to jump into it.", path: '/teacher/academic-plan' },
  { q: 'How do I mark a chapter as completed?', a: 'Open Academic Plan, pick the class and subject, and tap Completed on each lesson once you have taught it. The Syllabus progress bar updates as you go.', path: '/teacher/academic-plan' },
  { q: 'Where can I see my timetable?', a: 'Timetable shows your periods for the week, with the class and subject for each one.', path: '/teacher/timetable' },
  { q: 'How do I add questions to the Question Bank?', a: "Open Question Bank and photograph the chapter pages with the capture option. Give the chapter its proper name — questions are read from your photos and saved under that chapter.", path: '/teacher/question-bank' },
  { q: 'How do I make a question paper?', a: "In Question Bank, start a question paper, pick the chapters, set how many marks you want from each difficulty level, and generate it. You can review and print it.", path: '/teacher/question-bank' },
  { q: 'How do I make a worksheet?', a: 'Open Worksheets, pick the class, subject and chapter, and generate. You can review it and print it.', path: '/teacher/worksheet-generator' },
  { q: 'Where are my messages from the principal?', a: 'Messages holds everything sent to you by the principal and staff. Unread ones are highlighted.', path: '/teacher/messages' },
  { q: 'How do I change my password or details?', a: 'Open My Profile to update your details and change your password.', path: '/teacher/profile' },
  { q: 'Where is my staff ID card?', a: 'ID Card shows your staff ID card, which you can view and print.', path: '/teacher/id-card' },
  { q: "I can't log in, or my classes aren't showing.", a: "Your login is linked to your teacher record by your email. If you can't sign in, or your classes and subjects are missing, ask your school office to check that your email and class assignments are set up — then contact support if it still isn't fixed." },
];

export const screensFor = (role: BrainRole): readonly Screen[] => SCREENS[role];
export const howToFor = (role: BrainRole): readonly HowTo[] => (role === 'teacher' ? TEACHER_HOW_TO : []);
