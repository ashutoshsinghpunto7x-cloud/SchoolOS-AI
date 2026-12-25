import { useEffect, useId, useRef, useState } from 'react';
import { Loader2, AlertTriangle, X, Check, Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AssistantMessage } from '../hooks/usePrincipalAssistant';
import type { PreviewField } from '../api/principal-assistant.api';

type ActionPreviewMessage = Extract<AssistantMessage, { type: 'action_preview' }>;

interface ActionPreviewCardProps {
  message: ActionPreviewMessage;
  onEditField: (messageId: string, key: string, value: unknown) => void;
  onApprove: (messageId: string) => void;
  onCancel: (messageId: string) => void;
}

// Generic renderer for every AI action type: the field list and its types
// come entirely from the backend's describePreview() — this component never
// needs action-specific branches as new actions are registered.
const labelOf = (field: PreviewField, value: unknown) => field.options?.find((o) => o.value === value)?.label ?? String(value ?? '');
const shown = (field: PreviewField) => (Array.isArray(field.value) ? field.value : [field.value]).map((v) => labelOf(field, v)).join(', ') || '—';

/** One of a few answers, tapped. Long ones (a leave with its dates) take a line each. */
function ChoiceButtons({ field, onChange, disabled }: { field: PreviewField; onChange: (value: unknown) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={field.label}>
      {field.options?.map((opt) => {
        const active = field.value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => { if (!active) onChange(opt.value); }}
            className={cn(
              'min-h-[36px] px-3 py-1.5 rounded-2xl text-left text-xs font-medium border transition-colors disabled:opacity-50',
              active ? 'bg-[#1B2A4E] border-[#1B2A4E] text-white' : 'bg-white border-[#CFC7B6] text-[#1B2A4E] hover:border-[#1B2A4E]',
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/** Typed text not yet handed over, by field: some phones keep the box focused when a button is tapped, so leaving it is not enough. */
type Unsent = Map<string, () => void>;
interface InputProps { field: PreviewField; onChange: (value: unknown) => void; labelledBy: string; unsent: Unsent }

function FieldInput({ field, onChange, labelledBy, unsent }: InputProps) {
  if (!field.editable) {
    return <div className="text-sm text-gray-700">{shown(field)}</div>;
  }

  if (field.type === 'choice') return <ChoiceButtons field={field} onChange={onChange} />;

  if (field.type === 'multiselect' && field.options) {
    const selected = Array.isArray(field.value) ? (field.value as string[]) : [];
    return (
      <div className="flex flex-wrap gap-1.5">
        {field.options.map((opt) => {
          const active = selected.includes(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() =>
                onChange(active ? selected.filter((v) => v !== opt.value) : [...selected, opt.value])
              }
              className={cn(
                'px-2.5 py-1 rounded-full text-xs font-medium border transition-colors',
                active
                  ? 'bg-[#1B2A4E] border-[#1B2A4E] text-white'
                  : 'bg-white border-[#E8E2D6] text-[#55607A] hover:border-[#1B2A4E]/40'
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    );
  }

  return <DraftInput field={field} onChange={onChange} labelledBy={labelledBy} unsent={unsent} />;
}

// Keeps what the user is typing in local state and only sends it to the server
// on blur / Enter. Committing on every keystroke fired one re-preview per
// character; out-of-order responses then overwrote the box and left stray
// characters (e.g. section "A" became "Aa") in the saved params.
function DraftInput({ field, onChange, labelledBy, unsent }: InputProps) {
  const serverValue = String(field.value ?? '');
  const [draft, setDraft] = useState(serverValue);
  const [lastServer, setLastServer] = useState(serverValue);
  if (serverValue !== lastServer) {
    setLastServer(serverValue);
    setDraft(serverValue);
  }
  const inputType = field.type === 'date' ? 'date' : field.type === 'time' ? 'time' : 'text';
  const commit = () => {
    unsent.delete(field.key);
    if (draft !== serverValue) onChange(draft);
  };
  useEffect(() => {
    if (draft !== serverValue) unsent.set(field.key, () => onChange(draft));
    else unsent.delete(field.key);
  });
  const look = 'w-full text-sm rounded-lg border border-gray-200 px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-violet-200 focus:border-violet-300';
  if (field.type === 'textarea') {
    return <textarea aria-labelledby={labelledBy} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} rows={3} className={`${look} resize-none`} />;
  }
  return (
    <input
      aria-labelledby={labelledBy}
      type={inputType}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
      className={look}
    />
  );
}

export const ActionPreviewCard = ({ message, onEditField, onApprove, onCancel }: ActionPreviewCardProps) => {
  const [editing, setEditing] = useState(false);
  const isExecuting = message.status === 'executing';
  const isChecking = message.status === 'editing';
  const cannotConfirm = isExecuting || isChecking || !!message.unchecked || !!message.preview.blocked;
  const ids = useId();
  const unsent = useRef<Unsent>(new Map()).current;
  /** Hands over anything still only typed. True when there was something. */
  const sendTyped = () => {
    const waiting = [...unsent.values()];
    unsent.clear();
    waiting.forEach((send) => send());
    return waiting.length > 0;
  };

  return (
    <div className="w-full rounded-2xl border border-[#E8E2D6] bg-white overflow-hidden">
      <div className="px-3.5 py-2.5 bg-[#FBF8F3] border-b border-[#EFEAE0] flex items-center justify-between">
        <span className="text-[13px] font-semibold text-[#1B2A4E]">{message.preview.title}</span>
        <button
          type="button"
          onClick={() => { sendTyped(); setEditing((v) => !v); }}
          disabled={isExecuting}
          className="flex items-center gap-1 text-xs font-medium text-[#55607A] hover:text-[#1B2A4E]"
        >
          <Pencil className="w-3 h-3" /> {editing ? 'Done' : 'Edit'}
        </button>
      </div>

      <div className="px-4 py-3 space-y-2.5">
        {message.preview.warnings?.map((w, i) => (
          <div key={i} className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-100 text-xs text-amber-800">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{w}</span>
          </div>
        ))}

        {message.preview.fields.map((field) => (
          <div key={field.key} className="grid grid-cols-3 gap-3 items-start">
            <span id={`${ids}-${field.key}`} className="text-xs font-medium text-gray-500 pt-1.5">{field.label}</span>
            <div className="col-span-2">
              {editing ? (
                <FieldInput field={field} unsent={unsent} labelledBy={`${ids}-${field.key}`} onChange={(value) => onEditField(message.id, field.key, value)} />
              ) : field.type === 'choice' && !field.value ? (
                <ChoiceButtons field={field} disabled={isExecuting || isChecking} onChange={(value) => onEditField(message.id, field.key, value)} />
              ) : (
                <div className="text-sm text-gray-800 whitespace-pre-line break-words">
                  {shown(field)}
                </div>
              )}
            </div>
          </div>
        ))}

        {message.status === 'error' && (
          <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-100 text-xs text-red-600">{message.error}</div>
        )}
      </div>

      <div className="px-3.5 py-2.5 border-t border-[#EFEAE0] flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => onCancel(message.id)}
          disabled={isExecuting}
          className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium text-[#55607A] hover:bg-[#F5F1E8] disabled:opacity-50"
        >
          <X className="w-3.5 h-3.5" /> Cancel
        </button>
        <button
          type="button"
          // Text typed a moment ago is checked and shown first; Confirm then saves exactly what is on the card.
          onClick={() => { if (!sendTyped()) onApprove(message.id); }}
          disabled={cannotConfirm}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-[#1B2A4E] hover:bg-[#15223E] disabled:opacity-60"
        >
          {isExecuting || isChecking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          {isExecuting ? 'Saving…' : isChecking ? 'Checking…' : 'Confirm'}
        </button>
      </div>
    </div>
  );
};
