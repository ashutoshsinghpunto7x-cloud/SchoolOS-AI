import { BEHAVIOUR_REMARK_OPTIONS, type BehaviourRemarkKey } from '@schoolos/types';
import { useEffect, useId, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Printer, Loader2, AlertTriangle, CheckCircle2, Send, Pencil, RefreshCw } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { isPrincipalRole } from '@/features/auth/utils/roleHome';
import { useStudent } from '@/features/students/hooks/useStudents';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { useReportCardTemplateByClassYear } from '@/features/report-card-templates/hooks/useReportCardTemplate';
import {
  useTermReportCardByStudentYear, useGenerateTermReportCard, useTermReportCardQr,
  useUpdateTermReportCard, useUpdateTermReportCardSkills, usePublishTermReportCard, useReopenTermReportCard,
} from '../hooks/useTermReportCard';
import { TermReportCardDocument } from '../components/TermReportCardDocument';
import { TermReportCardWithPersonality } from '../components/PersonalitySheet';
import { ScaledDocumentViewport, ZoomControls } from '@/components/exam-paper/ScaledDocumentViewport';

export function TermReportCardPreviewPage() {
  const { cls = '', academicYear = '', studentId = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canPublish = user?.role === 'admin' || isPrincipalRole(user?.role);
  const [printing, setPrinting] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [remarkDraft, setRemarkDraft] = useState<string | null>(null);
  const [editingMarks, setEditingMarks] = useState(false);
  const [editingAttendance, setEditingAttendance] = useState(false);
  const [editingSkills, setEditingSkills] = useState(false);
  const [warningsOpen, setWarningsOpen] = useState(false);
  const printAreaId = `term-report-card-print-${useId().replace(/[:]/g, '')}`;

  const { data: student, isLoading: studentLoading } = useStudent(studentId);
  const { data: schoolSettings } = useSchoolSettings();
  const { data: template, isLoading: templateLoading } = useReportCardTemplateByClassYear(cls, academicYear);
  const { data: existingCard, isLoading: cardLoading, isFetched } = useTermReportCardByStudentYear(studentId, academicYear);
  const generate = useGenerateTermReportCard();
  const { data: qr } = useTermReportCardQr(existingCard?._id ?? '');

  const card = existingCard;
  const updateCard = useUpdateTermReportCard(card?._id ?? '');
  const updateSkills = useUpdateTermReportCardSkills(card?._id ?? '');
  const publish = usePublishTermReportCard(card?._id ?? '');
  const reopen = useReopenTermReportCard(card?._id ?? '');

  // Publishing a card that still has items to review needs a reason; a stale
  // card must be regenerated first (the server enforces both).
  const handlePublish = () => {
    const current = card ?? generate.data;
    if (!current) return;
    if (current.isStale) {
      window.alert('Marks changed since this card was made. Regenerate it before publishing.');
      return;
    }
    if (current.warnings.length > 0) {
      const reason = window.prompt(`This card still has ${current.warnings.length} item(s) to review. Publish anyway? Give a reason:`);
      if (!reason || reason.trim().length < 3) return;
      publish.mutate({ acknowledgeWarnings: true, reason: reason.trim() });
      return;
    }
    publish.mutate();
  };
  const handleReopen = () => {
    const reason = window.prompt('Reopen this published card for changes? Parents will not see it until you publish it again. Reason:');
    if (!reason || reason.trim().length < 3) return;
    reopen.mutate(reason.trim());
  };

  useEffect(() => {
    if (isFetched && !existingCard && !generate.isPending && !generate.isSuccess) {
      generate.mutate({ studentId, academicYear });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFetched, existingCard]);

  const resolvedCard = card ?? generate.data;

  useEffect(() => {
    if (!printing) return;
    const reset = () => { setPrinting(false); window.removeEventListener('afterprint', reset); };
    window.addEventListener('afterprint', reset);
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => window.print()); });
    return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); window.removeEventListener('afterprint', reset); };
  }, [printing]);

  const loading = studentLoading || templateLoading || cardLoading || (!resolvedCard && generate.isPending);

  if (loading || !student || !template) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#FBF8F3]">
        <Loader2 className="w-6 h-6 text-[#254A9A] animate-spin" />
        <p className="text-sm text-gray-500">{generate.isPending ? 'Generating report card…' : 'Loading…'}</p>
      </div>
    );
  }

  if (!resolvedCard) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#FBF8F3] px-6 text-center">
        <AlertTriangle className="w-8 h-8 text-amber-500" />
        <p className="text-sm font-semibold text-gray-700">Couldn't generate this report card</p>
        <p className="text-xs text-gray-500 max-w-sm">{generate.error instanceof Error ? generate.error.message : 'Make sure the report card template for this class is published.'}</p>
        <button type="button" onClick={() => generate.mutate({ studentId, academicYear })} className="mt-2 h-9 px-4 rounded-lg bg-[#1C2B4A] text-white text-sm font-semibold">
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F0F1F5] dark:bg-transparent">
      {printing && (
        <style>{`
          @page { size: A4 landscape; margin: 0; }
          @media print {
            body * { visibility: hidden; }
            #${printAreaId}, #${printAreaId} * { visibility: visible; }
            #${printAreaId} { position: absolute; top: 0; left: 0; }
          }
        `}</style>
      )}

      <div className="print:hidden sticky top-0 z-10 bg-white/90 backdrop-blur border-b border-gray-100 px-3 sm:px-5 py-3 flex items-center gap-2 sm:gap-3 flex-wrap">
        <button onClick={() => navigate(-1)} type="button" className="hidden md:flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-900">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <div className="flex-1 min-w-[140px]">
          <p className="text-sm font-bold text-gray-900 truncate">{student.fullName} · {academicYear}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
        {resolvedCard.status === 'draft' && (
          <button
            type="button"
            onClick={() => generate.mutate({ studentId, academicYear })}
            disabled={generate.isPending}
            title={resolvedCard.isStale
              ? 'Marks feeding this card were deleted since it was generated — regenerate to refresh it'
              : "Pulls in marks entered after this card was first generated — any row you've corrected by hand with 'Fix a mark' is left exactly as you set it"}
            className={`h-9 px-3.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 ${
              resolvedCard.isStale ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-gray-200 text-gray-700'
            }`}
          >
            {generate.isPending
              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
              : resolvedCard.isStale ? <AlertTriangle className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
            {generate.isPending ? 'Regenerating…' : resolvedCard.isStale ? 'Marks changed — Regenerate' : 'Regenerate'}
          </button>
        )}
        {resolvedCard.status === 'draft' && canPublish && (
          <button
            type="button" onClick={handlePublish} disabled={publish.isPending}
            className="h-9 px-3.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" /> {publish.isPending ? 'Publishing…' : 'Publish'}
          </button>
        )}
        {resolvedCard.status === 'published' && (
          <span className="h-9 px-3 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" /> Published{resolvedCard.isStale ? ' · marks changed since' : ''}
          </span>
        )}
        {resolvedCard.status === 'published' && canPublish && (
          <button
            type="button" onClick={handleReopen} disabled={reopen.isPending}
            className="h-9 px-3.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 flex items-center gap-1.5 disabled:opacity-60"
          >
            <Pencil className="w-3.5 h-3.5" /> {reopen.isPending ? 'Reopening…' : 'Reopen to edit'}
          </button>
        )}
        {(publish.error || reopen.error || updateCard.error || updateSkills.error) && (
          <span className="text-xs text-red-600">{(publish.error ?? reopen.error ?? updateCard.error ?? updateSkills.error)?.message}</span>
        )}
        </div>
      </div>

      {resolvedCard.warnings.length > 0 && (
        <div className="print:hidden max-w-6xl mx-auto mt-4 px-5">
          <div className="rounded-xl bg-amber-50 border border-amber-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setWarningsOpen((v) => !v)}
              className="w-full flex items-center gap-2.5 p-3.5 text-left"
            >
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <p className="text-xs font-semibold text-amber-800 flex-1">
                Review before publishing ({resolvedCard.warnings.length})
              </p>
              <span className="text-xs font-semibold text-amber-700">{warningsOpen ? 'Hide' : 'Show'}</span>
            </button>
            {warningsOpen && (
              <ul className="text-xs text-amber-700 pb-3.5 px-3.5 pl-9 list-disc">
                {resolvedCard.warnings.map((w) => <li key={w}>{w}</li>)}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Marks correction — screen only, available to teachers and leadership alike. Every other
          field (principal remark, parent feedback, template structure) is leadership-only. */}
      <div className="print:hidden max-w-6xl mx-auto mt-4 px-5 grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <MarksCorrectionPanel
          card={resolvedCard}
          editing={editingMarks}
          onToggle={() => setEditingMarks((v) => !v)}
          onSave={(subjectMarks) => { updateCard.mutate({ subjectMarks }); setEditingMarks(false); }}
          saving={updateCard.isPending}
        />

        <AttendanceCorrectionPanel
          card={resolvedCard}
          editing={editingAttendance}
          onToggle={() => setEditingAttendance((v) => !v)}
          onSave={(attendance) => { updateCard.mutate({ attendance }); setEditingAttendance(false); }}
          saving={updateCard.isPending}
        />

        <SkillsCorrectionPanel
          card={resolvedCard}
          template={template}
          editing={editingSkills}
          onToggle={() => setEditingSkills((v) => !v)}
          onSave={(skills) => { updateSkills.mutate({ skills }); setEditingSkills(false); }}
          saving={updateSkills.isPending}
        />
      </div>

      <div className="print:hidden max-w-6xl mx-auto mt-4 px-5">
        <div className="bg-white rounded-2xl border border-gray-100 p-4 mb-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1">Behaviour Remark (printed on the card)</p>
          <p className="text-xs text-gray-400 mb-2">Pre-filled from this student's Behaviour Marking. Change it if it doesn't fit.</p>
          <select
            className="w-full text-sm text-gray-800 border border-gray-200 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-[#254A9A]/30"
            value={resolvedCard.behaviourRemark ?? ''}
            onChange={(e) => updateCard.mutate({ behaviourRemark: e.target.value as BehaviourRemarkKey | '' })}
            disabled={updateCard.isPending}
          >
            <option value="">— No remark —</option>
            {BEHAVIOUR_REMARK_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">Class Teacher's Remark</p>
          <textarea
            className="w-full text-sm text-gray-800 border border-gray-200 rounded-lg p-2.5 resize-none focus:outline-none focus:ring-2 focus:ring-[#254A9A]/30"
            rows={3}
            value={remarkDraft ?? resolvedCard.teacherRemark ?? ''}
            onChange={(e) => setRemarkDraft(e.target.value)}
          />
          {remarkDraft !== null && remarkDraft !== resolvedCard.teacherRemark && (
            <div className="flex justify-end gap-2 mt-2">
              <button type="button" onClick={() => setRemarkDraft(null)} className="h-8 px-3 rounded-lg text-xs font-semibold text-gray-500">Cancel</button>
              <button
                type="button"
                onClick={() => { updateCard.mutate({ teacherRemark: remarkDraft }); setRemarkDraft(null); }}
                disabled={updateCard.isPending}
                className="h-8 px-3 rounded-lg bg-[#1C2B4A] text-white text-xs font-semibold disabled:opacity-60"
              >
                Save remark
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="print:hidden max-w-6xl mx-auto px-3 sm:px-5 mt-4 flex items-center justify-end gap-2 flex-wrap">
        <ZoomControls zoom={zoom} onChange={setZoom} />
        <button type="button" onClick={() => setPrinting(true)} className="h-9 px-3 sm:px-3.5 rounded-lg bg-[#1C2B4A] text-white text-xs font-semibold flex items-center gap-1.5">
          <Printer className="w-3.5 h-3.5" /> Print / Save PDF
        </button>
      </div>

      <ScaledDocumentViewport zoom={zoom} onZoomChange={setZoom}>
        <TermReportCardDocument
          reportCard={resolvedCard} template={template} student={student} schoolSettings={schoolSettings}
          qrDataUri={qr?.dataUri} hideWarnings={false}
        />
      </ScaledDocumentViewport>

      {printing && (
        <div id={printAreaId} className="hidden print:block">
          <TermReportCardWithPersonality reportCard={resolvedCard} template={template} student={student} schoolSettings={schoolSettings} qrDataUri={qr?.dataUri} hideWarnings />
        </div>
      )}
    </div>
  );
}

type DraftRow = {
  unitTest1Score: string; unitTest2Score: string; mainExamScore: string; grade: string;
  evaluationType: import('@schoolos/types').SubjectEvaluationType;
};
type TermKey = 'firstTerm' | 'finalTerm';
const TERM_LABEL: Record<TermKey, string> = { firstTerm: 'First Term', finalTerm: 'Final Term' };
const EVAL_TYPE_OPTIONS: { value: import('@schoolos/types').SubjectEvaluationType; label: string }[] = [
  { value: 'marks', label: 'Marks' },
  { value: 'grade', label: 'Grade only' },
  { value: 'both', label: 'Marks + Grade' },
];

/**
 * Lets a teacher fix a wrong score directly on the generated term card, without going back
 * through the marks-entry flow — the one edit teachers are allowed to make on either term block.
 */
function MarksCorrectionPanel({
  card, editing, onToggle, onSave, saving,
}: {
  card: import('@schoolos/types').TermReportCard;
  editing: boolean;
  onToggle: () => void;
  onSave: (subjectMarks: import('@schoolos/types').TermSubjectMarkCorrection[]) => void;
  saving: boolean;
}) {
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});

  function keyFor(term: TermKey, subjectName: string) { return `${term}::${subjectName}`; }

  function startEditing() {
    const initial: Record<string, DraftRow> = {};
    (['firstTerm', 'finalTerm'] as TermKey[]).forEach((term) => {
      for (const row of card[term].subjectRows) {
        initial[keyFor(term, row.subjectName)] = {
          unitTest1Score: row.unitTest1Score?.toString() ?? '',
          unitTest2Score: row.unitTest2Score?.toString() ?? '',
          mainExamScore: row.mainExamScore?.toString() ?? '',
          grade: row.grade ?? '',
          evaluationType: row.evaluationType,
        };
      }
    });
    setDrafts(initial);
    onToggle();
  }

  function save() {
    const subjectMarks: import('@schoolos/types').TermSubjectMarkCorrection[] = [];
    (['firstTerm', 'finalTerm'] as TermKey[]).forEach((term) => {
      for (const row of card[term].subjectRows) {
        const draft = drafts[keyFor(term, row.subjectName)];
        if (!draft) continue;
        const showMarks = draft.evaluationType === 'marks' || draft.evaluationType === 'both';
        const showGrade = draft.evaluationType === 'grade' || draft.evaluationType === 'both';
        const unitTest1Score = showMarks && draft.unitTest1Score.trim() !== '' ? Number(draft.unitTest1Score) : undefined;
        const unitTest2Score = showMarks && draft.unitTest2Score.trim() !== '' ? Number(draft.unitTest2Score) : undefined;
        const mainExamScore = showMarks && draft.mainExamScore.trim() !== '' ? Number(draft.mainExamScore) : undefined;
        const grade = showGrade && draft.grade.trim() !== '' ? draft.grade.trim() : undefined;
        const evaluationTypeChanged = draft.evaluationType !== row.evaluationType;
        if (unitTest1Score === undefined && unitTest2Score === undefined && mainExamScore === undefined && grade === undefined && !evaluationTypeChanged) continue;
        const correction: import('@schoolos/types').TermSubjectMarkCorrection = { term, subjectName: row.subjectName };
        if (unitTest1Score !== undefined) correction.unitTest1Score = unitTest1Score;
        if (unitTest2Score !== undefined) correction.unitTest2Score = unitTest2Score;
        if (mainExamScore !== undefined) correction.mainExamScore = mainExamScore;
        if (grade !== undefined) correction.grade = grade;
        if (evaluationTypeChanged) correction.evaluationType = draft.evaluationType;
        subjectMarks.push(correction);
      }
    });
    onSave(subjectMarks);
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 flex items-center gap-1.5">
          <Pencil className="w-3.5 h-3.5 text-[#1C2B4A]" /> Correct Marks
        </p>
        {!editing && (
          <button type="button" onClick={startEditing} className="text-xs font-semibold text-[#254A9A]">
            Fix a mark
          </button>
        )}
      </div>

      {!editing ? (
        <p className="text-xs text-gray-400">Entered a score wrong? Click "Fix a mark" to correct it right here — no need to redo the marks-entry flow.</p>
      ) : (
        <>
          {(['firstTerm', 'finalTerm'] as TermKey[]).map((term) => (
            <div key={term} className="mb-4 last:mb-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-1.5">{TERM_LABEL[term]}</p>
              <div className="space-y-1.5">
                {card[term].subjectRows.map((row) => {
                  const k = keyFor(term, row.subjectName);
                  const draft = drafts[k] ?? { unitTest1Score: '', unitTest2Score: '', mainExamScore: '', grade: '', evaluationType: row.evaluationType };
                  const showMarks = draft.evaluationType === 'marks' || draft.evaluationType === 'both';
                  const showGrade = draft.evaluationType === 'grade' || draft.evaluationType === 'both';
                  return (
                    <div key={k} className="flex items-center gap-2 flex-wrap">
                      <span className="w-28 shrink-0 text-xs text-gray-700 truncate">{row.subjectName}</span>
                      <select
                        value={draft.evaluationType}
                        onChange={(e) => setDrafts((d) => ({
                          ...d,
                          [k]: { ...draft, evaluationType: e.target.value as import('@schoolos/types').SubjectEvaluationType },
                        }))}
                        className="h-8 px-1.5 rounded-md border border-gray-200 text-xs text-gray-600"
                        title="How this subject is scored for this student"
                      >
                        {EVAL_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                      {showMarks && (
                        <>
                          <LabeledScoreInput label="UT1" value={draft.unitTest1Score} max={row.unitTestMaxMarks}
                            onChange={(v) => setDrafts((d) => ({ ...d, [k]: { ...draft, unitTest1Score: v } }))} />
                          <LabeledScoreInput label="UT2" value={draft.unitTest2Score} max={row.unitTestMaxMarks}
                            onChange={(v) => setDrafts((d) => ({ ...d, [k]: { ...draft, unitTest2Score: v } }))} />
                          <LabeledScoreInput label="Main" value={draft.mainExamScore} max={row.mainExamMaxMarks}
                            onChange={(v) => setDrafts((d) => ({ ...d, [k]: { ...draft, mainExamScore: v } }))} />
                        </>
                      )}
                      {showGrade && (
                        <input
                          value={draft.grade}
                          onChange={(e) => setDrafts((d) => ({ ...d, [k]: { ...draft, grade: e.target.value } }))}
                          placeholder="Grade"
                          className="h-8 w-14 px-2 rounded-md border border-gray-200 text-xs text-center"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="flex justify-end gap-2 mt-3">
            <button type="button" onClick={onToggle} className="h-8 px-3 rounded-lg text-xs font-semibold text-gray-500">Cancel</button>
            <button
              type="button" onClick={save} disabled={saving}
              className="h-8 px-3 rounded-lg bg-[#1C2B4A] text-white text-xs font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save corrections'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function LabeledScoreInput({ label, value, max, onChange }: { label: string; value: string; max: number; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      <span className="text-[9px] text-gray-400 w-8">{label}</span>
      <input
        type="number" min={0} max={max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-14 px-2 rounded-md border border-gray-200 text-xs text-right"
      />
      <span className="text-[9px] text-gray-400">/{max}</span>
    </div>
  );
}

// ── Attendance correction ────────────────────────────────────────────────────
// Attendance auto-fills from the Attendance module over whatever date range
// the template's Exam Slots configure (or the full year, with a warning, if
// that's not set) — this lets a teacher/admin manually correct the figures
// directly on the card, the same "fix it here" pattern as Correct Marks above.

type AttendanceDraft = { workingDays: string; present: string; absent: string; late: string; halfDay: string; leaveApproved: string };
const ATTENDANCE_FIELD_LABELS: { key: keyof AttendanceDraft; label: string }[] = [
  { key: 'workingDays', label: 'Working Days' },
  { key: 'present', label: 'Present' },
  { key: 'absent', label: 'Absent' },
  { key: 'late', label: 'Late' },
  { key: 'halfDay', label: 'Half Day' },
  { key: 'leaveApproved', label: 'Leave (Approved)' },
];

function attendanceDraftFrom(a: import('@schoolos/types').ReportCardAttendance): AttendanceDraft {
  return {
    workingDays: a.workingDays.toString(),
    present: a.present.toString(),
    absent: a.absent.toString(),
    late: a.late.toString(),
    halfDay: a.halfDay.toString(),
    leaveApproved: a.leaveApproved.toString(),
  };
}

function AttendanceCorrectionPanel({
  card, editing, onToggle, onSave, saving,
}: {
  card: import('@schoolos/types').TermReportCard;
  editing: boolean;
  onToggle: () => void;
  onSave: (attendance: import('@schoolos/types').TermAttendanceCorrection) => void;
  saving: boolean;
}) {
  const [drafts, setDrafts] = useState<Record<TermKey, AttendanceDraft>>({
    firstTerm: attendanceDraftFrom(card.firstTerm.attendance),
    finalTerm: attendanceDraftFrom(card.finalTerm.attendance),
  });
  const [activeTerm, setActiveTerm] = useState<TermKey>('firstTerm');

  function startEditing() {
    setDrafts({
      firstTerm: attendanceDraftFrom(card.firstTerm.attendance),
      finalTerm: attendanceDraftFrom(card.finalTerm.attendance),
    });
    onToggle();
  }

  function save() {
    const draft = drafts[activeTerm];
    const original = card[activeTerm].attendance;
    const correction: import('@schoolos/types').TermAttendanceCorrection = { term: activeTerm };
    (Object.keys(draft) as (keyof AttendanceDraft)[]).forEach((key) => {
      const value = draft[key].trim() === '' ? undefined : Number(draft[key]);
      if (value !== undefined && value !== original[key]) correction[key] = value;
    });
    onSave(correction);
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 flex items-center gap-1.5">
          <Pencil className="w-3.5 h-3.5 text-[#1C2B4A]" /> Attendance
        </p>
        {!editing && (
          <button type="button" onClick={startEditing} className="text-xs font-semibold text-[#254A9A]">
            Fix attendance
          </button>
        )}
      </div>

      {!editing ? (
        <p className="text-xs text-gray-400">Auto-calculated from the Attendance module. Click "Fix attendance" to correct a term's figures directly here.</p>
      ) : (
        <>
          <div className="flex gap-2 mb-3">
            {(['firstTerm', 'finalTerm'] as TermKey[]).map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setActiveTerm(term)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold ${activeTerm === term ? 'bg-[#1C2B4A] text-white' : 'bg-gray-100 text-gray-600'}`}
              >
                {TERM_LABEL[term]}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {ATTENDANCE_FIELD_LABELS.map(({ key, label }) => (
              <label key={key} className="flex flex-col gap-1">
                <span className="text-[10px] text-gray-400">{label}</span>
                <input
                  type="number" min={0}
                  value={drafts[activeTerm][key]}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setDrafts((d) => {
                      const term = { ...d[activeTerm], [key]: raw };
                      // Absent auto-fills from Working Days − Present as either is typed,
                      // so a teacher only has to enter the two numbers they actually know —
                      // it stays editable afterwards in case a half-day/leave split applies.
                      if (key === 'workingDays' || key === 'present') {
                        const workingDays = Number(key === 'workingDays' ? raw : term.workingDays);
                        const present = Number(key === 'present' ? raw : term.present);
                        if (term.workingDays.trim() !== '' && term.present.trim() !== '' && !Number.isNaN(workingDays) && !Number.isNaN(present)) {
                          term.absent = String(Math.max(0, workingDays - present));
                        }
                      }
                      return { ...d, [activeTerm]: term };
                    });
                  }}
                  className="h-8 px-2 rounded-md border border-gray-200 text-xs"
                />
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2 mt-3">
            <button type="button" onClick={onToggle} className="h-8 px-3 rounded-lg text-xs font-semibold text-gray-500">Cancel</button>
            <button
              type="button" onClick={save} disabled={saving}
              className="h-8 px-3 rounded-lg bg-[#1C2B4A] text-white text-xs font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save attendance'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ── Skills correction ────────────────────────────────────────────────────────
// The "English Language Skills" / "Personal, Social and Work Habits" sections
// (SS1/SS2) have no marks basis — a teacher assigns each row's grade directly,
// per term. Same "fix it here" pattern as marks/attendance above; this was the
// one piece of the card nothing in the app could actually write to.

const SKILL_GRADE_OPTIONS: import('@schoolos/types').SkillGrade[] = ['A+', 'A', 'B', 'C', 'D'];

function SkillsCorrectionPanel({
  card, template, editing, onToggle, onSave, saving,
}: {
  card: import('@schoolos/types').TermReportCard;
  template: import('@schoolos/types').ReportCardTemplate;
  editing: boolean;
  onToggle: () => void;
  onSave: (skills: { rowId: string; firstTermGrade?: import('@schoolos/types').SkillGrade; finalTermGrade?: import('@schoolos/types').SkillGrade }[]) => void;
  saving: boolean;
}) {
  const [drafts, setDrafts] = useState<Record<string, { firstTermGrade: string; finalTermGrade: string }>>({});

  const gradeByRowId = new Map(card.skills.map((s) => [s.rowId, s]));

  function startEditing() {
    const initial: Record<string, { firstTermGrade: string; finalTermGrade: string }> = {};
    for (const section of template.skillSections) {
      for (const row of section.rows) {
        const rowId = row._id ?? '';
        const existing = gradeByRowId.get(rowId);
        initial[rowId] = { firstTermGrade: existing?.firstTermGrade ?? '', finalTermGrade: existing?.finalTermGrade ?? '' };
      }
    }
    setDrafts(initial);
    onToggle();
  }

  function save() {
    const skills: { rowId: string; firstTermGrade?: import('@schoolos/types').SkillGrade; finalTermGrade?: import('@schoolos/types').SkillGrade }[] = [];
    for (const [rowId, draft] of Object.entries(drafts)) {
      const existing = gradeByRowId.get(rowId);
      const firstTermGrade = draft.firstTermGrade.trim() !== '' ? (draft.firstTermGrade as import('@schoolos/types').SkillGrade) : undefined;
      const finalTermGrade = draft.finalTermGrade.trim() !== '' ? (draft.finalTermGrade as import('@schoolos/types').SkillGrade) : undefined;
      if (firstTermGrade === undefined && finalTermGrade === undefined) continue;
      if (firstTermGrade === existing?.firstTermGrade && finalTermGrade === existing?.finalTermGrade) continue;
      const entry: { rowId: string; firstTermGrade?: import('@schoolos/types').SkillGrade; finalTermGrade?: import('@schoolos/types').SkillGrade } = { rowId };
      if (firstTermGrade !== undefined) entry.firstTermGrade = firstTermGrade;
      if (finalTermGrade !== undefined) entry.finalTermGrade = finalTermGrade;
      skills.push(entry);
    }
    onSave(skills);
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 flex items-center gap-1.5">
          <Pencil className="w-3.5 h-3.5 text-[#1C2B4A]" /> Skill Grades
        </p>
        {!editing && (
          <button type="button" onClick={startEditing} className="text-xs font-semibold text-[#254A9A]">
            Fix skill grades
          </button>
        )}
      </div>

      {!editing ? (
        <p className="text-xs text-gray-400">Auto-calculated from this term's overall percentage against the template's grading key. Click "Fix skill grades" to override a specific row.</p>
      ) : (
        <>
          {template.skillSections.map((section) => (
            <div key={section._id} className="mb-4 last:mb-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-1.5">{section.name}</p>
              <div className="space-y-1.5">
                {section.rows.map((row) => {
                  const rowId = row._id ?? '';
                  const draft = drafts[rowId] ?? { firstTermGrade: '', finalTermGrade: '' };
                  return (
                    <div key={rowId} className="flex items-center gap-2 flex-wrap">
                      <span className="w-48 shrink-0 text-xs text-gray-700">{row.label}</span>
                      <select
                        value={draft.firstTermGrade}
                        onChange={(e) => setDrafts((d) => ({ ...d, [rowId]: { ...draft, firstTermGrade: e.target.value } }))}
                        className="h-8 px-1.5 rounded-md border border-gray-200 text-xs text-gray-600"
                        title="I Term grade"
                      >
                        <option value="">I Term —</option>
                        {SKILL_GRADE_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
                      </select>
                      <select
                        value={draft.finalTermGrade}
                        onChange={(e) => setDrafts((d) => ({ ...d, [rowId]: { ...draft, finalTermGrade: e.target.value } }))}
                        className="h-8 px-1.5 rounded-md border border-gray-200 text-xs text-gray-600"
                        title="II Term grade"
                      >
                        <option value="">II Term —</option>
                        {SKILL_GRADE_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="flex justify-end gap-2 mt-3">
            <button type="button" onClick={onToggle} className="h-8 px-3 rounded-lg text-xs font-semibold text-gray-500">Cancel</button>
            <button
              type="button" onClick={save} disabled={saving}
              className="h-8 px-3 rounded-lg bg-[#1C2B4A] text-white text-xs font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save skill grades'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
