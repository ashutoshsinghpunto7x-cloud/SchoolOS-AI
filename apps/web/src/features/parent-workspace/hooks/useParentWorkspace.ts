import { useCallback, useSyncExternalStore } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { parentWorkspaceApi } from '../api/parent-workspace.api';
import { useParentLang } from '../lib/ParentLangContext';

// One shared choice of child for every screen and sheet. It lasts for the browser
// session, so a refresh does not jump back to the first child.
const STORAGE_KEY = 'schoolos.parent.activeChildId';
const listeners = new Set<() => void>();

const readChildId = () => {
  try { return sessionStorage.getItem(STORAGE_KEY) ?? undefined; } catch { return undefined; }
};
function setActiveChildId(id: string) {
  try { sessionStorage.setItem(STORAGE_KEY, id); } catch { /* blocked storage: first child stays selected */ }
  listeners.forEach((l) => l());
}

export function useParentWorkspace() {
  const childId = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    readChildId,
  );
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['parent-workspace', childId],
    queryFn: () => parentWorkspaceApi.getWorkspace(childId),
    placeholderData: keepPreviousData,
  });
  const children = data?.children ?? [];

  return {
    data,
    children,
    activeChild: children.find((c) => c._id === childId) ?? children[0],
    isLoading,
    isError,
    refetch,
    setActiveChildId,
  };
}

const first = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Names in the parent's language. */
export function useNames() {
  const { lang } = useParentLang();
  const full = useCallback((p: { name: string; nameHi: string }) => (lang === 'hi' ? p.nameHi : p.name), [lang]);
  return { full, first: useCallback((p: { name: string; nameHi: string }) => first(full(p)), [full]) };
}

/** "आरव और अन्वी" / "Aarav and Anvi" */
export function listNames(names: string[], and: string): string {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`;
}
