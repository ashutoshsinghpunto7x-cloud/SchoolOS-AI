import type { ClassAttendanceOverviewRow, FrontOfficeContact, FrontOfficeContactGroup, Student, VisitorPurpose } from '@schoolos/types';

export const HEADING_FONT = "font-['Baloo_2','DM_Sans',sans-serif]";

/** 9800000014 -> "98000 00014". Short helplines and anything unusual stay as typed. */
export function formatPhone(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
  return digits.length === 10 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : phone;
}
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;

export const VISIT_LABEL: Record<VisitorPurpose, string> = {
  meet_student: 'Parent', meet_staff: 'Staff meeting', admission_enquiry: 'Admission', fee_payment: 'Fee payment',
  delivery: 'Delivery', vendor: 'Supplier', interview: 'Interview', other: 'Visitor',
};

// ── Contacts ─────────────────────────────────────────────────────────────────

export type ContactFilter = 'all' | FrontOfficeContactGroup;
export const CONTACT_FILTERS: { value: ContactFilter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'vendor', label: 'Vendors' },
  { value: 'emergency', label: 'Emergency' }, { value: 'other', label: 'Others' },
];

export function filterContacts(contacts: FrontOfficeContact[], filter: ContactFilter, query: string): FrontOfficeContact[] {
  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  return contacts.filter((c) =>
    (filter === 'all' || c.group === filter) &&
    (!q || c.name.toLowerCase().includes(q) || !!c.work?.toLowerCase().includes(q)
      || (!!digits && c.phone.replace(/\D/g, '').includes(digits))));
}

// ── Classes ──────────────────────────────────────────────────────────────────

const PRE_PRIMARY = ['play', 'playgroup', 'pg', 'mont', 'montessori', 'nur', 'nursery', 'prep', 'kg', 'lkg', 'ukg'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/** Nursery to Class 12 in school order; plain string sorting puts IX before V. */
function classRank(cls: string): number {
  const pre = PRE_PRIMARY.indexOf(cls.trim().toLowerCase());
  if (pre >= 0) return pre;
  const roman = ROMAN.indexOf(cls.trim().toUpperCase());
  if (roman >= 0) return 101 + roman;
  const n = parseInt(cls, 10);
  return Number.isFinite(n) ? 100 + n : 1000;
}
export const compareClasses = (a: { class: string; section: string }, b: { class: string; section: string }) =>
  classRank(a.class) - classRank(b.class) || a.class.localeCompare(b.class) || a.section.localeCompare(b.section);

/** "6A" for 6 / A, "VI A" for names that would run together, and just "6" when the class has one section. */
export function makeClassLabel(rows: Pick<ClassAttendanceOverviewRow, 'class' | 'section'>[]) {
  const sections = new Map<string, number>();
  rows.forEach((r) => sections.set(r.class, (sections.get(r.class) ?? 0) + 1));
  return (cls: string, section: string): string => {
    if (!section || sections.get(cls) === 1) return cls;
    return /^\d+$/.test(cls) ? `${cls}${section}` : `${cls} ${section}`;
  };
}

/** "Class 6a", "6-A" and "6 a" all find class 6A; "class 6" finds every section of 6. */
export function matchClassQuery(
  query: string,
  rows: Pick<ClassAttendanceOverviewRow, 'class' | 'section'>[],
): { class: string; section?: string } | null {
  const norm = (s: string) => s.toLowerCase().replace(/[\s-]/g, '');
  const q = norm(query.trim().replace(/^class\b/i, ''));
  if (!q) return null;
  const exact = rows.find((r) => norm(r.class + r.section) === q);
  if (exact) return { class: exact.class, section: exact.section };
  const whole = rows.find((r) => norm(r.class) === q);
  return whole ? { class: whole.class } : null;
}

const rollNumber = (s: Student) => {
  const n = parseInt(s.rollNumber ?? '', 10);
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
};

/** Register order: roll number, then name. */
export const compareStudents = (a: Student, b: Student) =>
  rollNumber(a) - rollNumber(b) || a.fullName.localeCompare(b.fullName);
