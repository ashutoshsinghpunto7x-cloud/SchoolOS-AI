import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Coins, Loader2, MessageSquare, PhoneCall, Radio, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { communicationApi } from '../api/communication.api';
import { OneClickParentBroadcastCard } from '../components/OneClickParentBroadcastCard';
import { ProactiveAgentInsightsCard } from '../components/ProactiveAgentInsightsCard';
import { VoiceCallReportCard } from '../components/VoiceCallReportCard';

/**
 * Dedicated WhatsApp & AI Calling Agent Hub (/communication/agent-hub).
 * Accessible only to Principal, Admin, and Receptionist (guardrailed by route + API).
 */
export const WhatsAppCallingDashboardPage = () => {
  const navigate = useNavigate();

  const credits = useQuery({
    queryKey: ['communications', 'credits'],
    queryFn: communicationApi.getCredits,
    refetchInterval: 60_000,
  });

  const jobs = useQuery({
    queryKey: ['communications', 'broadcast-jobs'],
    queryFn: communicationApi.getBroadcastJobs,
    refetchInterval: 20_000,
  });

  const el = credits.data?.elevenLabs;
  const pctLeft =
    el?.characterLimit && el.characterLimit > 0 && typeof el.remainingCharacters === 'number'
      ? Math.round((el.remainingCharacters / el.characterLimit) * 100)
      : null;

  return (
    <div className="flex-1 w-full bg-[#FBF8F3] font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]">
      <div className="w-full max-w-[1100px] mx-auto px-4 pt-5 pb-24 md:py-8 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="w-9 h-9 rounded-full bg-white border border-[#E8E2D6] flex items-center justify-center text-[#1B2A4E] hover:bg-[#EFEAE0] cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-xl md:text-2xl font-bold text-[#1B2A4E]">WhatsApp &amp; Calling Agent Hub</h1>
              <p className="text-xs md:text-sm text-[#55607A]">
                Voice agent credit limits, AI proactive parent reminders &amp; 1-click broadcasts.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/communication')}
            className="h-8 px-3 rounded-full bg-white border border-[#E8E2D6] hover:bg-[#EFEAE0] text-[#1B2A4E] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[#254A9A]" /> Student List
          </button>
        </div>

        {/* Credit Limit & Broadcasts Dispatched */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-[18px] border border-[#E8E2D6] p-5 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#55607A]">Calling Agent Credits Left</span>
              <Coins className="w-4 h-4 text-[#D97706]" />
            </div>
            {credits.isLoading ? (
              <div className="h-8 flex items-center"><Loader2 className="w-4 h-4 animate-spin text-[#254A9A]" /></div>
            ) : el?.remainingCharacters !== undefined ? (
              <>
                <div className="text-2xl font-bold text-[#1B2A4E]">
                  {el.remainingCharacters.toLocaleString('en-IN')}{' '}
                  <span className="text-xs font-normal text-[#55607A]">chars</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#EEF1F8] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${pctLeft !== null && pctLeft < 15 ? 'bg-red-500' : 'bg-emerald-500'}`}
                    style={{ width: `${Math.max(4, pctLeft ?? 0)}%` }}
                  />
                </div>
                <p className="text-[11px] text-[#55607A]">
                  ~{el.estimatedMinutesLeft ?? 0} voice mins left · Tier: <strong className="capitalize">{el.tier}</strong>
                </p>
              </>
            ) : (
              <p className="text-xs text-[#55607A]">
                {el?.configured ? 'Connected (usage metrics unavailable)' : 'Add ELEVENLABS_API_KEY in server .env to track credits.'}
              </p>
            )}
          </div>

          <div className="bg-white rounded-[18px] border border-[#E8E2D6] p-5 shadow-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#55607A]">Broadcasts Dispatched</span>
              <Radio className="w-4 h-4 text-[#254A9A]" />
            </div>
            <div className="flex items-baseline gap-4 pt-1">
              <div>
                <div className="text-2xl font-bold text-emerald-700">{credits.data?.usage.whatsappBroadcasts ?? 0}</div>
                <div className="text-[11px] text-[#55607A] flex items-center gap-1"><MessageSquare className="w-3 h-3" /> WhatsApp</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-[#1B2A4E]">{credits.data?.usage.voiceBroadcasts ?? 0}</div>
                <div className="text-[11px] text-[#55607A] flex items-center gap-1"><PhoneCall className="w-3 h-3" /> Voice Calls</div>
              </div>
            </div>
          </div>
        </div>

        {/* Proactive AI Suggestions (Unpaid Fees, Absentee Calls) */}
        <ProactiveAgentInsightsCard showHubLink={false} />

        {/* 1-Click Broadcast Console */}
        <OneClickParentBroadcastCard />

        {/* Who was called and whether they picked up */}
        <VoiceCallReportCard />

        {/* Recent Broadcast Jobs */}
        <div className="bg-white rounded-[18px] border border-[#E8E2D6] p-5 shadow-xs space-y-3">
          <h3 className="text-[15px] font-bold text-[#1B2A4E]">Recent WhatsApp &amp; Voice Call Jobs</h3>
          {jobs.isLoading ? (
            <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-[#254A9A]" /></div>
          ) : (jobs.data?.jobs ?? []).length === 0 ? (
            <p className="text-xs text-[#55607A] py-4">No WhatsApp or Voice Call broadcasts dispatched yet.</p>
          ) : (
            <div className="divide-y divide-[#E8E2D6]/60">
              {(jobs.data?.jobs ?? []).map((j) => {
                const count = typeof j.payload?.totalRecipients === 'number' ? j.payload.totalRecipients : 0;
                return (
                  <div key={j._id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <span className="font-bold text-[#1B2A4E]">
                        {j.type === 'WHATSAPP' ? 'WhatsApp Broadcast' : 'Voice Call Broadcast'}
                      </span>
                      <span className="text-[#55607A] ml-2">
                        · {count} parents via {j.provider}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-[#EEF1F8] text-[#254A9A] font-semibold text-[11px]">
                        {j.status}
                      </span>
                      <span className="text-[#7B859D]">{new Date(j.createdAt).toLocaleString()}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
