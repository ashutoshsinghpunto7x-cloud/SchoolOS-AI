import { useState } from 'react';
import { Check, Copy, Download, RefreshCw, Volume2 } from 'lucide-react';
import { principalAssistantApi } from '../api/principal-assistant.api';
import { ReplyRenderer } from './reply/ReplyRenderer';
import type { AssistantMessage } from '../hooks/usePrincipalAssistant';
import { ActionPreviewCard } from './ActionPreviewCard';
import { ActionResultCard } from './ActionResultCard';
import { ReportCardMessage } from './ReportCardMessage';
import { SubstitutionPlan } from '@/features/timetable/components/SubstitutionPlan';
import { PlanReplyCard } from '@/features/academic-plan/assistant/PlanReplyCard';
import type { PlanAssistantControls, PlanReply } from '@/features/academic-plan/assistant/usePlanAssistant';

interface ChatMessageProps {
  message: AssistantMessage;
  onEditField?: (messageId: string, key: string, value: unknown) => void;
  onApprove?: (messageId: string) => void;
  onCancel?: (messageId: string) => void;
  onQuickReply?: (text: string) => void;
  planControls?: PlanAssistantControls;
  onPlanReply?: (reply: PlanReply) => void;
  /** The user's question this answer responds to — only used to choose the answer layout. */
  query?: string;
  /** Set on the newest answer only. */
  onRegenerate?: (messageId: string) => void;
  onSpeak?: (text: string) => void;
}

const NL = '\n';

const formatTime = (ts?: number) =>
  ts ? new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

const actionBtn =
  'inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-medium text-[#6B7280] hover:text-[#1B2A4E] hover:bg-[#F1ECE1] transition-colors cursor-pointer disabled:opacity-50';

export const ChatMessage = ({
  message, onEditField, onApprove, onCancel, onQuickReply, planControls, onPlanReply, query, onRegenerate, onSpeak,
}: ChatMessageProps) => {
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | null>(null);
  const [copied, setCopied] = useState(false);

  if (message.type === 'plan') {
    // Only the floating assistant is open on planner screens, and it passes the controls.
    if (!planControls) return null;
    return (
      <PlanReplyCard
        reply={message.reply}
        controls={planControls}
        onFollowUp={(reply) => onPlanReply?.(reply)}
        onOption={(text) => onQuickReply?.(text)}
      />
    );
  }

  if (message.type === 'action_preview') {
    return (
      <div className="flex justify-start">
        <ActionPreviewCard
          message={message}
          onEditField={onEditField ?? (() => {})}
          onApprove={onApprove ?? (() => {})}
          onCancel={onCancel ?? (() => {})}
        />
      </div>
    );
  }

  if (message.type === 'action_result') {
    return (
      <div className="flex justify-start">
        <ActionResultCard message={message} />
      </div>
    );
  }

  if (message.type === 'substitution_plan') {
    return (
      <div className="flex flex-col gap-1.5 items-stretch">
        <div className="self-start max-w-[85%] rounded-[16px] rounded-bl-[4px] px-3.5 py-2 text-[13px] leading-relaxed bg-white text-[#1B2A4E] border border-[#E8E2D6]">
          {message.content}
        </div>
        <SubstitutionPlan date={message.date} hideWhenEmpty />
      </div>
    );
  }

  const isUser = message.role === 'user';
  const quickReplies = !isUser ? message.quickReplies : undefined;
  const time = formatTime(message.ts);
  const exportable = !isUser && message.content.split(NL).filter((l) => l.trim()).length >= 4;

  if (isUser) {
    return (
      <div className="flex flex-col items-end gap-0.5 animate-fade-up">
        <div className="max-w-[85%] rounded-[18px] rounded-br-[5px] px-3.5 py-2 text-[13px] leading-relaxed whitespace-pre-line bg-[#1B2A4E] text-white shadow-sm">
          {message.content}
        </div>
        {time && <span className="text-[10px] text-[#9AA3B5] pr-1">{time}</span>}
      </div>
    );
  }

  return (
    <div data-message={message.id} className="flex flex-col items-start gap-1.5 animate-fade-up">
      <div className="w-full max-w-full rounded-[18px] rounded-bl-[5px] px-3.5 py-2.5 text-[13px] leading-relaxed bg-white text-[#1B2A4E] border border-[#E8E2D6] shadow-[0_1px_3px_rgba(27,42,78,0.06)]">
        <ReplyRenderer text={message.content} query={query} />
      </div>
      {message.reportCard && <ReportCardMessage view={message.reportCard} lang={message.lang ?? 'en'} />}
      <div className="flex flex-wrap items-center gap-0.5 pl-1">
        <button
          type="button"
          className={actionBtn}
          aria-label="Copy response"
          onClick={async () => {
            if (await copyText(message.content)) {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            }
          }}
        >
          {copied ? <Check className="w-3 h-3 text-[#1E8E5A]" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
        {onSpeak && (
          <button type="button" className={actionBtn} aria-label="Read response aloud" onClick={() => onSpeak(message.content)}>
            <Volume2 className="w-3 h-3" />
            Listen
          </button>
        )}
        {onRegenerate && (
          <button type="button" className={actionBtn} aria-label="Regenerate response" onClick={() => onRegenerate(message.id)}>
            <RefreshCw className="w-3 h-3" />
            Retry
          </button>
        )}
        {exportable &&
          (['pdf', 'xlsx'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              disabled={exporting !== null}
              className={actionBtn}
              onClick={async () => {
                setExporting(fmt);
                try {
                  const title = message.content.split(NL)[0].replace(/[:.\s]+$/, '').slice(0, 80) || 'Assistant answer';
                  await principalAssistantApi.exportAnswer(title, message.content, fmt);
                } catch {
                  /* a failed download leaves the answer on screen; nothing else to undo */
                } finally {
                  setExporting(null);
                }
              }}
            >
              <Download className="w-3 h-3" />
              {exporting === fmt ? '…' : fmt === 'pdf' ? 'PDF' : 'Excel'}
            </button>
          ))}
        {time && <span className="ml-1 text-[10px] text-[#9AA3B5]">{time}</span>}
      </div>
      {quickReplies && quickReplies.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {quickReplies.map((reply) => (
            <button
              key={reply}
              type="button"
              onClick={() => onQuickReply?.(reply)}
              className="px-3 py-1 rounded-full text-[12px] font-medium bg-white border border-[#E8E2D6] text-[#1B2A4E] hover:bg-[#F5F1E8] transition-colors cursor-pointer"
            >
              {reply}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
