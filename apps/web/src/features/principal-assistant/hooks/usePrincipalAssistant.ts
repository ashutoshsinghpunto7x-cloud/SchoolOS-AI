import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { principalAssistantApi, ActionPreview, type PreviewField, type ChatHistoryTurn, type ReportCardView } from '../api/principal-assistant.api';
import { ACTION_SCREEN, buildStartDemo, playAssistantDemo } from '../lib/assistantStage';
import { usePlanAssistant, spokenPlanReply, type PlanReply } from '@/features/academic-plan/assistant/usePlanAssistant';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { handleTaskCommand, resetTaskConversation } from '@/features/reminders/taskCommands';
import { askedInHindi, taskReplyInHindi } from '@/features/reminders/taskRepliesHindi';

export type ActionPreviewStatus = 'pending' | 'editing' | 'executing' | 'error';

export type AssistantMessage =
  | { id: string; role: 'user' | 'assistant'; type: 'text'; content: string; quickReplies?: string[]; reportCard?: ReportCardView; lang?: 'en' | 'hi'; ts?: number }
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

export const usePrincipalAssistant = (options?: { onAssistantText?: (text: string) => void }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const onAssistantText = options?.onAssistantText;
  const { user } = useAuth();
  const salutation = user?.role === 'principal' ? "Ma'am" : undefined;
  const [localBusy, setLocalBusy] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const editSeq = useRef<Record<string, number>>({});
  /** A "New chat" still reaching the server; the next question waits for it. */
  const resetRef = useRef<Promise<void>>(Promise.resolve());
  const [resetError, setResetError] = useState<Error | null>(null);

  /** Opens the screen this action touches (if not already there) and plays the fill-in demo on it. */
  const openScreenAndPoint = useCallback((actionId: string, title: string, fields: PreviewField[]) => {
    const screen = ACTION_SCREEN[actionId];
    if (!screen) return;
    if (window.location.pathname !== screen) navigate(screen);
    // Let the page mount first; the overlay then waits for the target element itself.
    window.setTimeout(() => playAssistantDemo(buildStartDemo(actionId, title, fields)), 350);
  }, [navigate]);

  const mutation = useMutation({
    mutationFn: async (vars: { message: string; history: ChatHistoryTurn[]; signal: AbortSignal }) => {
      await resetRef.current;
      return principalAssistantApi.sendMessage(vars.message, vars.history, vars.signal);
    },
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

  const { reset: resetPlan } = plan;

  /** Starts over: clears the chat on screen and what the server remembers about it. */
  const newChat = useCallback(() => {
    stop();
    resetPlan();
    resetTaskConversation();
    setMessages([]);
    setResetError(null);
    editSeq.current = {};
    playAssistantDemo({ kind: 'cancel' });
    resetRef.current = principalAssistantApi.resetConversation().catch((err: Error) => setResetError(err));
  }, [stop, resetPlan]);

  const sendMessage = useCallback(
    async (text: string, opts?: { replaceId?: string }) => {
      const trimmed = text.trim();
      if (!trimmed || mutation.isPending || planBusy || localBusy) return;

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

      // The principal's own to-do list and reminders live on this device, so
      // those requests are answered here, instantly ("remind me at 3 pm to…").
      if (!opts?.replaceId) {
        setLocalBusy(true);
        let local: Awaited<ReturnType<typeof handleTaskCommand>> = null;
        try { local = await handleTaskCommand(trimmed, { salutation }); } catch { local = null; } finally { setLocalBusy(false); }
        if (local) {
          if (askedInHindi(trimmed)) local = taskReplyInHindi(local, salutation);
          mutation.reset(); // an earlier server error shouldn't stay under a fresh answer
          const reply = local.reply;
          setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'assistant', type: 'text', content: reply, quickReplies: local!.quickReplies, ts: Date.now() }]);
          onAssistantText?.(reply.replace(/\*\*/g, ''));
          return;
        }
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
              { id: crypto.randomUUID(), role: 'assistant', type: 'text', content: reply, quickReplies: result.quickReplies, reportCard: result.reportCard, lang: result.lang, ts: Date.now() },
            ]);
            return;
          }
          onAssistantText?.(result.lang === 'hi'
            ? 'विवरण तैयार है। कृपया जाँचकर मंज़ूरी दीजिए।'
            : `${result.preview.title} is ready. Please review the details and approve.`);
          openScreenAndPoint(result.actionId, result.preview.title, result.preview.fields);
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
    [messages, mutation, navigate, onAssistantText, planActive, planBusy, localBusy, salutation, handlePlan, addPlanReply, openScreenAndPoint]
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
      playAssistantDemo(buildStartDemo(actionId, result.preview.title, result.preview.fields));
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
    playAssistantDemo({ kind: 'saving' });

    try {
      const result = await principalAssistantApi.executeAction(actionId, params);
      // Screens behind the open assistant (e.g. the School Timetable grid) refresh at once.
      void queryClient.invalidateQueries({ queryKey: ['timetable'] });
      // Show the person the screen where the thing they just asked for now lives.
      playAssistantDemo({ kind: 'done', text: result.summary });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { id: m.id, role: 'assistant', type: 'action_result', actionId: result.actionId, summary: result.summary, notifiedCount: result.notifiedCount }
            : m
        )
      );
    } catch (err) {
      playAssistantDemo({ kind: 'cancel' });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId && m.type === 'action_preview' ? { ...m, status: 'error', error: (err as Error).message } : m
        )
      );
    }
  }, [queryClient]);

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
    playAssistantDemo({ kind: 'cancel' });
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  }, []);

  return {
    messages,
    sendMessage,
    regenerate,
    onEditField,
    onApprove,
    onCancel,
    isLoading: mutation.isPending || planBusy || localBusy,
    stop,
    newChat,
    isExecuting: messages.some((m) => m.type === 'action_preview' && m.status === 'executing'),
    error: mutation.error ?? resetError,
    planActive,
    planControls: { statuses: plan.statuses, apply: plan.apply, cancel: plan.cancel },
    addPlanReply,
  };
};
