import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { principalAssistantApi, ActionPreview, type ChatHistoryTurn } from '../api/principal-assistant.api';
import { usePlanAssistant, spokenPlanReply, type PlanReply } from '@/features/academic-plan/assistant/usePlanAssistant';

export type ActionPreviewStatus = 'pending' | 'editing' | 'executing' | 'error';

export type AssistantMessage =
  | { id: string; role: 'user' | 'assistant'; type: 'text'; content: string; quickReplies?: string[]; ts?: number }
  | { id: string; role: 'assistant'; type: 'substitution_plan'; content: string; date: string }
  | { id: string; role: 'assistant'; type: 'plan'; reply: PlanReply }
  | {
      id: string;
      role: 'assistant';
      type: 'action_preview';
      actionId: string;
      params: Record<string, unknown>;
      preview: ActionPreview;
      status: ActionPreviewStatus;
      error?: string;
    }
  | { id: string; role: 'assistant'; type: 'action_result'; actionId: string; summary: string; notifiedCount?: number };

// Screen to open once an assistant action succeeds, so the result is visible right away.
const ACTION_RESULT_SCREEN: Record<string, string> = {
  SET_TIMETABLE_PERIOD: '/timetable/school',
  MOVE_TIMETABLE_PERIOD: '/timetable/school',
  ASSIGN_SUBSTITUTE: '/timetable/substitutes',
  REVIEW_LEAVE_REQUEST: '/principal/leave-approvals',
  MARK_TEACHER_ABSENT: '/principal/teachers-summary',
  CREATE_EVENT: '/calendar',
  EDIT_EVENT: '/calendar',
  SCHEDULE_STAFF_MEETING: '/calendar',
  SEND_STAFF_MESSAGE: '/messages',
  SEND_NOTICE: '/communication',
  SEND_FEE_REMINDER: '/fees',
  REVIEW_STUDENT_CHANGE_REQUEST: '/principal/approvals',
  REVIEW_MOCK_TEST: '/principal/test-approvals',
  REVIEW_CANDIDATE: '/principal/recruitment',
  ASSIGN_RECEPTION_TASK: '/reception/tasks',
  MARK_STUDENT_EXCUSED: '/attendance',
};

export const usePrincipalAssistant = (options?: { onAssistantText?: (text: string) => void }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const onAssistantText = options?.onAssistantText;
  const [messages, setMessages] = useState<AssistantMessage[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const editSeq = useRef<Record<string, number>>({});

  const mutation = useMutation({
    mutationFn: (vars: { message: string; history: ChatHistoryTurn[]; signal: AbortSignal }) =>
      principalAssistantApi.sendMessage(vars.message, vars.history, vars.signal),
  });

  /** Cancels the in-flight question; its answer is discarded even if it already left the server. */
  const stop = useCallback(() => {
    requestIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    mutation.reset();
  }, [mutation]);

  const plan = usePlanAssistant();
  const { active: planActive, busy: planBusy, handle: handlePlan } = plan;

  const addPlanReply = useCallback(
    (reply: PlanReply) => {
      setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'assistant', type: 'plan', reply }]);
      onAssistantText?.(spokenPlanReply(reply));
    },
    [onAssistantText]
  );

  const sendMessage = useCallback(
    async (text: string, opts?: { replaceId?: string }) => {
      const trimmed = text.trim();
      if (!trimmed || mutation.isPending || planBusy) return;

      // Regenerating: drop the old answer, keep the user's question, and ask again.
      let priorTurns = messages;
      if (opts?.replaceId) {
        const at = messages.findIndex((m) => m.id === opts.replaceId);
        priorTurns = at >= 0 ? messages.slice(0, at) : messages;
        setMessages(priorTurns);
        priorTurns = priorTurns.slice(0, -1); // the question itself is sent as `message`, not history
      } else {
        const userMessage: AssistantMessage = { id: crypto.randomUUID(), role: 'user', type: 'text', content: trimmed, ts: Date.now() };
        setMessages((prev) => [...prev, userMessage]);
      }

      // On the Academic Plan screens, planner requests are handled first; anything
      // else (null) goes to the normal assistant below.
      if (planActive && !opts?.replaceId) {
        const reply = await handlePlan(trimmed);
        if (reply) {
          addPlanReply(reply);
          return;
        }
      }

      // Last few plain-text turns, so a short follow-up ("and for class 7?") keeps its context.
      const history: ChatHistoryTurn[] = priorTurns
        .filter((m): m is Extract<AssistantMessage, { type: 'text' }> => m.type === 'text')
        .slice(-4)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 1200) }));

      const controller = new AbortController();
      abortRef.current = controller;
      const requestId = ++requestIdRef.current;

      mutation.mutate({ message: trimmed, history, signal: controller.signal }, {
        onSuccess: (result) => {
          if (requestId !== requestIdRef.current) return; // stopped by the user
          if (result.type === 'navigate') {
            setMessages((prev) => [
              ...prev,
              { id: crypto.randomUUID(), role: 'assistant', type: 'text', content: result.reply, ts: Date.now() },
            ]);
            onAssistantText?.(result.reply);
            // Brief pause so the confirmation is visible/audible before the page changes.
            window.setTimeout(() => navigate(result.path), 450);
            return;
          }
          if (result.type === 'substitution_plan') {
            onAssistantText?.(result.reply);
            setMessages((prev) => [
              ...prev,
              { id: crypto.randomUUID(), role: 'assistant', type: 'substitution_plan', content: result.reply, date: result.date },
            ]);
            return;
          }
          if (result.type === 'text') {
            // Never show a blank bubble, whatever the server sent.
            const reply = result.reply?.trim() || "I couldn't put an answer together for that. Please try again.";
            onAssistantText?.(reply);
            setMessages((prev) => [
              ...prev,
              { id: crypto.randomUUID(), role: 'assistant', type: 'text', content: reply, quickReplies: result.quickReplies, ts: Date.now() },
            ]);
            return;
          }
          onAssistantText?.(`${result.preview.title} is ready. Please review the details and approve.`);
          setMessages((prev) => [
            ...prev,
            {
              id: crypto.randomUUID(),
              role: 'assistant',
              type: 'action_preview',
              actionId: result.actionId,
              params: result.params,
              preview: result.preview,
              status: 'pending',
            },
          ]);
        },
      });
    },
    [messages, mutation, navigate, onAssistantText, planActive, planBusy, handlePlan, addPlanReply]
  );

  /** Updates one field locally, then re-previews server-side to refresh conflict warnings. Never mutates. */
  const onEditField = useCallback(async (messageId: string, key: string, value: unknown) => {
    let actionId = '';
    let nextParams: Record<string, unknown> = {};

    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId || m.type !== 'action_preview') return m;
        nextParams = { ...m.params, [key]: value };
        actionId = m.actionId;
        return { ...m, params: nextParams, status: 'editing' };
      })
    );
    if (!actionId) return;

    const seq = (editSeq.current[messageId] = (editSeq.current[messageId] ?? 0) + 1);
    try {
      const result = await principalAssistantApi.previewAction(actionId, nextParams);
      if (editSeq.current[messageId] !== seq) return; // a newer edit is in flight - drop this stale response
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId && m.type === 'action_preview'
            ? { ...m, params: result.params, preview: result.preview, status: 'pending' }
            : m
        )
      );
    } catch (err) {
      if (editSeq.current[messageId] !== seq) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId && m.type === 'action_preview' ? { ...m, status: 'error', error: (err as Error).message } : m
        )
      );
    }
  }, []);

  const onApprove = useCallback(async (messageId: string) => {
    let actionId = '';
    let params: Record<string, unknown> = {};

    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId || m.type !== 'action_preview') return m;
        actionId = m.actionId;
        params = m.params;
        return { ...m, status: 'executing' };
      })
    );
    if (!actionId) return;

    try {
      const result = await principalAssistantApi.executeAction(actionId, params);
      // Screens behind the open assistant (e.g. the School Timetable grid) refresh at once.
      void queryClient.invalidateQueries({ queryKey: ['timetable'] });
      // Show the person the screen where the thing they just asked for now lives.
      const screen = ACTION_RESULT_SCREEN[actionId];
      if (screen) window.setTimeout(() => navigate(screen), 350);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { id: m.id, role: 'assistant', type: 'action_result', actionId: result.actionId, summary: result.summary, notifiedCount: result.notifiedCount }
            : m
        )
      );
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId && m.type === 'action_preview' ? { ...m, status: 'error', error: (err as Error).message } : m
        )
      );
    }
  }, [navigate, queryClient]);

  /** Asks the same question again in place of the given answer. */
  const regenerate = useCallback(
    (answerId: string) => {
      const at = messages.findIndex((m) => m.id === answerId);
      const question = at > 0 ? messages[at - 1] : undefined;
      if (question?.type === 'text' && question.role === 'user') void sendMessage(question.content, { replaceId: answerId });
    },
    [messages, sendMessage],
  );

  const onCancel = useCallback((messageId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  }, []);

  return {
    messages,
    sendMessage,
    regenerate,
    onEditField,
    onApprove,
    onCancel,
    isLoading: mutation.isPending || planBusy,
    stop,
    error: mutation.error,
    planActive,
    planControls: { statuses: plan.statuses, apply: plan.apply, cancel: plan.cancel },
    addPlanReply,
  };
};
