import { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import type { SchoolSettings, Student } from '@schoolos/types';
import { PrintPortal } from '@/components/exam-paper/PrintPortal';
import { useClassAttendanceOverview } from '@/features/attendance/hooks/useAttendance';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { useStudentsPaginated } from '@/features/students/hooks/useStudents';
import fnicLogo from '@/assets/illustrations/fnic-logo.jpg';
import { DeskPage } from '../components/DeskPage';
import { Note, primaryButton } from '../components/home/ui';
import { compareClasses, compareStudents, formatPhone, makeClassLabel } from '../lib';

/** Student ID cards, one class at a time: five rows of two card-holder sized cards to an A4 sheet. */
export function StudentIdCardsPage() {
  const { data: settings } = useSchoolSettings();
  const { data: overview, isLoading: classesLoading } = useClassAttendanceOverview();
  const classes = useMemo(() => [...(overview?.classes ?? [])].sort(compareClasses), [overview]);
  const classLabel = useMemo(() => makeClassLabel(classes), [classes]);
  const [chosen, setChosen] = useState('');
  const current = classes.find((c) => `${c.class}|${c.section}` === chosen) ?? classes[0];
  // Nobody in this school has section "-", so nothing loads until the classes have.
  const { data, isPlaceholderData, isError } = useStudentsPaginated({
    class: current?.class ?? '-', section: current?.section ?? '-', status: 'active', limit: 200,
  });
  const students = useMemo(
    () => (isPlaceholderData || !current ? [] : [...(data?.data ?? [])].sort(compareStudents)),
    [data, isPlaceholderData, current],
  );
  const [printing, setPrinting] = useState<Student[] | null>(null);

  return (
    <DeskPage
      title="ID cards"
      subtitle="Choose a class, then print every card or just one."
      action={
        <button type="button" disabled={students.length === 0} onClick={() => setPrinting(students)} className={primaryButton}>
          <Printer className="w-4 h-4" /> {students.length ? `Print all ${students.length} cards` : 'Print cards'}
        </button>
      }
    >
      <label className="mb-4 flex items-center gap-3 text-[15px] font-semibold text-[#1B2A4E]">
        Class
        <select value={current ? `${current.class}|${current.section}` : ''} onChange={(e) => setChosen(e.target.value)}
          className="h-11 min-w-[140px] px-4 rounded-full border border-[#D5D3E6] bg-white text-[15px] font-semibold cursor-pointer">
          {classes.map((c) => <option key={`${c.class}|${c.section}`} value={`${c.class}|${c.section}`}>{classLabel(c.class, c.section)}</option>)}
        </select>
      </label>

      {students.length === 0 ? (
        <Note>{isError ? 'Students could not be loaded.' : classesLoading || isPlaceholderData || (current && !data) ? 'Loading students…' : 'No students in this class yet.'}</Note>
      ) : (
        <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(325px,1fr))]">
          {students.map((s) => (
            <button key={s._id} type="button" onClick={() => setPrinting([s])} title={`Print ${s.fullName}’s card`}
              className="justify-self-start rounded-[12px] text-left cursor-pointer hover:shadow-[0_10px_26px_-10px_rgba(27,42,78,0.45)] transition-shadow">
              <IdCard student={s} label={classLabel(s.class, s.section)} settings={settings} />
            </button>
          ))}
        </div>
      )}

      {printing && (
        <PrintPortal onDone={() => setPrinting(null)}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1mm 4mm' }}>
            {printing.map((s) => <IdCard key={s._id} student={s} label={classLabel(s.class, s.section)} settings={settings} />)}
          </div>
        </PrintPortal>
      )}
    </DeskPage>
  );
}

// Sized in millimetres so the printed card matches a standard 85.6 x 54 mm holder.
function IdCard({ student, label, settings }: { student: Student; label: string; settings?: SchoolSettings }) {
  const phone = settings?.reportCardBranding?.phone;
  const address = settings?.reportCardBranding?.address;
  const rows: [string, string | undefined][] = [
    ['Class', `${label}${student.rollNumber ? `, roll ${student.rollNumber}` : ''}`],
    ['Adm. no.', student.admissionNumber],
    ['Parent', student.fatherName || student.motherName],
    ['Phone', formatPhone(student.parentPhone)],
  ];
  return (
    <div style={{
      width: '85.6mm', height: '54mm', boxSizing: 'border-box', border: '1px solid #1B2A4E', borderRadius: 12, overflow: 'hidden', background: '#fff', color: '#1B2A4E',
      fontFamily: 'DM Sans, Arial, sans-serif', display: 'flex', flexDirection: 'column', breakInside: 'avoid', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact',
    }}>
      <div style={{ background: '#1B2A4E', color: '#fff', height: '12mm', padding: '0 3mm', display: 'flex', alignItems: 'center', gap: '2mm' }}>
        <img src={settings?.logoUrl || fnicLogo} alt="" style={{ width: '9mm', height: '9mm', borderRadius: '50%', objectFit: 'contain', background: '#fff' }} />
        <b style={{ fontSize: 12, lineHeight: 1.15 }}>{settings?.schoolName ?? ''}</b>
      </div>
      <div style={{ flex: 1, display: 'flex', gap: '3mm', padding: '2.5mm 3mm', minHeight: 0 }}>
        {student.photoUrl
          ? <img src={student.photoUrl} alt="" style={{ width: '21mm', height: '26mm', objectFit: 'cover', borderRadius: 6 }} />
          : <div style={{ width: '21mm', height: '26mm', flexShrink: 0, border: '1px dashed #8A93A8', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: '#55607A' }}>Photo</div>}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.2, marginBottom: 4 }}>{student.fullName}</div>
          {rows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} style={{ fontSize: 10.5, lineHeight: 1.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{k}: <b>{v}</b></div>
          ))}
        </div>
      </div>
      <div style={{ fontSize: 8, lineHeight: 1.3, padding: '0 3mm 1.5mm', textAlign: 'center', maxHeight: '7mm', overflow: 'hidden' }}>
        {[address, phone && `Phone ${formatPhone(phone)}`].filter(Boolean).join('. ')}
      </div>
    </div>
  );
}
