import { useMemo, useState } from 'react';
import type { Student } from '@schoolos/types';
import { useClassAttendanceOverview } from '@/features/attendance/hooks/useAttendance';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { compareClasses, makeClassLabel } from '../../lib';
import { CalendarPanel } from './CalendarPanel';
import { ClassListsPanel } from './ClassListsPanel';
import { ContactsPanel } from './ContactsPanel';
import { CvsPanel } from './CvsPanel';
import { StudentPanel } from './StudentPanel';
import { VisitorsPanel } from './VisitorsPanel';

const cell = 'grid grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] min-w-0 min-h-0';

/**
 * Receptionist home on a laptop or desktop (phones keep the list layout in
 * ReceptionWorkspace). From 1280px up everything fits one screen: the bottom
 * row stretches to the window and long lists scroll inside their own card.
 * Only mounted on desktop, so phones do not fetch any of this.
 */
export function ReceptionDesktopHome({ firstName, onNavigate }: { firstName: string; onNavigate: (path: string) => void }) {
  const { data: settings } = useSchoolSettings();
  const { data: overview, isLoading } = useClassAttendanceOverview();
  const classes = useMemo(() => [...(overview?.classes ?? [])].sort(compareClasses), [overview]);
  const classLabel = useMemo(() => makeClassLabel(classes), [classes]);
  const [picked, setPicked] = useState<Student | null>(null);
  const school = settings?.schoolName ?? 'School';

  return (
    <div className="w-full bg-[#FAF9FE] px-6 pb-6 font-['DM_Sans',sans-serif]">
      {/* Small laptops: one six-column grid that scrolls. Wide screens: the two
          wrappers become rows of their own, since the rows do not share columns. */}
      <div className="grid gap-4 grid-cols-6 grid-rows-[430px] auto-rows-[353px] xl:flex xl:flex-col">
        <div className="contents xl:grid xl:gap-4 xl:h-[430px] xl:grid-cols-[minmax(0,851fr)_minmax(0,417fr)] xl:grid-rows-[minmax(0,1fr)]">
          <div className={`${cell} col-span-6 xl:col-span-1`}>
            <StudentPanel firstName={firstName} classes={classes} classLabel={classLabel} picked={picked} onPick={setPicked} school={school} onNavigate={onNavigate} />
          </div>
          <div className={`${cell} col-span-3 xl:col-span-1`}><VisitorsPanel onNavigate={onNavigate} /></div>
        </div>
        <div className="contents xl:grid xl:gap-4 xl:h-[max(353px,calc(100dvh-546px))] xl:grid-cols-[minmax(0,417fr)_minmax(0,201fr)_minmax(0,309fr)_minmax(0,309fr)] xl:grid-rows-[minmax(0,1fr)]">
          <div className={`${cell} col-span-3 xl:col-span-1`}>
            <ClassListsPanel classes={classes} classesLoading={isLoading} classLabel={classLabel} school={school} onPickStudent={setPicked} onNavigate={onNavigate} />
          </div>
          <div className={`${cell} col-span-2 xl:col-span-1`}><CvsPanel onNavigate={onNavigate} /></div>
          <div className={`${cell} col-span-2 xl:col-span-1`}><ContactsPanel settings={settings} onNavigate={onNavigate} /></div>
          <div className={`${cell} col-span-2 xl:col-span-1`}><CalendarPanel onNavigate={onNavigate} /></div>
        </div>
      </div>
    </div>
  );
}
