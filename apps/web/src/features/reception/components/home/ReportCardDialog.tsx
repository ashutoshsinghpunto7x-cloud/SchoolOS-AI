import { useState } from 'react';
import { Printer } from 'lucide-react';
import type { FrontOfficeStudentSummary, Student } from '@schoolos/types';
import { PrintTable } from './PrintTable';
import { Dialog, Note, primaryButton } from './ui';

type ExamRow = FrontOfficeStudentSummary['exams'][number];
const pct = (v?: number) => (typeof v === 'number' ? `${Math.round(v)}%` : 'Not given');

/** Every published exam of one student, subject by subject. */
export function ReportCardDialog({ student, classLabel, exams, school, onClose }: {
  student: Student; classLabel: string; exams: ExamRow[]; school: string; onClose: () => void;
}) {
  const [examId, setExamId] = useState(exams[0]?.examId ?? '');
  const [printing, setPrinting] = useState(false);
  const exam = exams.find((e) => e.examId === examId) ?? exams[0];

  return (
    <Dialog
      wide
      title={`${student.fullName}, Class ${classLabel}`}
      onClose={onClose}
      actions={exam && (
        <button type="button" onClick={() => setPrinting(true)} className={primaryButton}>
          <Printer className="w-4 h-4" /> Print
        </button>
      )}
    >
      {!exam ? <Note>No results have been published for this student yet.</Note> : (
        <>
          {exams.length > 1 && (
            <div className="flex flex-wrap gap-2 mb-4">
              {exams.map((e) => (
                <button key={e.examId} type="button" aria-pressed={e.examId === exam.examId} onClick={() => setExamId(e.examId)}
                  className={`h-9 px-4 rounded-full text-[14px] font-semibold cursor-pointer ${e.examId === exam.examId ? 'bg-[#6A4AB9] text-white' : 'bg-[#EDE7FD] text-[#1B2A4E] hover:bg-[#E0D6FB]'}`}>
                  {e.examName}
                </button>
              ))}
            </div>
          )}
          <p className="m-0 mb-3 text-[15px] text-[#1B2A4E]">
            {exam.examName}{exam.termLabel ? `, ${exam.termLabel}` : ''}: <b>{pct(exam.overallPercentage)}</b> overall
          </p>
          <table className="w-full text-[15px] text-[#1B2A4E]">
            <thead>
              <tr className="text-left text-[13px] text-[#55607A] border-b border-[#E3DEF5]">
                <th className="py-2 font-semibold">Subject</th>
                <th className="py-2 font-semibold text-right">Marks</th>
                <th className="py-2 font-semibold text-right">Percent</th>
                <th className="py-2 font-semibold text-right">Grade</th>
              </tr>
            </thead>
            <tbody>
              {exam.subjects.map((s) => (
                <tr key={s.subject} className="border-b border-[#F0EDFA] last:border-0">
                  <td className="py-2.5 font-semibold">{s.subject}</td>
                  <td className="py-2.5 text-right tabular-nums">{s.total ?? ''}</td>
                  <td className="py-2.5 text-right tabular-nums">{pct(s.percentage)}</td>
                  <td className="py-2.5 text-right">{s.grade ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {printing && exam && (
        <PrintTable
          school={school}
          title={`${exam.examName}: ${student.fullName}`}
          subtitle={`Class ${classLabel}${student.rollNumber ? `, roll number ${student.rollNumber}` : ''}. Overall ${pct(exam.overallPercentage)}`}
          columns={['Subject', 'Marks', 'Percent', 'Grade']}
          rows={exam.subjects.map((s) => [s.subject, s.total ?? '', pct(s.percentage), s.grade ?? ''])}
          onDone={() => setPrinting(false)}
        />
      )}
    </Dialog>
  );
}
