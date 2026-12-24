import { z } from 'zod';
import type { RemindUnmarkedResult } from '@schoolos/types';
import { ActionDefinition, ActionPreview, ActionResultSummary } from '../action-registry';
import { PERMISSIONS } from '../../../lib/permissions';
import { attendanceRepository } from '../../attendance/attendance.repository';
import { findUnmarkedClasses, isNonSchoolDay } from '../../attendance/attendance-reminder.job';
import { remindUnmarkedAttendance, joinClasses } from '../../attendance/attendance-remind.service';
import { classNameKey } from '../../../lib/class-name';

// "Remind them" after "which classes haven't marked attendance?" — the same high-priority
// chat reminder as the dashboard's "Remind all", only after the principal confirms.

const schema = z.object({
  className: z.string().trim().max(20).default(''),
  section: z.string().trim().max(5).default(''),
  message: z.string().trim().max(500).default(''),
});
type Params = z.infer<typeof schema>;

interface PreviewData { date: string; unmarked: string[]; nonSchoolDay: boolean }

export const remindUnmarkedAttendanceAction: ActionDefinition<Params, PreviewData, RemindUnmarkedResult> = {
  id: 'REMIND_UNMARKED_ATTENDANCE',
  description: 'Remind the teachers of classes that have NOT marked student attendance today — "remind them", "remind teachers to mark attendance", "6A walon ko attendance ka reminder bhejo".',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: schema,
  paramsShapeDescription: `Fields:
- className (string, grade like "6") and section (letter): only when one class is named; else empty for every unmarked class.
- message (string): the principal's own words for the reminder, else empty.`,
  async buildPreview(ctx, params) {
    const date = attendanceRepository.todayString();
    if (await isNonSchoolDay(ctx.schoolId, date)) return { date, unmarked: [], nonSchoolDay: true };
    const { unmarked } = await findUnmarkedClasses(ctx.schoolId, date);
    const want = params.className ? classNameKey(params.className) : '';
    const list = unmarked
      .filter((c) => !want || (classNameKey(c.class) === want && (!params.section || c.section.toUpperCase() === params.section.toUpperCase())))
      .map((c) => `${c.class}-${c.section}`);
    return { date, unmarked: list, nonSchoolDay: false };
  },
  describePreview(preview, params): ActionPreview {
    const warnings: string[] = [];
    if (preview.nonSchoolDay) warnings.push('Today is a holiday, so nobody will be reminded.');
    else if (!preview.unmarked.length) warnings.push('Every class has marked attendance today. Nothing to remind.');
    return {
      title: 'Remind teachers to mark attendance',
      fields: [
        { key: 'classes', label: 'Classes not marked', value: preview.unmarked.length ? joinClasses(preview.unmarked) : 'None', type: 'text', editable: false },
        { key: 'message', label: 'Message (optional)', value: params.message, type: 'textarea', editable: true },
      ],
      warnings: warnings.length ? warnings : undefined,
    };
  },
  async execute(ctx, params) {
    const target = params.className && params.section
      ? { class: params.className, section: params.section.toUpperCase(), message: params.message || undefined }
      : { message: params.message || undefined };
    return remindUnmarkedAttendance(ctx, new Date(), target);
  },
  describeResult(r): ActionResultSummary {
    if (r.nonSchoolDay) return { summary: 'Today is a holiday, so nobody was reminded.' };
    const sent = r.reminded.map((x) => `${x.teacherName} (${joinClasses(x.classes)})`);
    const parts = [sent.length ? `Reminded ${sent.join(', ')}.` : 'Nobody new was reminded.'];
    if (r.recentlyReminded.length) parts.push(`Already reminded a few minutes ago: ${r.recentlyReminded.join(', ')}.`);
    if (r.noTeacher.length) parts.push(`No teacher to remind for ${joinClasses(r.noTeacher)}.`);
    return { summary: parts.join(' '), notifiedCount: r.reminded.length };
  },
};
