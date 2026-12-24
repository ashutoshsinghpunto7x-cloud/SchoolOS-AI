/**
 * Marks a few demo teachers absent for one day, so the substitute feature has
 * empty periods to fill. The activity teachers are marked present: between them
 * they have exactly enough free periods to cover two absent subject teachers.
 * Safe to run again: it also clears that day's substitutes, which resets the demo.
 * Direct writes only, so no alerts or messages are sent.
 */
import { Employee } from '../../features/employees/employee.model';
import { StaffAttendanceRecord } from '../../features/staff-attendance/staff-attendance.model';
import { TimetableSubstitute } from '../../features/timetable/timetable.substitute.model';
import { SCHOOL_ID, SEEDER, at, log } from './common';

const ABSENT = ['FNIC-EMP-002', 'FNIC-EMP-005']; // Rahul Verma (Science), Sneha Iyer (Social Studies)
const PRESENT = ['FNIC-EMP-R01', 'FNIC-EMP-R02', 'FNIC-EMP-R03']; // Pooja, Imran, Nandini

export const todayIST = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export async function markDemoTeachersAbsent(date = todayIST()): Promise<void> {
  if (SCHOOL_ID !== 'DEMO_SCHOOL') throw new Error('Refusing to write to a non-demo tenant');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Date must look like 2026-12-24');

  const ids = [...ABSENT, ...PRESENT];
  const employees = await Employee.find({ schoolId: SCHOOL_ID, employeeId: { $in: ids }, isDeleted: false })
    .select('employeeId fullName').lean();
  if (employees.length !== ids.length) throw new Error('Demo teachers missing: run seed:pitch-demo first');

  const checkIn = { time: at(new Date(`${date}T00:00:00`), 8, 15), recordedBy: 'Front desk scanner', device: 'Gate-1' };
  await StaffAttendanceRecord.bulkWrite(employees.map((e) => {
    const absent = ABSENT.includes(e.employeeId);
    return {
      updateOne: {
        filter: { schoolId: SCHOOL_ID, employeeId: e.employeeId, date },
        update: {
          $set: { employeeObjectId: String(e._id), status: absent ? 'absent' as const : 'present' as const, ...(absent ? {} : { checkIn }) },
          $unset: { checkOut: 1 as const, workingMinutes: 1 as const, ...(absent ? { checkIn: 1 as const } : {}) },
        },
        upsert: true,
      },
    };
  }));

  const day = new Date(date);
  const cleared = await TimetableSubstitute.updateMany(
    { schoolId: SCHOOL_ID, isDeleted: false, date: { $gte: day, $lt: new Date(day.getTime() + 86_400_000) } },
    { $set: { isDeleted: true, deletedAt: new Date(), deletedBy: SEEDER } },
  );
  const names = employees.filter((e) => ABSENT.includes(e.employeeId)).map((e) => e.fullName).join(', ');
  log(`  absent on ${date}: ${names} (cleared ${cleared.modifiedCount} earlier substitutes)`);
}
