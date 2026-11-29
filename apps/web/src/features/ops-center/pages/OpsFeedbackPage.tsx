import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Mic } from 'lucide-react';
import { opsFeedbackApi, type FeedbackCategory, type FeedbackStatus, type OpsFeedback } from '../api/feedbackApi';

const STATUS_LABEL: Record<FeedbackStatus, string> = { new: 'New', in_progress: 'In progress', resolved: 'Resolved' };
const STATUS_STYLE: Record<FeedbackStatus, string> = {
  new: 'bg-[#3B82F6]/15 text-[#60A5FA]',
  in_progress: 'bg-[#F59E0B]/15 text-[#FBBF24]',
  resolved: 'bg-[#10B981]/15 text-[#34D399]',
};
const CATEGORY_LABEL: Record<FeedbackCategory, string> = { issue: 'Problem', suggestion: 'Suggestion', other: 'Other' };

function FeedbackCard({ item }: { item: OpsFeedback }) {
  const qc = useQueryClient();
  const [note, setNote] = useState(item.opsNote ?? '');
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const reply = useMutation({
    mutationFn: () => opsFeedbackApi.reply(item._id, { reply: replyText.trim(), markResolved: true }),
    onSuccess: () => {
      setReplyText('');
      setReplying(false);
      qc.invalidateQueries({ queryKey: ['ops', 'feedback'] });
    },
  });
  const update = useMutation({
    mutationFn: (input: { status?: FeedbackStatus; opsNote?: string }) => opsFeedbackApi.update(item._id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ops', 'feedback'] }),
  });

  return (
    <div className="rounded-2xl border border-[#232D38] bg-[#121922] p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`rounded-full px-2 py-0.5 font-medium ${STATUS_STYLE[item.status]}`}>{STATUS_LABEL[item.status]}</span>
        <span className="rounded-full border border-[#232D38] px-2 py-0.5 text-[#98A2B3]">{CATEGORY_LABEL[item.category]}</span>
        {item.viaVoice && <Mic className="h-3.5 w-3.5 text-[#98A2B3]" aria-label="Sent by voice" />}
        <span className="ml-auto text-[#64748B]">{new Date(item.createdAt).toLocaleString()}</span>
      </div>
      <p className="mt-3 whitespace-pre-wrap text-sm text-[#F4F6F8]">{item.message}</p>
      <p className="mt-2 text-xs text-[#98A2B3]">
        {item.userName} · {item.role} · {item.schoolName || item.schoolId}
        {item.page ? ` · ${item.page}` : ''}
      </p>
      {item.reply && (
        <div className="mt-3 rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 p-3 text-sm text-[#F4F6F8]">
          <p className="text-xs text-[#34D399]">
            Replied by {item.repliedBy}{item.repliedAt ? ` · ${new Date(item.repliedAt).toLocaleString()}` : ''}
          </p>
          <p className="mt-1 whitespace-pre-wrap">{item.reply}</p>
        </div>
      )}
      {replying ? (
        <div className="mt-3 space-y-2">
          <textarea
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            rows={3}
            placeholder="Reply to the user — they get it as a notification"
            className="w-full rounded-lg border border-[#232D38] bg-[#0F141B] p-3 text-sm text-[#F4F6F8] outline-none focus:border-[#3B82F6]"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={replyText.trim().length < 2 || reply.isPending}
              onClick={() => reply.mutate()}
              className="rounded-lg bg-[#3B82F6] px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {reply.isPending ? 'Sending…' : 'Send reply & mark resolved'}
            </button>
            <button type="button" onClick={() => setReplying(false)} className="rounded-lg px-3 py-1.5 text-sm text-[#98A2B3]">Cancel</button>
          </div>
          {reply.isError && <p className="text-xs text-[#EF4444]">Could not send the reply.</p>}
        </div>
      ) : (
        <button type="button" onClick={() => setReplying(true)} className="mt-3 text-sm font-medium text-[#60A5FA] hover:underline">
          {item.reply ? 'Send another reply' : 'Reply to user'}
        </button>
      )}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note !== (item.opsNote ?? '') && update.mutate({ opsNote: note })}
          placeholder="Internal note…"
          className="flex-1 rounded-lg border border-[#232D38] bg-[#0F141B] px-3 py-1.5 text-sm text-[#F4F6F8] outline-none focus:border-[#3B82F6]"
        />
        <select
          value={item.status}
          onChange={(e) => update.mutate({ status: e.target.value as FeedbackStatus })}
          className="rounded-lg border border-[#232D38] bg-[#0F141B] px-3 py-1.5 text-sm text-[#F4F6F8]"
        >
          {(Object.keys(STATUS_LABEL) as FeedbackStatus[]).map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function OpsFeedbackPage() {
  const [status, setStatus] = useState<FeedbackStatus | ''>('');
  const [category, setCategory] = useState<FeedbackCategory | ''>('');
  const { data, isLoading, isError } = useQuery({
    queryKey: ['ops', 'feedback', status, category],
    queryFn: () => opsFeedbackApi.list({ status: status || undefined, category: category || undefined }),
    refetchInterval: 60_000,
  });

  const selectCls = 'rounded-lg border border-[#232D38] bg-[#121922] px-3 py-1.5 text-sm text-[#F4F6F8]';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#F4F6F8]">Feedback</h1>
        <p className="mt-1 text-sm text-[#98A2B3]">
          Problems and suggestions sent by teachers, principals, parents and staff from inside the app.
          {data ? ` ${data.newCount} new.` : ''}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <select value={status} onChange={(e) => setStatus(e.target.value as FeedbackStatus | '')} className={selectCls}>
          <option value="">All statuses</option>
          {(Object.keys(STATUS_LABEL) as FeedbackStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value as FeedbackCategory | '')} className={selectCls}>
          <option value="">All types</option>
          {(Object.keys(CATEGORY_LABEL) as FeedbackCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
        </select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-[#3B82F6]" /></div>
      ) : isError || !data ? (
        <div className="text-sm text-[#EF4444]">Failed to load feedback.</div>
      ) : data.data.length === 0 ? (
        <div className="rounded-2xl border border-[#232D38] bg-[#121922] p-8 text-center text-sm text-[#98A2B3]">No feedback yet.</div>
      ) : (
        <div className="space-y-3">{data.data.map((f) => <FeedbackCard key={f._id} item={f} />)}</div>
      )}
    </div>
  );
}

export default OpsFeedbackPage;
