import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { parentWorkspaceApi } from '../api/parent-workspace.api';
import type { Both, TextTranslation } from '../types';
import type { ParentLang } from './parentDates';

// The choice is saved on the parent's account, so it follows them to any phone. A copy
// on the device covers the time before it reaches the server (no network, for example).
const KEY = 'parent-lang-v1';

interface SavedLang {
  userId: string;
  lang: ParentLang;
  /** False while the account has not got this choice yet. */
  synced: boolean;
}

function readSaved(): SavedLang | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as SavedLang | null;
    return v && (v.lang === 'hi' || v.lang === 'en') ? v : null;
  } catch {
    return null;
  }
}

function writeSaved(value: SavedLang) {
  try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* blocked storage: the account still has it */ }
}

/** For the few shared dialogs that live outside the parent screens. */
export const savedParentLang = (): ParentLang => readSaved()?.lang ?? 'hi';

export function startingLang(userId: string | undefined, onAccount: ParentLang | undefined, saved: SavedLang | null): ParentLang {
  if (saved && saved.userId === userId && !saved.synced) return saved.lang;
  return onAccount ?? saved?.lang ?? 'hi';
}

interface ParentLangValue {
  lang: ParentLang;
  setLang: (lang: ParentLang) => void;
  /** Picks the text for the parent's language: t('फ़ीस', 'Fees'). */
  t: (hi: string, en: string) => string;
  both: (text: Both) => string;
}

const Ctx = createContext<ParentLangValue | null>(null);

export function ParentLangProvider({ children }: { children: ReactNode }) {
  const { user, refreshUser } = useAuth();
  const userId = user?.userId;
  const [lang, setLangState] = useState<ParentLang>(() => startingLang(userId, user?.language, readSaved()));
  const latest = useRef(lang);

  const save = useCallback((next: ParentLang) => {
    if (!userId) return;
    latest.current = next;
    writeSaved({ userId, lang: next, synced: false });
    parentWorkspaceApi.setLanguage(next)
      .then(() => {
        if (latest.current !== next) return;
        writeSaved({ userId, lang: next, synced: true });
        return refreshUser();
      })
      .catch(() => { /* sent again the next time the app opens */ });
  }, [userId, refreshUser]);

  useEffect(() => {
    const saved = readSaved();
    if (saved && saved.userId === userId && !saved.synced) save(saved.lang);
    else if (userId) writeSaved({ userId, lang: latest.current, synced: true });
  }, [userId, save]);

  useEffect(() => {
    const before = document.documentElement.lang;
    document.documentElement.lang = lang;
    return () => { document.documentElement.lang = before; };
  }, [lang]);

  const value = useMemo<ParentLangValue>(() => ({
    lang,
    setLang: (next) => { setLangState(next); save(next); },
    t: (hi, en) => (lang === 'hi' ? hi : en),
    both: (text) => text[lang],
  }), [lang, save]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useParentLang(): ParentLangValue {
  const value = useContext(Ctx);
  if (!value) throw new Error('useParentLang must be used inside ParentLangProvider');
  return value;
}

/** Something staff typed, in the parent's language when a translation exists. `auto` marks
 *  a machine translation no one at school has read yet. */
export function inLang(
  text: { title: string; description?: string; location?: string; translation?: TextTranslation },
  lang: ParentLang,
): { title: string; description?: string; location?: string; auto: boolean } {
  const tr = text.translation;
  if (tr?.language !== lang) return { title: text.title, description: text.description, location: text.location, auto: false };
  return {
    title: tr.title,
    description: tr.description ?? text.description,
    location: tr.location ?? text.location,
    auto: !tr.checked,
  };
}
