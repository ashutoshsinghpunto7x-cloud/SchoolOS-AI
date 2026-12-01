import { describe, it, expect } from 'vitest';
import { agentSelector } from './agent-selector';
import { resolveOptionOwner } from './agent-registry';
import type { RouteOptions } from '../unified-router';

const SAMPLE_OPTIONS: RouteOptions = {
  navigation: [
    { id: 'nav-attendance', description: 'Attendance — View daily attendance' },
    { id: 'nav-fees', description: 'Fees — Fee collection and dues' },
    { id: 'nav-leave', description: 'Leave Requests — Staff leave approvals' },
    { id: 'nav-timetable', description: 'Timetable — Class timetables' },
    { id: 'nav-settings', description: 'Settings — School settings' },
  ],
  actions: [
    { id: 'SEND_WHATSAPP_ABSENT', description: 'Send WhatsApp to absent parents' },
    { id: 'BULK_CALL_PARENTS', description: 'Call parents with voice message' },
    { id: 'ASSIGN_SUBSTITUTE', description: 'Assign a substitute teacher' },
    { id: 'APPROVE_LEAVE', description: 'Approve staff leave request' },
    { id: 'APPROVE_DISCOUNT', description: 'Approve student fee discount' },
    { id: 'CREATE_ENQUIRY', description: 'Create new admission enquiry' },
  ],
  intents: [
    { id: 'ATTENDANCE_SUMMARY', description: 'Overall student and teacher attendance today' },
    { id: 'STUDENT_ABSENT_COUNT', description: 'Number of absent students in a class' },
    { id: 'FEE_SUMMARY', description: 'Total fees collected and pending' },
    { id: 'OVERDUE_FEES_COUNT', description: 'Count of students with overdue fees' },
    { id: 'TODAYS_ENQUIRIES', description: 'Admission enquiries received today' },
    { id: 'PENDING_FOLLOWUPS', description: 'Pending admission follow-ups' },
    { id: 'STUDENT_LOOKUP', description: 'Look up a specific student profile' },
    { id: 'TEACHER_PROFILE', description: 'Look up a teacher profile and attendance' },
    { id: 'MORNING_BRIEFING', description: 'Daily school morning briefing' },
  ],
};

describe('Micro-Agent Registry & Selector', () => {
  it('maps options to their owning micro-agents accurately', () => {
    expect(resolveOptionOwner('navigate', 'nav-fees', 'Fees')).toBe('navigation');
    expect(resolveOptionOwner('intent', 'ATTENDANCE_SUMMARY', 'Attendance')).toBe('attendance');
    expect(resolveOptionOwner('intent', 'FEE_SUMMARY', 'Fees')).toBe('fees');
    expect(resolveOptionOwner('action', 'SEND_WHATSAPP_ABSENT', 'WhatsApp')).toBe('comms');
    expect(resolveOptionOwner('action', 'ASSIGN_SUBSTITUTE', 'Substitute')).toBe('timetable');
  });

  it('ranks the right micro-agent first for English, Hindi & Hinglish queries', async () => {
    const att = await agentSelector.selectAgents('aaj kitne bache absent hain');
    expect(att[0].agentId).toBe('attendance');

    const fees = await agentSelector.selectAgents('fees kitni baaki hai class 6');
    expect(fees[0].agentId).toBe('fees');

    const comms = await agentSelector.selectAgents('send whatsapp reminder to absent parents');
    expect(comms[0].agentId).toBe('comms');

    const tt = await agentSelector.selectAgents('assign substitute teacher for uncovered period');
    expect(tt[0].agentId).toBe('timetable');

    const adm = await agentSelector.selectAgents('how many admission enquiries today');
    expect(adm[0].agentId).toBe('admissions');
  });

  it('scopes down RouteOptions to Top-K micro-agents while preserving the target option', async () => {
    const { scopedOptions, selectedAgents } = await agentSelector.selectScopedOptions(
      'what is the total fees collected and overdue count?',
      SAMPLE_OPTIONS,
      3,
    );

    expect(selectedAgents.map((a) => a.agentId)).toContain('fees');
    expect(scopedOptions.intents.some((i) => i.id === 'FEE_SUMMARY')).toBe(true);
    expect(scopedOptions.intents.some((i) => i.id === 'OVERDUE_FEES_COUNT')).toBe(true);
    const totalBefore =
      SAMPLE_OPTIONS.navigation.length + SAMPLE_OPTIONS.actions.length + SAMPLE_OPTIONS.intents.length;
    const totalAfter =
      scopedOptions.navigation.length + scopedOptions.actions.length + scopedOptions.intents.length;
    expect(totalAfter).toBeLessThan(totalBefore);
  });

  it('always retains NavigationAgent when user asks to open/show a page', async () => {
    const { scopedOptions, selectedAgents } = await agentSelector.selectScopedOptions(
      'fees page dikhao',
      SAMPLE_OPTIONS,
      2,
    );
    expect(selectedAgents.map((a) => a.agentId)).toContain('navigation');
    expect(scopedOptions.navigation.some((n) => n.id === 'nav-fees')).toBe(true);
  });
});
