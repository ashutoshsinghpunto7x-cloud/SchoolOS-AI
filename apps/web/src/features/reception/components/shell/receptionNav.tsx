import type { ReactNode } from 'react';
import {
  Award, BarChart3, Bus, Calendar, CheckSquare, ClipboardCheck, Clock, DoorOpen, FileText, Megaphone, MessageSquare,
  Package, Phone, Printer, Radio, UserPlus, ZoomOut,
} from 'lucide-react';

type Icon = (props: { className?: string; strokeWidth?: number }) => ReactNode;

// lucide's id-card icon is not in the version this app ships with.
const IdCardIcon: Icon = ({ className, strokeWidth = 2 }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="5" width="20" height="14" rx="2" />
    <circle cx="8" cy="10.5" r="2" />
    <path d="M5 16c.5-1.6 1.600-2.300 3-2.300s2.500.7 3 2.300M15 10h4M15 14h4" />
  </svg>
);

export interface ReceptionLink {
  label: string;
  path: string;
  icon: Icon;
}

/** Left rail, in the order shown. Whatever does not fit the screen height moves under "More". */
export const RAIL_LINKS: ReceptionLink[] = [
  { label: 'Gate pass',      path: '/reception/gate-pass',             icon: DoorOpen },
  { label: 'Call log',       path: '/reception/register/calls',        icon: Phone },
  { label: 'Enquiries',      path: '/enquiries',                       icon: MessageSquare },
  { label: 'Meetings',       path: '/reception/visitors?tab=appointments', icon: Calendar },
  { label: 'Parcels',        path: '/reception/register/parcels',      icon: Package },
  { label: 'Lost and found', path: '/reception/register/lost-found',   icon: ZoomOut },
  { label: 'ID cards',       path: '/reception/id-cards',              icon: IdCardIcon },
  { label: 'Certificates',   path: '/reception/register/certificates', icon: Award },
  { label: 'Bus routes',     path: '/reception/bus-routes',            icon: Bus },
  { label: 'Timetable',      path: '/timetable/school',                icon: Clock },
  { label: 'Notices',        path: '/communication/agent-hub',         icon: Megaphone },
];

/** Always under "More". */
export const MORE_LINKS: ReceptionLink[] = [
  { label: 'My tasks',        path: '/reception/tasks',       icon: CheckSquare },
  { label: 'Call backs',      path: '/reception/follow-ups',  icon: Phone },
  { label: 'Attendance',      path: '/reception/attendance',  icon: ClipboardCheck },
  { label: 'Print inbox',     path: '/reception/print-inbox', icon: Printer },
  { label: 'New admission',   path: '/students/new',          icon: UserPlus },
  { label: 'Message history', path: '/communication',         icon: Radio },
  { label: 'Reports',         path: '/reception/reports',     icon: BarChart3 },
  { label: 'All CVs',         path: '/reception/candidates',  icon: FileText },
];

export const TOP_LINKS: { label: string; path: string }[] = [
  { label: 'Home',       path: '/reception' },
  { label: 'Students',   path: '/students' },
  { label: 'Teachers',   path: '/teachers' },
  { label: 'Visitors',   path: '/reception/visitors' },
  { label: 'Contacts',   path: '/reception/contacts' },
  { label: 'Admissions', path: '/students/new' },
  { label: 'CVs',        path: '/reception/candidates' },
  { label: 'Calendar',   path: '/calendar' },
];

/** The link that owns this address: the longest one it sits under. `/reception`
 *  itself only matches exactly, since every desk page starts with it. */
export function activePath(paths: string[], location: { pathname: string; search: string }): string | undefined {
  const full = location.pathname + location.search;
  return paths
    .filter((p) => p === full || p === location.pathname || (p !== '/reception' && !p.includes('?') && location.pathname.startsWith(`${p}/`)))
    .sort((a, b) => b.length - a.length)[0];
}
