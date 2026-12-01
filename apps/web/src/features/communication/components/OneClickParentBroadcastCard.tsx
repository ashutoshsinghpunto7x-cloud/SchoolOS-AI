import { useState } from 'react';
import { Loader2, MessageSquare, PhoneCall, Send } from 'lucide-react';
import { toast } from 'sonner';
import { useBulkCall, useBulkWhatsApp } from '../hooks/useCommunication';

const DEFAULT_VOICE_URL = 'https://schoolos-voices.vercel.app/ward-is-absent.mp3';

const AUDIENCE_OPTIONS = [
  { id: 'all_parents' as const, label: 'All Parents', short: 'All Parents' },
  { id: 'absent_today' as const, label: 'Absent Today', short: 'Absent Today' },
  { id: 'class_parents' as const, label: 'Specific Class', short: 'Class' },
];

/** Simple receptionist-friendly WhatsApp & Voice Call card for parents. */
export function OneClickParentBroadcastCard() {
  const [audience, setAudience] = useState<'all_parents' | 'class_parents' | 'absent_today'>('absent_today');
  const [className, setClassName] = useState('');
  const [section, setSection] = useState('');
  const [message, setMessage] = useState(
    'Dear Parent, your ward is marked absent today. Kindly inform the school office if this is an unplanned absence.',
  );
  const bulkWhatsApp = useBulkWhatsApp();
  const bulkCall = useBulkCall();

  const audienceLabel =
    audience === 'class_parents'
      ? className.trim()
        ? `Class ${className.trim()}${section.trim() ? `-${section.trim().toUpperCase()}` : ''}`
        : 'Selected Class'
      : AUDIENCE_OPTIONS.find((o) => o.id === audience)?.short ?? 'Parents';

  const handleOneClickWhatsApp = async () => {
    if (!message.trim()) {
      toast.error('Please write a message first', { duration: 2000 });
      return;
    }
    if (audience === 'class_parents' && !className.trim()) {
      toast.error('Please enter a class', { duration: 2000 });
      return;
    }
    try {
      const res = await bulkWhatsApp.mutateAsync({
        audience,
        className: audience === 'class_parents' ? className.trim() : undefined,
        section: audience === 'class_parents' ? section.trim() : undefined,
        message: message.trim(),
      });
      toast.success(`WhatsApp sent to ${res.totalRecipients} parents`, { duration: 2500 });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send WhatsApp message', { duration: 2500 });
    }
  };

  const handleOneClickCall = async () => {
    if (!message.trim()) {
      toast.error('Please write a message first', { duration: 2000 });
      return;
    }
    if (audience === 'class_parents' && !className.trim()) {
      toast.error('Please enter a class', { duration: 2000 });
      return;
    }
    try {
      const res = await bulkCall.mutateAsync({
        audience,
        className: audience === 'class_parents' ? className.trim() : undefined,
        section: audience === 'class_parents' ? section.trim() : undefined,
        script: message.trim(),
        voiceUrl: DEFAULT_VOICE_URL,
      });
      toast.success(`Voice calls started for ${res.totalRecipients} parents`, { duration: 2500 });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not start voice calls', { duration: 2500 });
    }
  };

  return (
    <div className="bg-white rounded-[16px] border border-[#E8E2D6] p-4 shadow-xs space-y-3">
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-lg bg-[#EEF1F8] flex items-center justify-center shrink-0">
          <Send className="w-4 h-4 text-[#254A9A]" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-[#1B2A4E] leading-tight">Message or Call Parents</h3>
          <p className="text-[11px] text-[#55607A]">Pick who to reach, type your note, then send.</p>
        </div>
      </div>

      {/* 1. Who to contact */}
      <div className="space-y-1.5">
        <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#55607A]">1. Send to</span>
        <div className="flex flex-wrap gap-1.5">
          {AUDIENCE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setAudience(opt.id)}
              className={`h-8 px-3 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                audience === opt.id
                  ? 'bg-[#1B2A4E] text-white border-[#1B2A4E]'
                  : 'bg-[#FBF8F3] text-[#55607A] border-[#E8E2D6] hover:bg-[#EFEAE0]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {audience === 'class_parents' && (
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <input
              type="text"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="Class (e.g. 6)"
              className="h-8 px-2.5 rounded-lg border border-[#E8E2D6] text-xs text-[#1B2A4E] bg-[#FBF8F3] focus:outline-none focus:bg-white"
            />
            <input
              type="text"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              placeholder="Section (e.g. A)"
              className="h-8 px-2.5 rounded-lg border border-[#E8E2D6] text-xs text-[#1B2A4E] bg-[#FBF8F3] focus:outline-none focus:bg-white"
            />
          </div>
        )}
      </div>

      {/* 2. Message */}
      <div className="space-y-1">
        <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#55607A]">2. Message</span>
        <textarea
          rows={2}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Write the message for parents…"
          className="w-full rounded-xl border border-[#E8E2D6] px-3 py-2 text-xs sm:text-sm text-[#1B2A4E] bg-[#FBF8F3] focus:outline-none focus:bg-white resize-y"
        />
      </div>

      {/* 3. Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
        <button
          type="button"
          onClick={handleOneClickWhatsApp}
          disabled={bulkWhatsApp.isPending}
          className="h-10 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {bulkWhatsApp.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageSquare className="w-3.5 h-3.5" />}
          Send WhatsApp · {audienceLabel}
        </button>
        <button
          type="button"
          onClick={handleOneClickCall}
          disabled={bulkCall.isPending}
          className="h-10 px-3.5 rounded-xl bg-[#1B2A4E] hover:bg-[#152240] text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {bulkCall.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PhoneCall className="w-3.5 h-3.5" />}
          Voice Call · {audienceLabel}
        </button>
      </div>
    </div>
  );
}
