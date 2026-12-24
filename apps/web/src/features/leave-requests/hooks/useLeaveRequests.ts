import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { leaveRequestsApi } from '../api/leave-requests.api';
import type { CreateLeaveRequestPayload, RejectLeaveRequestPayload } from '@schoolos/types';

export const leaveRequestKeys = {
  mine: ['leave-requests', 'mine'] as const,
  pending: ['leave-requests', 'pending'] as const,
  detail: (id: string) => ['leave-requests', 'detail', id] as const,
};

export const useMyLeaveRequests = () =>
  useQuery({
    queryKey: leaveRequestKeys.mine,
    queryFn: leaveRequestsApi.listMine,
    staleTime: 30_000,
  });

export const useLeaveRequest = (id: string | undefined) =>
  useQuery({
    queryKey: leaveRequestKeys.detail(id ?? ''),
    queryFn: () => leaveRequestsApi.getById(id!),
    enabled: !!id,
  });

export const usePendingLeaveRequests = (enabled = true) =>
  useQuery({
    queryKey: leaveRequestKeys.pending,
    queryFn: leaveRequestsApi.listPending,
    staleTime: 30_000,
    enabled,
  });

export const useCreateLeaveRequest = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateLeaveRequestPayload) => leaveRequestsApi.create(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: leaveRequestKeys.mine }),
  });
};

export const useApproveLeaveRequest = () => {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (id: string) => leaveRequestsApi.approve(id),
    onSuccess: (approved) => {
      // A class teacher on leave: prompt to arrange who marks the class (first-period substitute or an appointee).
      const cover = approved?.coverNeeded;
      if (cover) {
        toast.warning(`Arrange cover for ${cover.classes.join(', ')}`, {
          description: `${approved.teacherName} is their class teacher. Assign the first-period substitute so attendance gets marked.`,
          duration: 12000,
          action: { label: 'Arrange', onClick: () => navigate(cover.actionPath) },
        });
      }
      qc.invalidateQueries({ queryKey: ['leave-requests'] });
      // Approving a leave changes which periods need a substitute.
      qc.invalidateQueries({ queryKey: ['timetable'] });
      // Teachers Present/Absent + weekly attendance are derived from approved leaves.
      qc.invalidateQueries({ queryKey: ['principal'] });
    },
  });
};

export const useRejectLeaveRequest = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: RejectLeaveRequestPayload }) =>
      leaveRequestsApi.reject(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['leave-requests'] });
      qc.invalidateQueries({ queryKey: ['timetable'] });
      qc.invalidateQueries({ queryKey: ['principal'] });
    },
  });
};
