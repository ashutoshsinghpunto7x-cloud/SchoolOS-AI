import { BookUser, CalendarDays, FileText, GraduationCap, Presentation, UserPlus, UserRoundCheck } from 'lucide-react';
import { DeskSidebar, type DeskLink, type DeskLinkGroup } from '@/components/dashboard/shell/DeskSidebar';
import { MORE_LINKS, RAIL_LINKS } from './receptionNav';

const rail = (...labels: string[]): DeskLink[] => labels.map((label) => RAIL_LINKS.find((l) => l.label === label)!);

const GROUPS: DeskLinkGroup[] = [
  { title: 'Front desk', links: [
    { label: 'Visitors', icon: UserRoundCheck, path: '/reception/visitors' },
    ...rail('Gate pass', 'Meetings', 'Call log'),
    { label: 'Contacts', icon: BookUser, path: '/reception/contacts' },
    ...rail('Parcels', 'Lost and found'),
  ] },
  { title: 'Records', links: [
    { label: 'Students', icon: GraduationCap, path: '/students' },
    { label: 'Teachers', icon: Presentation, path: '/teachers' },
    ...rail('ID cards', 'Certificates', 'Bus routes', 'Timetable'),
  ] },
  { title: 'Office', links: [
    { label: 'Admissions', icon: UserPlus, path: '/students/new' },
    ...rail('Enquiries'),
    { label: 'CVs', icon: FileText, path: '/reception/candidates' },
    ...rail('Notices'),
    { label: 'Calendar', icon: CalendarDays, path: '/calendar' },
  ] },
];
// Already in the groups above, as Admissions and CVs.
const MORE = MORE_LINKS.filter((l) => l.label !== 'New admission' && l.label !== 'All CVs');

export const ReceptionSidebar = () => <DeskSidebar label="Front desk" home="/reception" groups={GROUPS} more={MORE} />;
