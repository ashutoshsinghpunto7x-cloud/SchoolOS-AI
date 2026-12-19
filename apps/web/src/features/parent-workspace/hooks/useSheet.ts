import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export const SHEETS = ['homework', 'attendance', 'contact', 'leave', 'more', 'notifications', 'ask', 'timetable', 'profile'] as const;
export type SheetName = (typeof SHEETS)[number];

interface SheetState {
  /** Set when the sheet was opened from a screen, so closing can go back to it. */
  fromScreen?: boolean;
}

/** The open sheet lives in the address (?sheet=…), so the phone's back button closes it. */
export function useSheet() {
  const navigate = useNavigate();
  const { search, pathname, state } = useLocation();
  const asked = new URLSearchParams(search).get('sheet');
  const current = SHEETS.find((s) => s === asked) ?? null;

  const open = useCallback((name: SheetName) => {
    const params = new URLSearchParams(search);
    const replace = params.has('sheet');
    params.set('sheet', name);
    navigate({ pathname, search: params.toString() }, { replace, state: replace ? state : { fromScreen: true } });
  }, [navigate, pathname, search, state]);

  const close = useCallback(() => {
    if ((state as SheetState | null)?.fromScreen) {
      navigate(-1);
      return;
    }
    const params = new URLSearchParams(search);
    params.delete('sheet');
    navigate({ pathname, search: params.toString() }, { replace: true });
  }, [navigate, pathname, search, state]);

  /** Leave the sheet for a full screen; back then returns to the screen under the sheet. */
  const goTo = useCallback((path: string) => navigate(path, { replace: !!current }), [navigate, current]);

  return { current, open, close, goTo };
}
