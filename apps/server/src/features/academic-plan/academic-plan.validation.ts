import { z } from 'zod';

export const planTargetSchema = z.object({
  class:   z.string({ required_error: 'class is required' }).min(1),
  section: z.string().optional(),
  subject: z.string({ required_error: 'subject is required' }).min(1),
});

export const generatePlanSchema = planTargetSchema.extend({
  chapterIds: z.array(z.string()).optional(),
});

const DEADLINE_DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-15')
  .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'Not a real calendar date');

/** Principal-only: "finish this subject's syllabus by <date>" for a class. Omit subject to cover every subject of that class. */
export const setDeadlineSchema = z.object({
  class:    z.string().min(1),
  subject:  z.string().min(1).optional(),
  finishBy: DEADLINE_DATE,
  note:     z.string().trim().max(300).optional(),
});
export type SetDeadlineInput = z.infer<typeof setDeadlineSchema>;

export const DAY_STATUSES = ['pending', 'completed', 'partial', 'carried_forward', 'needs_extra_class'] as const;

export const setDayStatusSchema = z.object({
  date:   z.coerce.date(),
  status: z.enum(DAY_STATUSES),
  note:   z.string().trim().max(500).optional(),
});

/** Tick-box saves: one or many days of a plan marked done / not done. */
export const bulkDayStatusSchema = z.object({
  dates:  z.array(z.coerce.date()).min(1).max(62),
  status: z.enum(['completed', 'pending']),
});

const DATE_KEY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const checklistQuerySchema = z.object({ from: DATE_KEY, to: DATE_KEY });

export const BLOCK_TYPES = ['teach', 'revision', 'assessment', 'buffer'] as const;

export const editDaySchema = z.object({
  date:        z.coerce.date(),
  blockType:   z.enum(BLOCK_TYPES).optional(),
  chapterId:   z.string().optional(),
  chapterName: z.string().trim().max(200).optional(),
  topicTitle:  z.string().trim().max(300).optional(),
  periodLabel: z.string().trim().max(20).optional(),
  classWork:   z.string().trim().max(1000).optional(),
  homeWork:    z.string().trim().max(1000).optional(),
  teachingAid: z.string().trim().max(500).optional(),
  remarks:     z.string().trim().max(500).optional(),
}).refine(
  (d) => d.blockType !== undefined || d.chapterId !== undefined || d.chapterName !== undefined || d.topicTitle !== undefined
    || d.periodLabel !== undefined || d.classWork !== undefined || d.homeWork !== undefined
    || d.teachingAid !== undefined || d.remarks !== undefined,
  { message: 'Provide at least one field to change besides date' },
);

export const addDaySchema = z.object({
  date:        z.coerce.date(),
  chapterName: z.string().trim().max(200).optional(),
  topicTitle:  z.string().trim().max(300).optional(),
  classWork:   z.string().trim().max(1000).optional(),
  homeWork:    z.string().trim().max(1000).optional(),
}).refine((d) => !!(d.chapterName || d.topicTitle), { message: 'Give the task a title' });

export const monthlyRowSchema = z.object({
  monthKey:       z.string().regex(/^\d{4}-\d{2}$/),
  chapterName:    z.string().trim().min(1).max(200),
  teachingMethod: z.string().trim().max(1500).optional(),
  teachingAid:    z.string().trim().max(500).optional(),
  classWork:      z.string().trim().max(1000).optional(),
  homeWork:       z.string().trim().max(1000).optional(),
});

export const moveDaySchema = z.object({
  fromDate: z.coerce.date(),
  toDate:   z.coerce.date(),
});

export type PlanTargetInput = z.infer<typeof planTargetSchema>;
export type GeneratePlanInput = z.infer<typeof generatePlanSchema>;
export type SetDayStatusInput = z.infer<typeof setDayStatusSchema>;
export type BulkDayStatusInput = z.infer<typeof bulkDayStatusSchema>;
export type ChecklistQueryInput = z.infer<typeof checklistQuerySchema>;
export type EditDayInput = z.infer<typeof editDaySchema>;
export type AddDayInput = z.infer<typeof addDaySchema>;
export type MonthlyRowInput = z.infer<typeof monthlyRowSchema>;
export type MoveDayInput = z.infer<typeof moveDaySchema>;
