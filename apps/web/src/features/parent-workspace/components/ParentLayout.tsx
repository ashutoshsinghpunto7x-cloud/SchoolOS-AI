import type { ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useParentLang, ParentLangProvider } from '../lib/ParentLangContext';
import { useSheet, type SheetName } from '../hooks/useSheet';
import { HomeworkSheet } from '../sheets/HomeworkSheet';
import { AttendanceSheet } from '../sheets/AttendanceSheet';
import { ContactSheet } from '../sheets/ContactSheet';
import { LeaveSheet } from '../sheets/LeaveSheet';
import { MoreSheet } from '../sheets/MoreSheet';
import { NotificationsSheet } from '../sheets/NotificationsSheet';
import { AskSheet } from '../sheets/AskSheet';
import { TimetableSheet } from '../sheets/TimetableSheet';
import { ProfileSheet } from '../sheets/ProfileSheet';
import { ParentBottomNav } from './ParentBottomNav';
import { Sheet } from './Sheet';

function SheetHost() {
  const { t } = useParentLang();
  const { current, close } = useSheet();
  if (!current) return null;
  const sheets: Record<SheetName, { title: string; body: ReactNode }> = {
    homework: { title: t('होमवर्क', 'Homework'), body: <HomeworkSheet /> },
    attendance: { title: t('हाज़िरी', 'Attendance'), body: <AttendanceSheet /> },
    contact: { title: t('स्कूल से संपर्क', 'Contact school'), body: <ContactSheet /> },
    leave: { title: t('छुट्टी माँगें', 'Ask for leave'), body: <LeaveSheet /> },
    more: { title: t('और', 'More'), body: <MoreSheet /> },
    notifications: { title: t('सूचनाएँ', 'Notifications'), body: <NotificationsSheet /> },
    ask: { title: t('बच्चे के बारे में पूछें', 'Ask about your child'), body: <AskSheet /> },
    timetable: { title: t('आज की पढ़ाई', "Today's classes"), body: <TimetableSheet /> },
    profile: { title: t('आपका अकाउंट', 'Your account'), body: <ProfileSheet /> },
  };
  return <Sheet key={current} title={sheets[current].title} onClose={close}>{sheets[current].body}</Sheet>;
}

function Shell() {
  const { pathname } = useLocation();
  // A running test fills the screen; leaving it by accident would lose the attempt.
  const inTest = /^\/parent\/tests\/[^/]+\/take/.test(pathname);
  return (
    <div className="min-h-full flex-1 bg-[#E6EFFB] text-[#1B2A4E] font-['DM_Sans','Poppins',sans-serif] print:bg-white">
      <div className={inTest ? undefined : 'pb-[calc(112px+env(safe-area-inset-bottom))] print:pb-0'}>
        <Outlet />
      </div>
      {!inTest && <ParentBottomNav />}
      <SheetHost />
    </div>
  );
}

export function ParentLayout() {
  return (
    <ParentLangProvider>
      <Shell />
    </ParentLangProvider>
  );
}
