import { useCallback, useEffect, useRef, useState } from 'react';
import { cleanSpeechText, joinHeard, speechParts } from '../lib/speech';

// Browser-native voice I/O (Web Speech API) — tuned for Indian English & Hindi/Hinglish:
// 1. Uses continuous recognition with a 1.5s silence debounce so a brief breath pause
//    mid-sentence does not cut the user off early.
// 2. Falls back to the latest interim transcript if `onend` fires before the browser
//    marks the final segment `isFinal = true` (fixes dropped phrases on mobile Chrome/Safari).
// 3. Normalizes common school ERP speech-to-text mishearings ("attendence", "time table", "fess").
// 4. Cleans markdown formatting before speaking replies aloud and prefers natural en-IN/hi-IN voices.

export type VoiceLang = 'en-IN' | 'hi-IN';

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow the microphone in your browser settings and try again.',
  'service-not-allowed': 'Microphone access is blocked. Allow the microphone in your browser settings and try again.',
  'no-speech': "I didn't hear anything. Tap the mic and try again.",
  'audio-capture': 'No microphone was found on this device.',
  network: 'Voice recognition needs an internet connection.',
};

const SPOKEN_NUMBERS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5',
  six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12',
};

/** Cleans common STT mishearings for school terms without altering user intent. */
function normalizeTranscript(raw: string): string {
  let s = raw.trim().replace(/\s+/g, ' ');
  if (!s) return '';
  s = s
    .replace(/\battendence\b/gi, 'attendance')
    .replace(/\btime\s+table\b/gi, 'timetable')
    .replace(/\bdate\s+sheet\b/gi, 'datesheet')
    .replace(/\breport\s+cards?\b/gi, (m) => m.toLowerCase())
    .replace(/\b(?:fess|feese)\b/gi, 'fees')
    .replace(/\bdefaulter\s+list\b/gi, 'fee defaulters')
    .replace(/\bclass\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/gi, (_, word: string) => {
      return `Class ${SPOKEN_NUMBERS[word.toLowerCase()] ?? word}`;
    })
    .replace(/\bclass\s+(\d{1,2})\s+([a-d])\b/gi, (_, num: string, sec: string) => `Class ${num}${sec.toUpperCase()}`);
  return s;
}

const SILENCE_DEBOUNCE_MS = 1500;

interface UseVoiceOptions {
  lang: VoiceLang;
  /** Called once with the final transcript when the user stops speaking. */
  onFinalTranscript: (text: string) => void;
}

export const useVoice = ({ lang, onFinalTranscript }: UseVoiceOptions) => {
  const supported = getRecognitionCtor() !== null;
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalRef = useRef('');
  const latestInterimRef = useRef('');
  const silenceTimerRef = useRef<number | null>(null);
  const onFinalRef = useRef(onFinalTranscript);
  onFinalRef.current = onFinalTranscript;

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    clearSilenceTimer();
    recognitionRef.current?.stop();
  }, [clearSilenceTimer]);

  /** Stops listening and forgets what was heard (the window closed, or a new chat began). */
  const cancelListening = useCallback(() => {
    clearSilenceTimer();
    const rec = recognitionRef.current;
    recognitionRef.current = null; // its late events are ignored from here on
    rec?.abort();
    setListening(false);
    setInterim('');
  }, [clearSilenceTimer]);

  const startListening = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;
    // Silence any reply currently being read aloud.
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();

    cancelListening();
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    finalRef.current = '';
    latestInterimRef.current = '';
    setInterim('');
    setVoiceError(null);

    const scheduleAutoStop = () => {
      clearSilenceTimer();
      silenceTimerRef.current = window.setTimeout(() => {
        recognitionRef.current?.stop();
      }, SILENCE_DEBOUNCE_MS);
    };

    rec.onresult = (e) => {
      if (recognitionRef.current !== rec) return;
      const finals: string[] = [];
      const interims: string[] = [];
      for (let i = 0; i < e.results.length; i++) (e.results[i].isFinal ? finals : interims).push(e.results[i][0].transcript);
      finalRef.current = joinHeard(finals);
      latestInterimRef.current = joinHeard(interims);
      const combined = joinHeard([finalRef.current, latestInterimRef.current]);
      setInterim(combined);
      if (combined) scheduleAutoStop();
    };
    rec.onerror = (e) => {
      if (recognitionRef.current !== rec) return;
      clearSilenceTimer();
      if (e.error === 'aborted') return;
      // Ignore 'no-speech' if we already captured partial words
      if (e.error === 'no-speech' && (finalRef.current || latestInterimRef.current)) return;
      setVoiceError(ERROR_MESSAGES[e.error] ?? 'Voice input failed. Please try again.');
    };
    rec.onend = () => {
      if (recognitionRef.current !== rec) return;
      recognitionRef.current = null;
      clearSilenceTimer();
      setListening(false);
      setInterim('');
      const captured = joinHeard([finalRef.current, latestInterimRef.current]);
      finalRef.current = '';
      latestInterimRef.current = '';
      const normalized = normalizeTranscript(captured);
      if (normalized) onFinalRef.current(normalized);
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setVoiceError('Voice input failed. Please try again.');
    }
  }, [lang, clearSilenceTimer, cancelListening]);

  const speak = useCallback(
    (text: string) => {
      if (!ttsSupported || !text) return;
      const cleaned = cleanSpeechText(text);
      if (!cleaned) return;
      window.speechSynthesis.cancel();
      // The voice follows the words being read, not the mic setting: English in a Hindi voice is hard to follow.
      const targetLang: VoiceLang = /[ऀ-ॿ]/.test(cleaned) ? 'hi-IN' : 'en-IN';
      const voices = window.speechSynthesis.getVoices?.() ?? [];
      const matchingVoice =
        voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase() && /natural|google|siri|lekha|rishi/i.test(v.name)) ??
        voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2).toLowerCase()));
      for (const part of speechParts(cleaned)) {
        const utter = new SpeechSynthesisUtterance(part);
        utter.lang = targetLang;
        utter.rate = 1;
        if (matchingVoice) utter.voice = matchingVoice;
        window.speechSynthesis.speak(utter);
      }
    },
    [ttsSupported],
  );

  const cancelSpeech = useCallback(() => {
    if (ttsSupported) window.speechSynthesis.cancel();
  }, [ttsSupported]);

  useEffect(
    () => () => {
      clearSilenceTimer();
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      rec?.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    },
    [clearSilenceTimer],
  );

  return {
    supported,
    ttsSupported,
    listening,
    interim,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    startListening,
    stopListening,
    cancelListening,
    speak,
    cancelSpeech,
  };
};
