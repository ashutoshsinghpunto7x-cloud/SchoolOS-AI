import { PlanDeadline, IPlanDeadline } from './plan-deadline.model';

export const planDeadlineRepository = {
  async list(schoolId: string, academicYearId: string): Promise<IPlanDeadline[]> {
    return PlanDeadline.find({ schoolId, academicYearId }).sort({ class: 1, subject: 1 }).lean<IPlanDeadline[]>();
  },

  /** The date that applies to a class+subject: the subject-specific one if set, else the class-wide one. */
  async resolve(schoolId: string, academicYearId: string, cls: string, subject: string): Promise<IPlanDeadline | null> {
    const rows = await PlanDeadline.find({ schoolId, academicYearId, class: cls, subject: { $in: [subject, ''] } }).lean<IPlanDeadline[]>();
    return rows.find((r) => r.subject === subject) ?? rows.find((r) => r.subject === '') ?? null;
  },

  async upsert(data: { schoolId: string; academicYearId: string; class: string; subject?: string; finishBy: string; note?: string; setBy: string; setByName: string }): Promise<IPlanDeadline> {
    const { schoolId, academicYearId, class: cls, subject = '', ...rest } = data;
    return PlanDeadline.findOneAndUpdate(
      { schoolId, academicYearId, class: cls, subject },
      { $set: rest },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    ).lean<IPlanDeadline>() as Promise<IPlanDeadline>;
  },

  async remove(id: string, schoolId: string): Promise<IPlanDeadline | null> {
    return PlanDeadline.findOneAndDelete({ _id: id, schoolId }).lean<IPlanDeadline>();
  },
};
