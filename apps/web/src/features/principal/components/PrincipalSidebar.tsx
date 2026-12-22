import {
  Award, BarChart3, BookOpen, Bus, CalendarCheck, CalendarDays, ClipboardCheck, Clock, FileText, LayoutGrid, Library,
  LogOut, Mail, Megaphone, MessageSquare, Pencil, Presentation, ShieldCheck, Sparkles, Star, UserPlus, Users,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DeskSidebar, type DeskLink, type DeskLinkGroup } from '@/components/dashboard/shell/DeskSidebar';
import { usePendingLeaveRequests } from '@/features/leave-requests/hooks/useLeaveRequests';

const MORE: DeskLink[] = [
  { label: 'Class attendance', icon: CalendarCheck, path: '/attendance' },
  { label: 'Half day',         icon: LogOut,        action: 'half-day' },
  { label: 'Enquiries',        icon: MessageSquare, path: '/enquiries' },
  { label: 'Hiring',           icon: UserPlus,      path: '/principal/recruitment' },
  { label: 'Parent feedback',  icon: Star,          path: '/principal/teacher-feedback' },
  { label: 'AI hub',           icon: Sparkles,      path: '/communication/agent-hub' },
  { label: 'All sections',     icon: LayoutGrid,    action: 'all-sections' },
];

export function PrincipalSidebar() {
  const navigate = useNavigate();
  const { data: leaves } = usePendingLeaveRequests();
  const groups: DeskLinkGroup[] = [
    { links: [{ label: 'Overview', icon: BarChart3, path: '/principal/insights' }] },
    { title: 'Staff', links: [
      { label: 'Attendance', icon: ClipboardCheck, path: '/principal/attendance-scanner' },
      { label: 'Leave',      icon: CalendarCheck,  path: '/principal/leave-approvals', badge: leaves?.length },
      { label: 'Teachers',   icon: Presentation,   path: '/principal/teachers' },
      { label: 'People',     icon: Users,          path: '/principal/employees' },
      { label: 'Approvals',  icon: ShieldCheck,    path: '/principal/approvals' },
    ] },
    { title: 'Studies', links: [
      { label: 'Question bank', icon: Library,  path: '/principal/question-bank-overview' },
      { label: 'Academic plan', icon: BookOpen, path: '/principal/academic-plan' },
      { label: 'Timetable',     icon: Clock,    path: '/timetable/school' },
      { label: 'Exams',         icon: Pencil,   path: '/exams' },
      { label: 'Marks',         icon: Award,    path: '/principal/marks' },
      { label: 'Results',       icon: FileText, path: '/term-report-cards' },
    ] },
    { title: 'School', links: [
      { label: 'Messages',  icon: Mail,         path: '/messages' },
      { label: 'News',      icon: Megaphone,    path: '/principal/updates' },
      { label: 'Calendar',  icon: CalendarDays, path: '/calendar' },
      { label: 'Transport', icon: Bus,          path: '/principal/transport' },
    ] },
  ];
  return (
    <DeskSidebar label="Principal" home="/principal" groups={groups} more={MORE}
      onAction={(a) => {
        // The half-day tool is a dialog on the principal's home.
        if (a === 'half-day') navigate('/principal?half-day=1');
        if (a === 'all-sections') window.dispatchEvent(new Event('fnic:toggle-app-grid'));
      }} />
  );
}
