import {
  TermReportCard,
  ITermReportCard,
  ITermBlock,
  ITermReportCardSkillEntry,
  ITermReportCardSummary,
} from './term-report-card.model';
import { normalizeAcademicYear } from '../../lib/academic-year';
import { eq } from '../../lib/mongo-eq';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface UpsertTermReportCardData {
  schoolId: string;
  studentId: string;
  class: string;
  section: string;
  academicYear: string;
  templateId: string;
  firstTerm: ITermBlock;
  finalTerm: ITermBlock;
  grandTotalObtained: number;
  grandTotalMax: number;
  grandAveragePercent: number;
  overallGrade?: string;
  skills: ITermReportCardSkillEntry[];
  summary: ITermReportCardSummary;
  warnings: string[];
  verificationToken: string;
  generatedById: string;
  generatedByName: string;
  /** Suggested from Behaviour Marking; only applied if the card has none yet. */
  behaviourRemark?: string;
}

// ── Repository ────────────────────────────────────────────────────────────────

export const termReportCardRepository = {
  /** Overwrites every computed field, but never touches teacherRemark/
   *  principalRemark/parentFeedback — those are entered by hand and must
   *  survive a regenerate exactly like the single-exam report-cards module. */
  async upsert(data: UpsertTermReportCardData): Promise<ITermReportCard> {
    const existing = await TermReportCard.findOne({ schoolId: data.schoolId, studentId: eq(data.studentId), academicYear: eq(data.academicYear) });

    if (existing) {
      existing.class = data.class;
      existing.section = data.section;
      existing.templateId = data.templateId;
      existing.firstTerm = data.firstTerm;
      existing.finalTerm = data.finalTerm;
      existing.grandTotalObtained = data.grandTotalObtained;
      existing.grandTotalMax = data.grandTotalMax;
      existing.grandAveragePercent = data.grandAveragePercent;
      existing.overallGrade = data.overallGrade;
      existing.skills = data.skills;
      existing.summary = data.summary;
      existing.warnings = data.warnings;
      if (data.behaviourRemark && !existing.behaviourRemark) existing.behaviourRemark = data.behaviourRemark;
      existing.generatedById = data.generatedById;
      existing.generatedByName = data.generatedByName;
      existing.generatedAt = new Date();
      existing.isStale = false;
      return existing.save();
    }

    return TermReportCard.create({
      schoolId: data.schoolId,
      studentId: data.studentId,
      class: data.class,
      section: data.section,
      academicYear: data.academicYear,
      templateId: data.templateId,
      behaviourRemark: data.behaviourRemark,
      firstTerm: data.firstTerm,
      finalTerm: data.finalTerm,
      grandTotalObtained: data.grandTotalObtained,
      grandTotalMax: data.grandTotalMax,
      grandAveragePercent: data.grandAveragePercent,
      overallGrade: data.overallGrade,
      skills: data.skills,
      summary: data.summary,
      warnings: data.warnings,
      verificationToken: data.verificationToken,
      status: 'draft',
      generatedById: data.generatedById,
      generatedByName: data.generatedByName,
      generatedAt: new Date(),
    });
  },

  async findById(id: string, schoolId: string): Promise<ITermReportCard | null> {
    return TermReportCard.findOne({ _id: id, schoolId });
  },

  async findByStudentYear(schoolId: string, studentId: string, academicYear: string): Promise<ITermReportCard | null> {
    return TermReportCard.findOne({ schoolId, studentId, academicYear: normalizeAcademicYear(academicYear) });
  },

  async findByToken(token: string): Promise<ITermReportCard | null> {
    return TermReportCard.findOne({ verificationToken: token }).lean<ITermReportCard>();
  },

  async findByClassYear(schoolId: string, cls: string, section: string, academicYear: string): Promise<ITermReportCard[]> {
    return TermReportCard.find({ schoolId, class: eq(cls), section: eq(section), academicYear: eq(normalizeAcademicYear(academicYear)) }).lean<ITermReportCard[]>();
  },

  /** Most recent published card for a student, regardless of academic year —
   *  used by the parent workspace, which doesn't ask the parent to pick a year. */
  async findLatestPublishedByStudent(schoolId: string, studentId: string): Promise<ITermReportCard | null> {
    return TermReportCard.findOne({ schoolId, studentId, status: 'published' }).sort({ generatedAt: -1 });
  },

  /** Flags any already-generated card as stale when a marks record from the
   *  given exam (unit test 1/2 or main, either term) is deleted — same
   *  reasoning as reportCardRepository.markStaleByExamStudents. */
  async markStaleByExamStudents(schoolId: string, examId: string, studentIds: string[]): Promise<number> {
    if (studentIds.length === 0) return 0;
    const examFields = [
      'firstTerm.unitTest1ExamId', 'firstTerm.unitTest2ExamId', 'firstTerm.mainExamId',
      'finalTerm.unitTest1ExamId', 'finalTerm.unitTest2ExamId', 'finalTerm.mainExamId',
    ];
    const result = await TermReportCard.updateMany(
      { schoolId, studentId: { $in: studentIds }, $or: examFields.map((field) => ({ [field]: examId })) },
      { $set: { isStale: true } },
    );
    return result.modifiedCount;
  },
};
