import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowUp, ArrowUpRight, X } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { SiriMiniOrb } from './CompanionBuddy';
import {
  companionConfigFor,
  findCompanionRoute,
  type CompanionConfig,
} from './companionConfigs';
import { TeacherAssistantWidget } from './TeacherAssistantWidget';
import { AccountantAssistantWidget } from './AccountantAssistantWidget';
import { useStaffChat } from './useStaffAssistant';
import { StaffChatLog } from './StaffAnswerView';
import { useMobileFloatingPanelStyle } from '@/hooks/useMobileViewport';

function QuickGuideAssistant({ config }: { config: CompanionConfig }) {
  const [open, setOpen] = useState(false);
  const mobileStyle = useMobileFloatingPanelStyle(open, 520);
  const [query, setQuery] = useState('');
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const { turns, send, clear, busy } = useStaffChat();
  const chatting = turns.length > 0 || busy;

  const currentRoute = useMemo(() => findCompanionRoute(config, pathname), [config, pathname]);

  const filteredRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const seen = new Set<string>();
    return config.routes.filter((r) => {
      if (seen.has(r.path)) return false;
      seen.add(r.path);
      if (!q) return true;
      return (
        r.label.toLowerCase().includes(q) ||
        (r.hint && r.hint.toLowerCase().includes(q))
      );
    });
  }, [config.routes, query]);

  useEffect(() => {
    const onToggle = () => setOpen((v) => !v);
    window.addEventListener('schoolos:toggle-assistant', onToggle);
    return () => window.removeEventListener('schoolos:toggle-assistant', onToggle);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || target.closest('[data-siri-orb="true"]')) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) bodyRef.current?.scrollTo({ top: chatting ? bodyRef.current.scrollHeight : 0 });
  }, [open, turns, busy, chatting]);

  /** A page's own name opens it; anything else is a question. */
  const submit = (text: string) => {
    const q = text.trim();
    if (!q || busy) return;
    const page = config.routes.find((r) => r.label.toLowerCase() === q.toLowerCase());
    if (page) { go(page.path); return; }
    setQuery('');
    void send(q);
  };

  const go = (path: string) => {
    setOpen(false);
    setQuery('');
    navigate(path);
  };

  return (
    <>
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-labelledby={titleId}
          style={mobileStyle}
          className="fixed top-[58px] md:top-[82px] right-3 sm:right-6 z-50 w-[336px] max-w-[calc(100vw-24px)] h-[min(72dvh,520px)] sm:h-[520px] max-h-[calc(100dvh-100px)] rounded-[22px] border border-[#E8E2D6] bg-white shadow-[0_14px_42px_rgba(27,42,78,0.18)] flex flex-col font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]"
        >
          <div className="flex-1 min-h-0 bg-white rounded-[20px] flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-white border-b border-[#EFEAE0] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <SiriMiniOrb />
              <h2 id={titleId} className="text-[14px] font-semibold text-[#1B2A4E] tracking-tight m-0">
                Assistant
              </h2>
            </div>
            {chatting && (
              <button
                type="button"
                onClick={clear}
                className="ml-auto mr-1 h-7 px-2.5 rounded-full text-[12px] font-medium text-[#55607A] hover:text-[#1B2A4E] hover:bg-[#F5F1E8] cursor-pointer"
              >
                New chat
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="h-7 w-7 rounded-full text-[#55607A] hover:text-[#1B2A4E] hover:bg-[#F5F1E8] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div ref={bodyRef} className="p-3.5 flex-1 overflow-y-auto space-y-3 min-h-0 bg-[#FBF8F3]/60">
            {chatting && <StaffChatLog turns={turns} busy={busy} onOpen={go} onPick={submit} />}

            {!chatting && currentRoute && (
              <div className="rounded-2xl bg-white border border-[#E8E2D6] px-3.5 py-2.5">
                <p className="m-0 text-[11px] font-semibold uppercase tracking-wider text-[#7B859D]">
                  Current Page
                </p>
                <p className="m-0 mt-0.5 text-[13.5px] font-semibold text-[#1B2A4E]">
                  {currentRoute.label}
                </p>
                {currentRoute.hint && (
                  <p className="m-0 mt-0.5 text-[12.5px] leading-relaxed text-[#55607A]">
                    {currentRoute.hint}
                  </p>
                )}
              </div>
            )}

            {(!chatting || (query.trim() && filteredRoutes.length > 0)) && (
            <div className="space-y-1.5">
              <p className="m-0 px-1 text-[11px] font-semibold uppercase tracking-wider text-[#7B859D]">
                {query.trim() ? 'Pages' : 'Quick Jump'}
              </p>
              <div className="space-y-1">
                {filteredRoutes.slice(0, 8).map((r) => (
                  <button
                    key={r.path}
                    type="button"
                    onClick={() => go(r.path)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-[#E8E2D6] hover:bg-[#F5F1E8] text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="m-0 text-[13px] font-medium text-[#1B2A4E] truncate">{r.label}</p>
                      {r.hint && (
                        <p className="m-0 text-[11.5px] text-[#55607A] truncate">{r.hint}</p>
                      )}
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-[#7B859D]" />
                  </button>
                ))}
                {filteredRoutes.length === 0 && (
                  <p className="m-0 px-2 py-4 text-center text-[12.5px] text-[#7B859D]">
                    Press Enter to ask the assistant.
                  </p>
                )}
              </div>
            </div>
            )}
          </div>

          <form
            onSubmit={(e) => { e.preventDefault(); submit(query); }}
            className="p-2.5 bg-white border-t border-[#EFEAE0] shrink-0"
          >
            <div className="flex items-center gap-2 bg-[#FBF8F3] border border-[#E8E2D6] focus-within:border-[#1B2A4E]/40 focus-within:bg-white rounded-full pl-3.5 pr-1.5 py-1.5 transition-colors">
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask a question or find a page…"
                aria-label="Ask a question or find a page"
                className="flex-1 min-w-0 bg-transparent text-[13px] text-[#1B2A4E] placeholder:text-[#8A93A8] outline-none"
              />
              <button
                type="submit"
                disabled={!query.trim() || busy}
                aria-label="Ask"
                className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors bg-[#1B2A4E] hover:bg-[#15223E] text-white cursor-pointer disabled:bg-[#E5E7EB] disabled:text-[#9CA3AF] disabled:cursor-default"
              >
                <ArrowUp className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>
          </form>
          </div>
        </div>
      )}
    </>
  );
}

// Companion orb + minimalist assistant for every dashboard except the principal's
// (mounted by PrincipalAssistantWidget in AppLayout).
export const RoleCompanion = () => {
  const { user } = useAuth();
  const role = user?.role;
  const config = companionConfigFor(role);
  if (!config || role === 'principal' || role === 'incharge' || role === 'admin') return null;

  if (role === 'teacher') return <TeacherAssistantWidget />;
  if (role === 'accountant') return <AccountantAssistantWidget />;
  return <QuickGuideAssistant config={config} />;
};
