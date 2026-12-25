import { useCallback, useEffect, useRef, useState } from 'react';
import { staffAssistantApi, type AskPayload } from './staffAssistant.api';

export interface StaffAnswer {
  text: string;
  quickReplies?: string[];
  screens?: { path: string; label: string }[];
  /** Nothing came back, so the caller may show its own guide instead. */
  failed?: boolean;
}

export interface StaffTurn extends StaffAnswer {
  id: number;
  role: 'user' | 'assistant';
}

const inHindi = (s: string) => /[\u0900-\u097F]/.test(s);

function failure(err: unknown, message: string): StaffAnswer {
  const status = (err as { response?: { status?: number } })?.response?.status;
  const hi = inHindi(message);
  if (status === 429) {
    return { failed: true, text: hi ? 'एक साथ बहुत सारे सवाल हो गए। एक मिनट बाद फिर पूछिए।' : 'That was a lot of questions at once. Please ask again in a minute.' };
  }
  if (!status) {
    return { failed: true, text: hi ? 'स्कूल सिस्टम से संपर्क नहीं हो पाया। इंटरनेट देखकर फिर पूछिए।' : "I couldn't reach the school system. Check your internet and ask again." };
  }
  return { failed: true, text: hi ? 'मैं यह अभी नहीं देख पाया। थोड़ी देर में फिर पूछिए।' : "I couldn't look that up just now. Please ask again in a moment." };
}

/** Sends a question to the assistant and always resolves to something to show; null only when it was stopped. */
export function useStaffAssistant() {
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const freshRef = useRef(true);
  const recentRef = useRef<NonNullable<AskPayload['recent']>>([]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  /** Remember something this screen answered by itself, so a follow-up to it still makes sense. */
  const note = useCallback((question: string, reply: string) => {
    recentRef.current = [...recentRef.current, { question: question.slice(0, 500), reply: reply.slice(0, 900) }].slice(-3);
  }, []);

  const newChat = useCallback(() => {
    stop();
    freshRef.current = true;
    recentRef.current = [];
  }, [stop]);

  const ask = useCallback(async (message: string): Promise<StaffAnswer | null> => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    try {
      const reply = await staffAssistantApi.ask({ message: message.slice(0, 1000), fresh: freshRef.current || undefined, recent: recentRef.current }, controller.signal);
      if (controller.signal.aborted) return null;
      freshRef.current = false;
      recentRef.current = [];
      if (reply.type === 'navigate') {
        return { text: reply.lang === 'hi' ? 'यहाँ से खोलिए:' : 'You can open it here:', screens: [{ path: reply.path, label: reply.label }] };
      }
      return { text: reply.reply, quickReplies: reply.quickReplies, screens: reply.screens };
    } catch (err) {
      return controller.signal.aborted ? null : failure(err, message);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setBusy(false);
      }
    }
  }, []);

  return { ask, note, stop, newChat, busy };
}

/** The same, plus the conversation on screen, for dashboards that have no chat of their own. */
export function useStaffChat() {
  const { ask, note, newChat, stop, busy } = useStaffAssistant();
  const [turns, setTurns] = useState<StaffTurn[]>([]);
  const nextId = useRef(1);

  const send = useCallback(async (text: string): Promise<StaffAnswer | null> => {
    const message = text.trim();
    if (!message) return null;
    const id = nextId.current;
    nextId.current += 2;
    setTurns((t) => [...t, { id, role: 'user', text: message }]);
    const answer = await ask(message);
    if (answer) setTurns((t) => [...t, { ...answer, id: id + 1, role: 'assistant' }]);
    return answer;
  }, [ask]);

  const clear = useCallback(() => {
    newChat();
    setTurns([]);
  }, [newChat]);

  return { turns, send, note, clear, stop, busy };
}
