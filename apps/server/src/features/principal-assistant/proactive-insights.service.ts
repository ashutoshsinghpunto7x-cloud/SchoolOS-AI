import { FeeRecord } from '../fees/fee.model';
import { Attendance } from '../attendance/attendance.model';
import { FollowUp } from '../follow-ups/follow-up.model';
import { LeaveRequest } from '../leave-requests/leave-request.model';
import { attendanceRepository } from '../attendance/attendance.repository';
import { AuthContext } from '../../lib/auth-context';

export interface ProactiveInsight {
  id: string;
  severity: 'urgent' | 'info';
  title: string;
  message: string;
  /** Which roles may see & act on this insight (guardrail). */
  allowedRoles: string[];
  suggestedActions: Array<{
    id: 'whatsapp_fee_defaulters' | 'call_fee_defaulters' | 'whatsapp_absent_today' | 'call_absent_today' | 'open_followups' | 'open_leaves';
    label: string;
    channel?: 'whatsapp' | 'call' | 'navigate';
    path?: string;
  }>;
  items?: Array<{ label: string; meta: string }>;
}

export async function getProactiveInsights(ctx: AuthContext): Promise<ProactiveInsight[]> {
  const role = ctx.role;
  const today = attendanceRepository.todayString();
  const insights: ProactiveInsight[] = [];

  // 1. Unpaid / Overdue Fee Defaulters — Reception, Accountant, Principal, Admin only (never Teacher/Driver)
  if (['reception', 'accountant', 'principal', 'incharge', 'admin'].includes(role)) {
    const overdueFees = await FeeRecord.aggregate<{
      _id: string;
      studentName: string;
      className: string;
      totalDue: number;
    }>([
      { $match: { schoolId: ctx.schoolId, isDeleted: false, balance: { $gt: 0 } } },
      {
        $group: {
          _id: '$studentId',
          studentName: { $first: '$studentName' },
          className: { $first: '$class' },
          totalDue: { $sum: '$balance' },
        },
      },
      { $sort: { totalDue: -1 } },
    ]);

    if (overdueFees.length > 0) {
      const grandTotal = overdueFees.reduce((sum, r) => sum + r.totalDue, 0);
      const canBroadcast = ['reception', 'principal', 'incharge', 'admin'].includes(role);
      insights.push({
        id: 'unpaid-fees',
        severity: 'urgent',
        title: `${overdueFees.length} students have unpaid fees (₹${grandTotal.toLocaleString('en-IN')})`,
        message: canBroadcast
          ? 'The AI agent flagged these pending fee accounts. Shall I send a WhatsApp reminder or place a voice call?'
          : 'The AI agent flagged these pending fee accounts for follow-up.',
        allowedRoles: ['reception', 'accountant', 'principal', 'incharge', 'admin'],
        suggestedActions: canBroadcast
          ? [
              { id: 'whatsapp_fee_defaulters', label: 'Send WhatsApp Reminder', channel: 'whatsapp' },
              { id: 'call_fee_defaulters', label: 'Place Voice Call', channel: 'call' },
            ]
          : [{ id: 'open_followups', label: 'Open Pending Fees', channel: 'navigate', path: '/accountant/pending-fees' }],
        items: overdueFees.slice(0, 5).map((r) => ({
          label: `${r.studentName}${r.className ? ` (Class ${r.className})` : ''}`,
          meta: `₹${r.totalDue.toLocaleString('en-IN')} due`,
        })),
      });
    }
  }

  // 2. Absent Students Today — Reception, Principal, Admin
  if (['reception', 'principal', 'incharge', 'admin'].includes(role)) {
    const absentFilter = { schoolId: ctx.schoolId, date: today, status: 'absent', isDeleted: false };
    const absentCount = await Attendance.countDocuments(absentFilter);
    const absentToday = await Attendance.find(absentFilter)
      .select('studentName class section')
      .limit(20)
      .lean<{ studentName?: string; class?: string; section?: string }[]>();

    if (absentToday.length > 0) {
      insights.push({
        id: 'absent-today',
        severity: 'info',
        title: `${absentCount} student${absentCount === 1 ? '' : 's'} marked absent today`,
        message: 'Would you like to notify their parents via WhatsApp or the Ward-is-Absent voice call?',
        allowedRoles: ['reception', 'principal', 'incharge', 'admin'],
        suggestedActions: [
          { id: 'whatsapp_absent_today', label: 'WhatsApp Absent Parents', channel: 'whatsapp' },
          { id: 'call_absent_today', label: 'Call Absent Parents', channel: 'call' },
        ],
        items: absentToday.slice(0, 5).map((a) => ({
          label: a.studentName ?? 'Student',
          meta: a.class ? `Class ${a.class}${a.section ? `-${a.section}` : ''}` : 'Absent',
        })),
      });
    }
  }

  // 3. Due Admission Follow-ups — Reception, Principal, Admin
  if (['reception', 'principal', 'incharge', 'admin'].includes(role)) {
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);
    const dueCount = await FollowUp.countDocuments({
      schoolId: ctx.schoolId,
      status: 'pending',
      dueDate: { $lte: endOfDay },
    });
    if (dueCount > 0) {
      insights.push({
        id: 'due-followups',
        severity: 'info',
        title: `${dueCount} admission follow-ups due today`,
        message: 'Pending enquiry calls and visits need front-office follow-up.',
        allowedRoles: ['reception', 'principal', 'incharge', 'admin'],
        suggestedActions: [
          { id: 'open_followups', label: "Open Today's Follow-ups", channel: 'navigate', path: '/reception/follow-ups' },
        ],
      });
    }
  }

  // 4. Pending Leave Approvals — Principal, Incharge, Admin only
  if (['principal', 'incharge', 'admin'].includes(role)) {
    const pendingLeaves = await LeaveRequest.countDocuments({
      schoolId: ctx.schoolId,
      status: 'pending',
      isDeleted: false,
    });
    if (pendingLeaves > 0) {
      insights.push({
        id: 'pending-leaves',
        severity: 'urgent',
        title: `${pendingLeaves} staff leave requests awaiting decision`,
        message: 'Approve or reject leave requests so substitute teachers can be assigned on time.',
        allowedRoles: ['principal', 'incharge', 'admin'],
        suggestedActions: [
          { id: 'open_leaves', label: 'Review Leave Requests', channel: 'navigate', path: '/principal/leave-approvals' },
        ],
      });
    }
  }

  return insights;
}
