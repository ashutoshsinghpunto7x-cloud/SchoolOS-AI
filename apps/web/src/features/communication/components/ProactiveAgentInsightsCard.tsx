import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Loader2, MessageSquare, PhoneCall, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { communicationApi } from '../api/communication.api';
import { useBulkCall, useBulkWhatsApp } from '../hooks/useCommunication';

interface Props {
  showHubLink?: boolean;
}

/**
 * Role-guardrailed Proactive AI Insights card:
 * Automatically flags unpaid fees, absent students, due follow-ups, or pending
 * leave approvals based on the signed-in user's role and offers 1-click actions.
 */
export function ProactiveAgentInsightsCard({ showHubLink = true }: Props) {
  const navigate = useNavigate();
  const bulkWhatsApp = useBulkWhatsApp();
  const bulkCall = useBulkCall();

  const { data, isLoading } = useQuery({
    queryKey: ['principal-assistant', 'proactive-insights'],
    queryFn: communicationApi.getProactiveInsights,
    refetchInterval: 60_000,
  });

  const insights = data?.insights ?? [];
  if (isLoading || insights.length === 0) return null;

  const handleAction = async (action: {
    id: string;
    channel?: 'whatsapp' | 'call' | 'navigate';
    path?: string;
  }) => {
    if (action.channel === 'navigate' && action.path) {
      navigate(action.path);
      return;
    }
    if (action.id === 'whatsapp_fee_defaulters') {
      try {
        const res = await bulkWhatsApp.mutateAsync({
          audience: 'all_parents',
          message:
            'Gentle reminder from SchoolOS: Your child’s school fee payment is overdue. Kindly clear the pending dues at your earliest convenience.',
        });
        toast.success(`Fee reminder WhatsApp queued for ${res.totalRecipients} parents`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to send fee reminder');
      }
      return;
    }
    if (action.id === 'call_fee_defaulters') {
      try {
        const res = await bulkCall.mutateAsync({
          audience: 'all_parents',
          script:
            'Gentle reminder: Your child’s school fee payment is due. Kindly clear the pending dues at your earliest convenience.',
        });
        toast.success(`Fee reminder voice calls started for ${res.totalRecipients} parents`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to start fee reminder calls');
      }
      return;
    }
    if (action.id === 'whatsapp_absent_today') {
      try {
        const res = await bulkWhatsApp.mutateAsync({
          audience: 'absent_today',
          message:
            'Dear Parent, your ward is marked absent today. Kindly inform the school office if this is an unplanned absence.',
        });
        toast.success(`Absentee WhatsApp sent to ${res.totalRecipients} parents`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to send absentee WhatsApp');
      }
      return;
    }
    if (action.id === 'call_absent_today') {
      try {
        const res = await bulkCall.mutateAsync({
          audience: 'absent_today',
          script:
            'Dear Parent, your ward is marked absent today. Kindly inform the school office if this is an unplanned absence.',
          voiceUrl: 'https://schoolos-voices.vercel.app/ward-is-absent.mp3',
        });
        toast.success(`Absentee voice calls started for ${res.totalRecipients} parents`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to start absentee calls');
      }
    }
  };

  const busy = bulkWhatsApp.isPending || bulkCall.isPending;

  return (
    <div className="bg-white rounded-[18px] border border-[#E8E2D6] p-5 shadow-xs space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-[15px] font-bold text-[#1B2A4E] leading-tight">AI Agent Proactive Alerts</h3>
            <p className="text-xs text-[#55607A]">Live school records scanned automatically for your role</p>
          </div>
        </div>
        {showHubLink && (
          <button
            type="button"
            onClick={() => navigate('/communication/agent-hub')}
            className="text-xs font-semibold text-[#254A9A] hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
          >
            WhatsApp &amp; Calling Hub <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {insights.map((ins) => (
          <div
            key={ins.id}
            className={`rounded-xl border p-3.5 space-y-2 ${
              ins.severity === 'urgent'
                ? 'border-amber-200 bg-amber-50/50'
                : 'border-[#E8E2D6] bg-[#FBF8F3]'
            }`}
          >
            <div className="flex items-start gap-2">
              <AlertCircle
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  ins.severity === 'urgent' ? 'text-amber-600' : 'text-[#254A9A]'
                }`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#1B2A4E]">{ins.title}</p>
                <p className="text-xs text-[#55607A] mt-0.5">{ins.message}</p>
              </div>
            </div>

            {ins.items && ins.items.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pl-6">
                {ins.items.map((it, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border border-[#E8E2D6] text-[11px] text-[#1B2A4E]"
                  >
                    <span className="font-semibold">{it.label}</span>
                    <span className="text-[#55607A]">· {it.meta}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pl-6 pt-0.5">
              {ins.suggestedActions.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleAction(act)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors ${
                    act.channel === 'whatsapp'
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : act.channel === 'call'
                        ? 'bg-[#1B2A4E] hover:bg-[#152240] text-white'
                        : 'bg-white border border-[#E8E2D6] text-[#1B2A4E] hover:bg-[#EFEAE0]'
                  }`}
                >
                  {busy && act.channel !== 'navigate' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : act.channel === 'whatsapp' ? (
                    <MessageSquare className="w-3.5 h-3.5" />
                  ) : act.channel === 'call' ? (
                    <PhoneCall className="w-3.5 h-3.5" />
                  ) : null}
                  {act.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
