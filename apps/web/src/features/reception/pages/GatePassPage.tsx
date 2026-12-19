import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import type { Student } from '@schoolos/types';
import { PrintPortal } from '@/components/exam-paper/PrintPortal';
import { EmergencyHalfDayLeaveCard } from '@/features/attendance/components/EmergencyHalfDayLeaveCard';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { useStudent } from '@/features/students/hooks/useStudents';
import { DeskPage } from '../components/DeskPage';
import { Note, primaryButton } from '../components/home/ui';
import { formatPhone } from '../lib';

interface Leave { student: Student; reason: string; timeOut: string }

/** Let a student leave early: records the half day, then prints the slip for the gate. */
export function GatePassPage() {
  const [params] = useSearchParams();
  const studentId = params.get('student') ?? '';
  const { data: student, isLoading } = useStudent(studentId);
  const [leave, setLeave] = useState<Leave | null>(null);
  const [printing, setPrinting] = useState(false);

  return (
    <DeskPage title="Gate pass" subtitle="For a student who has to leave before school ends.">
      {leave && (
        <div role="status" className="mb-4 rounded-[20px] bg-[#D3F0DC] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <p className="m-0 text-[15px] text-[#1B2A4E]"><b>{leave.student.fullName}</b> can leave at {leave.timeOut}. Print the pass for the gate.</p>
          <button type="button" onClick={() => setPrinting(true)} className={primaryButton}><Printer className="w-4 h-4" /> Print pass</button>
        </div>
      )}
      {/* Keyed by student so opening it for someone else starts a fresh form. */}
      {studentId && isLoading
        ? <Note>Loading student…</Note>
        : <EmergencyHalfDayLeaveCard key={student?._id ?? 'none'} initialStudent={student} onApproved={setLeave} />}
      {printing && leave && <GatePassSlip leave={leave} onDone={() => setPrinting(false)} />}
    </DeskPage>
  );
}

function GatePassSlip({ leave: { student, reason, timeOut }, onDone }: { leave: Leave; onDone: () => void }) {
  const { user } = useAuth();
  const { data: settings } = useSchoolSettings();
  const rows: [string, string][] = [
    ['Student', student.fullName],
    ['Class', `${student.class} ${student.section}${student.rollNumber ? `, roll number ${student.rollNumber}` : ''}`],
    ['Date', new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })],
    ['Leaving at', timeOut],
    ['Reason', reason],
    ['Parent', [student.fatherName || student.motherName, formatPhone(student.parentPhone)].filter(Boolean).join(', ')],
    ['Issued by', user ? `${user.firstName} ${user.lastName}` : ''],
  ];
  return (
    <PrintPortal onDone={onDone}>
      <div style={{ width: '120mm', margin: '0 auto', border: '2px solid #000', borderRadius: 10, padding: '8mm', fontFamily: 'DM Sans, Arial, sans-serif', color: '#000' }}>
        <div style={{ textAlign: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>{settings?.schoolName ?? 'School'}</div>
          <div style={{ fontSize: 15, fontWeight: 600 }}>Gate pass</div>
        </div>
        <table style={{ width: '100%', fontSize: 14 }}>
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label}><td style={{ padding: '4px 8px 4px 0', verticalAlign: 'top' }}>{label}</td><td style={{ padding: '4px 0', fontWeight: 600 }}>{value}</td></tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '16mm', fontSize: 12 }}>
          <span>Parent’s signature</span><span>Office signature</span>
        </div>
      </div>
    </PrintPortal>
  );
}
