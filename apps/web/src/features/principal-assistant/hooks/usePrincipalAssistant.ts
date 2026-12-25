import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { principalAssistantApi, ActionPreview, type ChatHistoryTurn, type ReportCardView } from '../api/principal-assistant.api';
import { ACTION_SCREEN, buildStartDemo, playAssistantDemo } from '../lib/assistantStage';
import { usePlanAssistant, spokenPlanReply, type PlanReply } from '@/features/academic-plan/assistant/usePlanAssistant';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { handleTaskCommand, resetTaskConversation } from '@/features/reminders/taskCommands';
import { askedInHindi, taskReplyInHindi } from '@/features/reminders/taskRepliesHindi';
import { AssistantError, plainConfirmError, plainQuestionError } from '../lib/plainError';
import { parseConfirmation } from '@/features/academic-plan/assistant/confirmation';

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
      /** The last change could not be checked, so the card is not what would be saved. */
      unchecked?: boolean;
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
  /** The chat as it is now, for handlers that must read a card before changing it. */
  const messagesRef = useRef<AssistantMessage[]>(messages);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  const cardById = (id: string) => {
    const m = messagesRef.current.find((x) => x.id === id);
    return m?.type === 'action_preview' ? m : null;
  };
  const changeCard = useCallback((id: string, change: Partial<Extract<AssistantMessage, { type: 'action_preview' }>>) => {
    const apply = (list: AssistantMessage[]) => list.map((m) => (m.id === id && m.type === 'action_preview' ? { ...m, ...change } : m));
    // Kept in step at once, so a second tap in the same moment sees the first.
    messagesRef.current = apply(messagesRef.current);
    setMessages(apply);
  }, []);

  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const editSeq = useRef<Record<string, number>>({});
  /** A "New chat" still reaching the server; the next question waits for it. */
  const resetRef = useRef<Promise<void>>(Promise.resolve());
  const [resetError, setResetError] = useState<Error | null>(null);

  /** Opens the screen this action touches (if not already there) and plays the fill-in demo on it. */
  const openScreenAndPoint = useCallback((actionId: string, { title, fields, blocked }: ActionPreview) => {
    const screen = ACTION_SCREEN[actionId];
    // While something still has to be chosen or filled in there is nothing to point at, and the card needs the attention.
    if (!screen || blocked) return;
    if (window.location.pathname !== screen) navigate(screen);
    // Let the page mount first; the overlay then waits for the target element itself.
    window.setTimeout(() => playAssistantDemo(buildStartDemo(actionId, title, fields)), 350);
  }, [navigate]);

  const mutation = useMutation({
    mutationFn: async (vars: { message: string; history: ChatHistoryTurn[]; signal: AbortSignal; cardWaiting: boolean }) => {
      await resetRef.current;
      return principalAssistantApi.sendMessage(vars.message, vars.history, vars.signal, vars.cardWaiting);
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
    async (text: string, opts?: { replaceId?: string; retry?: boolean }) => {
      const trimmed = text.trim();
      if (!trimmed || mutation.isPending || planBusy || localBusy) return;

      // Regenerating: drop the old answer, keep the user's question, and ask again.
      let priorTurns = messages;
      const again = !!(opts?.replaceId || opts?.retry);
      if (opts?.retry) {
        priorTurns = messages.slice(0, -1); // the question is already on screen
      } else if (opts?.replaceId) {
        const at = messages.findIndex((m) => m.id === opts.replaceId);
        priorTurns = at >= 0 ? messages.slice(0, at) : messages;
        setMessages(priorTurns);
        priorTurns = priorTurns.slice(0, -1); // the question itself is sent as `message`, not history
      } else {
        const userMessage: AssistantMessage = { id: crypto.randomUUID(), role: 'user', type: 'text', content: trimmed, ts: Date.now() };
        setMessages((prev) => [...prev, userMessage]);
      }

      // "No" / "cancel" said straight after a card closes that card. "Yes" never saves: only Confirm does.
      const card = priorTurns[priorTurns.length - 1];
      const cardOpen = card?.type === 'action_preview' && card.status !== 'executing';
      if (!again && cardOpen && parseConfirmation(trimmed) === 'no') {
        const reply = askedInHindi(trimmed) ? 'ठीक है। कुछ भी भेजा या बदला नहीं गया।' : 'All right. Nothing was sent or changed.';
        mutation.reset();
        playAssistantDemo({ kind: 'cancel' });
        setMessages((prev) => [...prev.filter((m) => m.id !== card.id), { id: crypto.randomUUID(), role: 'assistant', type: 'text', content: reply, ts: Date.now() }]);
        onAssistantText?.(reply);
        return;
      }

      // The principal's own to-do list and reminders live on this device, so
      // those requests are answered here, instantly ("remind me at 3 pm to…").
      if (!again) {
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
      if (planActive && !again) {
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

      mutation.mutate({ message: trimmed, history, signal: controller.signal, cardWaiting: cardOpen }, {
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
            ? (result.preview.blocked ? 'कार्ड में कुछ जानकारी बाकी है। कृपया देखकर चुनिए या भरिए।' : 'विवरण तैयार है। कृपया जाँचकर Confirm दबाइए।')
            : result.preview.blocked ? `${result.preview.title}. ${result.preview.blocked}` : `${result.preview.title} is ready. Please check the details and press Confirm.`);
          openScreenAndPoint(result.actionId, result.preview);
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
    const card = cardById(messageId);
    if (!card || card.status === 'executing') return;
    const { actionId } = card;
    const nextParams = { ...card.params, [key]: value };
    changeCard(messageId, { params: nextParams, status: 'editing', error: undefined });

    const seq = (editSeq.current[messageId] = (editSeq.current[messageId] ?? 0) + 1);
    try {
      const result = await principalAssistantApi.previewAction(actionId, nextParams);
      if (editSeq.current[messageId] !== seq) return; // a newer edit is in flight - drop this stale response
      changeCard(messageId, { params: result.params, preview: result.preview, status: 'pending', unchecked: false });
      if (result.preview.blocked) playAssistantDemo({ kind: 'cancel' });
      else openScreenAndPoint(actionId, result.preview);
    } catch (err) {
      if (editSeq.current[messageId] !== seq) return;
      changeCard(messageId, { status: 'error', error: plainQuestionError(err, false), unchecked: true });
    }
  }, [changeCard, openScreenAndPoint]);

  const onApprove = useCallback(async (messageId: string) => {
    const card = cardById(messageId);
    if (!card || card.status === 'executing' || card.status === 'editing' || card.unchecked || card.preview.blocked) return;
    const { actionId, params, preview } = card;
    // One id per card and wording of it: a second try of the same thing is recognised, an edited card is a new thing.
    const requestId = `${messageId}-${editSeq.current[messageId] ?? 0}`;
    changeCard(messageId, { status: 'executing', error: undefined });
    playAssistantDemo({ kind: 'saving' });

    try {
      const result = await principalAssistantApi.executeAction(actionId, params, requestId, preview.stamp);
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
      const error = plainConfirmError(err);
      if (err instanceof AssistantError && err.code === 'CARD_CHANGED') {
        // Show the records as they are now; the person decides again.
        const fresh = await principalAssistantApi.previewAction(actionId, params).catch(() => null);
        changeCard(messageId, fresh ? { params: fresh.params, preview: fresh.preview, status: 'error', error } : { status: 'error', error, unchecked: true });
        return;
      }
      changeCard(messageId, { status: 'error', error });
    }
  }, [queryClient, changeCard]);

  /** Asks the same question again in place of the given answer. */
  const regenerate = useCallback(
    (answerId: string) => {
      const at = messages.findIndex((m) => m.id === answerId);
      const question = at > 0 ? messages[at - 1] : undefined;
      if (question?.type === 'text' && question.role === 'user') void sendMessage(question.content, { replaceId: answerId });
    },
    [messages, sendMessage],
  );

  const last = messages[messages.length - 1];
  const unanswered = last?.type === 'text' && last.role === 'user' ? last.content : null;
  const failure = mutation.error ?? resetError;
  /** Asks the question that got no answer once more. Null when there is nothing to ask again. */
  const retry = mutation.error && unanswered ? () => void sendMessage(unanswered, { retry: true }) : null;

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
    error: failure ? plainQuestionError(failure, askedInHindi(unanswered ?? '')) : null,
    retry,
    planActive,
    planControls: { statuses: plan.statuses, apply: plan.apply, cancel: plan.cancel },
    addPlanReply,
  };
};
