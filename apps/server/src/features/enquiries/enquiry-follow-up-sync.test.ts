// The enquiry's follow-up date and the Call backs list (follow-up records) must agree.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../../lib/auth-context';

vi.mock('./enquiry.repository', () => ({
  enquiryRepository: { create: vi.fn(), findById: vi.fn(), update: vi.fn(), updateStage: vi.fn(), setFollowUpDate: vi.fn() },
}));
vi.mock('../follow-ups/follow-up.repository', () => ({
  followUpRepository: { findOpenForEnquiry: vi.fn(), moveDue: vi.fn(), create: vi.fn(), closeOpenForEnquiry: vi.fn() },
}));
vi.mock('../audit/audit.service', () => ({ auditService: { log: vi.fn() } }));
vi.mock('../students/student.service', () => ({ studentService: {} }));

import { enquiryRepository } from './enquiry.repository';
import { followUpRepository } from '../follow-ups/follow-up.repository';
import { enquiryService } from './enquiry.service';
import { listEnquiriesSchema } from './enquiry.validation';

const ctx = { userId: 'U1', schoolId: 'S1', role: 'receptionist', displayName: 'Desk' } as unknown as AuthContext;
const ID = '64b000000000000000000001';
const enquiry = (stage = 'new') => ({ _id: { toString: () => ID }, stage });
afterEach(() => vi.clearAllMocks());

describe('enquiry follow-up date', () => {
  it('creates a follow-up when an enquiry is saved with a date', async () => {
    vi.mocked(enquiryRepository.create).mockResolvedValue(enquiry() as never);
    vi.mocked(followUpRepository.findOpenForEnquiry).mockResolvedValue([] as never);
    await enquiryService.createEnquiry({
      studentName: 'Kabir', interestedClass: '6', parentName: 'Ravi', parentPhone: '9876543210',
      source: 'walk_in', followUpDate: '2026-12-28T00:00:00.000Z',
    }, ctx);
    expect(followUpRepository.create).toHaveBeenCalledWith(expect.objectContaining({
      schoolId: 'S1', enquiryId: ID, dueDate: new Date('2026-12-28T00:00:00.000Z'), assignedToId: 'U1', channel: 'call',
    }));
  });

  it('moves the open follow-up instead of adding a second one', async () => {
    vi.mocked(enquiryRepository.findById).mockResolvedValue(enquiry() as never);
    vi.mocked(enquiryRepository.update).mockResolvedValue(enquiry() as never);
    vi.mocked(followUpRepository.findOpenForEnquiry).mockResolvedValue([{ _id: 'F1', dueDate: new Date('2026-12-26T00:00:00.000Z') }] as never);
    await enquiryService.updateEnquiry(ID, { followUpDate: '2026-12-30T00:00:00.000Z' }, ctx);
    expect(followUpRepository.moveDue).toHaveBeenCalledWith('F1', 'S1', new Date('2026-12-30T00:00:00.000Z'));
    expect(followUpRepository.create).not.toHaveBeenCalled();
  });

  it('closes the follow-ups and clears the date when the enquiry is lost', async () => {
    vi.mocked(enquiryRepository.findById).mockResolvedValue(enquiry('contacted') as never);
    vi.mocked(enquiryRepository.updateStage).mockResolvedValue(enquiry('lost') as never);
    await enquiryService.updateStage(ID, { stage: 'lost' }, ctx);
    expect(followUpRepository.closeOpenForEnquiry).toHaveBeenCalledWith(ID, 'S1', 'Enquiry lost');
    expect(enquiryRepository.setFollowUpDate).toHaveBeenCalledWith(ID, 'S1', null);
  });

  it('leaves follow-ups alone on an ordinary stage change', async () => {
    vi.mocked(enquiryRepository.findById).mockResolvedValue(enquiry('new') as never);
    vi.mocked(enquiryRepository.updateStage).mockResolvedValue(enquiry('contacted') as never);
    await enquiryService.updateStage(ID, { stage: 'contacted' }, ctx);
    expect(followUpRepository.closeOpenForEnquiry).not.toHaveBeenCalled();
  });
});

describe('the follow-ups-due list', () => {
  it('reads openOnly from the query string', () => {
    expect(listEnquiriesSchema.parse({ openOnly: 'true' }).openOnly).toBe(true);
    expect(listEnquiriesSchema.parse({ openOnly: '0' }).openOnly).toBe(false);
    expect(listEnquiriesSchema.parse({}).openOnly).toBe(false);
  });
});
