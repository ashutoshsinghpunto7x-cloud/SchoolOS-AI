import { useState } from 'react';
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
function FieldInput({ field, onChange }: { field: PreviewField; onChange: (value: unknown) => void }) {
  if (!field.editable) {
    return <div className="text-sm text-gray-700">{String(field.value)}</div>;
  }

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

  if (field.type === 'textarea') {
    return (
      <textarea
        value={String(field.value ?? '')}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        className="w-full text-sm rounded-lg border border-gray-200 px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-violet-200 focus:border-violet-300 resize-none"
      />
    );
  }

  return <DraftInput field={field} onChange={onChange} />;
}

// Keeps what the user is typing in local state and only sends it to the server
// on blur / Enter. Committing on every keystroke fired one re-preview per
// character; out-of-order responses then overwrote the box and left stray
// characters (e.g. section "A" became "Aa") in the saved params.
function DraftInput({ field, onChange }: { field: PreviewField; onChange: (value: unknown) => void }) {
  const serverValue = String(field.value ?? '');
  const [draft, setDraft] = useState(serverValue);
  const [lastServer, setLastServer] = useState(serverValue);
  if (serverValue !== lastServer) {
    setLastServer(serverValue);
    setDraft(serverValue);
  }
  const inputType = field.type === 'date' ? 'date' : field.type === 'time' ? 'time' : 'text';
  const commit = () => { if (draft !== serverValue) onChange(draft); };
  return (
    <input
      type={inputType}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
      className="w-full text-sm rounded-lg border border-gray-200 px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-violet-200 focus:border-violet-300"
    />
  );
}

export const ActionPreviewCard = ({ message, onEditField, onApprove, onCancel }: ActionPreviewCardProps) => {
  const [editing, setEditing] = useState(false);
  const isExecuting = message.status === 'executing';

  return (
    <div className="w-full rounded-2xl border border-[#E8E2D6] bg-white overflow-hidden">
      <div className="px-3.5 py-2.5 bg-[#FBF8F3] border-b border-[#EFEAE0] flex items-center justify-between">
        <span className="text-[13px] font-semibold text-[#1B2A4E]">{message.preview.title}</span>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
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
            <span className="text-xs font-medium text-gray-500 pt-1.5">{field.label}</span>
            <div className="col-span-2">
              {editing ? (
                <FieldInput field={field} onChange={(value) => onEditField(message.id, field.key, value)} />
              ) : (
                <div className="text-sm text-gray-800">
                  {Array.isArray(field.value) ? field.value.join(', ') : String(field.value ?? '—')}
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
          onClick={() => onApprove(message.id)}
          disabled={isExecuting}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-white bg-[#1B2A4E] hover:bg-[#15223E] disabled:opacity-60"
        >
          {isExecuting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          {isExecuting ? 'Saving…' : 'Confirm'}
        </button>
      </div>
    </div>
  );
};
