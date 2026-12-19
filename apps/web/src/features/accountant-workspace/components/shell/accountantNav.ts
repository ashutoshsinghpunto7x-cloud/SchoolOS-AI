import {
  Banknote, Building2, BusFront, CalendarDays, Clock, Download, FileText, GraduationCap, IndianRupee, List, Mail,
  ScrollText, Store, Tag, Undo2, Upload, Users, CreditCard, LayoutGrid, type LucideIcon,
} from 'lucide-react';
import { ReceiptIcon } from './ReceiptIcon';

export interface AccountantLink {
  label: string;
  icon: LucideIcon | typeof ReceiptIcon;
  path?: string;
  /** Opens something in place of a page. */
  action?: 'concession' | 'download';
}

/** Left rail, in the order shown. Whatever does not fit the screen height moves under "More". */
export const RAIL_LINKS: AccountantLink[] = [
  { label: 'Collect fee', icon: IndianRupee, path: '/accountant/collect-fee' },
  { label: 'Receipts',    icon: ReceiptIcon, path: '/accountant/receipts' },
  { label: 'Fee plans',   icon: List,        path: '/accountant/fee-structure' },
  { label: 'Concessions', icon: Tag,         action: 'concession' },
  { label: 'Bus fees',    icon: BusFront,    path: '/accountant/pending-fees?head=transport' },
  { label: 'Cheques',     icon: CreditCard,  path: '/accountant/receipts?mode=cheque' },
  { label: 'Refunds',     icon: Undo2,       path: '/accountant?tab=invoice&purpose=Fee%20refund' },
  { label: 'Vendors',     icon: Store,       path: '/accountant/vendors' },
  { label: 'Payslips',    icon: FileText,    path: '/accountant/salary' },
  { label: 'Messages',    icon: Mail,        path: '/messages' },
  { label: 'Download',    icon: Download,    action: 'download' },
];

/** Always under "More". */
export const MORE_LINKS: AccountantLink[] = [
  { label: 'Fee records',       icon: ScrollText,    path: '/accountant/fee-records' },
  { label: 'Pending fees',      icon: Clock,         path: '/accountant/pending-fees' },
  { label: 'Other payment',     icon: Banknote,      path: '/accountant?tab=other-payment' },
  { label: 'Students',          icon: GraduationCap, path: '/accountant/student-directory' },
  { label: 'Employees',         icon: Users,         path: '/accountant/employees' },
  { label: 'Facility requests', icon: Building2,     path: '/accountant/facility-requests' },
  { label: 'Classes',           icon: LayoutGrid,    path: '/classes' },
  { label: 'Import a file',     icon: Upload,        path: '/import' },
  { label: 'Calendar',          icon: CalendarDays,  path: '/calendar' },
];

export const TOP_LINKS: { label: string; path: string }[] = [
  { label: 'Home',     path: '/accountant' },
  { label: 'Fees',     path: '/accountant/pending-fees' },
  { label: 'Invoices', path: '/accountant?tab=invoice' },
  { label: 'Expenses', path: '/accountant/expenses' },
  { label: 'Salaries', path: '/accountant/salary' },
  { label: 'Reports',  path: '/accountant/reports' },
];

/** The one link that owns this address. A link with a "?" needs those same values in the address. */
export function activePath(links: { path?: string }[], location: { pathname: string; search: string }): string | undefined {
  const here = new URLSearchParams(location.search);
  return links
    .flatMap((l) => (l.path ? [l.path] : []))
    .filter((path) => {
      const [pathname, query] = path.split('?');
      if (query) {
        return pathname === location.pathname && [...new URLSearchParams(query)].every(([k, v]) => here.get(k) === v);
      }
      if (pathname === '/accountant') return location.pathname === pathname && !here.get('tab');
      return location.pathname === pathname || location.pathname.startsWith(`${pathname}/`);
    })
    .sort((a, b) => b.length - a.length)[0];
}
