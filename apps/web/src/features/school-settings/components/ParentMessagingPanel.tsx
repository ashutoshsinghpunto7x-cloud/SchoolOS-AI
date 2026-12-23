import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Clock, Loader2, MessageSquare } from 'lucide-react';
import { apiClient, extractErrorMessage } from '@/services/api';
import type { ApiResponse, SchoolSettings } from '@schoolos/types';
import { communicationApi } from '@/features/communication/api/communication.api';
import { schoolSettingsKeys, useSchoolSettings } from '../hooks/useSchoolSettings';

/** The server's communicationSettings block (not yet in the shared SchoolSettings type). */
interface CommunicationSettings {
  whatsappEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  pushEnabled: boolean;
  attendanceAutoNotify: boolean;
  feeReminderAutoNotify: boolean;
  feeReminderDayOfMonth?: number;
  workingHoursStart: string;
  workingHoursEnd: string;
  dailyLimit: number;
  retryCount: number;
  feeReceiptWhatsappTemplate: string;
}

const DEFAULTS: CommunicationSettings = {
  whatsappEnabled: true, emailEnabled: false, smsEnabled: false, pushEnabled: false,
  attendanceAutoNotify: false, feeReminderAutoNotify: false, feeReminderDayOfMonth: 5,
  workingHoursStart: '08:00', workingHoursEnd: '20:00', dailyLimit: 1000, retryCount: 2,
  feeReceiptWhatsappTemplate: 'fee_payment_receipt',
};

const inputCls = 'h-9 px-2.5 rounded-xl border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#1B2A4E]/20 focus:border-[#1B2A4E]';

function Toggle({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${on ? 'bg-emerald-500' : 'bg-gray-200'}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : 'translate-x-0'}`} />
    </button>
  );
}

/**
 * Automatic parent WhatsApp messages: absent alerts when attendance is saved,
 * the monthly fee reminder, the hours they may go out, and which WhatsApp
 * templates Meta has approved (an unapproved one goes as plain text, which
 * only reaches parents who messaged the school in the last 24 hours).
 */
export function ParentMessagingPanel() {
  const qc = useQueryClient();
  const { data: settings, isLoading } = useSchoolSettings();
  const [form, setForm] = useState<CommunicationSettings>(DEFAULTS);

  useEffect(() => {
    const cs = (settings as (SchoolSettings & { communicationSettings?: Partial<CommunicationSettings> }) | undefined)?.communicationSettings;
    if (cs) setForm({ ...DEFAULTS, ...cs });
  }, [settings]);

  const templates = useQuery({
    queryKey: ['communications', 'broadcast-topics'],
    queryFn: communicationApi.getBroadcastTopics,
    staleTime: 5 * 60_000,
  });

  const save = useMutation({
    mutationFn: async (payload: CommunicationSettings) => {
      try {
        const res = await apiClient.patch<ApiResponse<SchoolSettings>>('/school-settings/communication-settings', payload);
        return res.data.data!;
      } catch (err) {
        throw new Error(extractErrorMessage(err));
      }
    },
    onSuccess: (data) => qc.setQueryData(schoolSettingsKeys.all, data),
  });

  const set = <K extends keyof CommunicationSettings>(k: K, v: CommunicationSettings[K]) => setForm((f) => ({ ...f, [k]: v }));
  const list = templates.data?.templates ?? [];

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 mt-5">
      <div className="flex items-center gap-2 mb-1">
        <MessageSquare className="w-4 h-4 text-gray-400" />
        <h2 className="text-sm font-bold text-gray-900">Automatic Parent WhatsApp</h2>
      </div>
      <p className="text-xs text-gray-400 mb-4">
        Messages that go out on their own, using the school's WhatsApp templates.
      </p>

      {isLoading ? (
        <div className="h-24 bg-gray-50 rounded-xl animate-pulse" />
      ) : (
        <form
          onSubmit={(e) => { e.preventDefault(); save.mutate(form); }}
          className="space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="block text-sm font-semibold text-gray-800">Absent alerts when attendance is saved</span>
              <span className="block text-xs text-gray-500">Each absent child's parent gets one alert, as soon as the teacher saves. Off: the teacher presses "Send" instead.</span>
            </div>
            <Toggle on={form.attendanceAutoNotify} onClick={() => set('attendanceAutoNotify', !form.attendanceAutoNotify)} />
          </div>

          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="block text-sm font-semibold text-gray-800">Monthly fee reminder</span>
              <span className="block text-xs text-gray-500">At 10:30 AM on the chosen day, every parent with unpaid fees due gets their child's amount and due date.</span>
              {form.feeReminderAutoNotify && (
                <label className="mt-2 inline-flex items-center gap-2 text-xs text-gray-600">
                  Day of month
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={form.feeReminderDayOfMonth ?? 5}
                    onChange={(e) => set('feeReminderDayOfMonth', Math.min(28, Math.max(1, Number(e.target.value) || 1)))}
                    className={`${inputCls} w-20`}
                  />
                </label>
              )}
            </div>
            <Toggle on={form.feeReminderAutoNotify} onClick={() => set('feeReminderAutoNotify', !form.feeReminderAutoNotify)} />
          </div>

          <div className="flex items-center gap-2 flex-wrap text-xs text-gray-600">
            <Clock className="w-3.5 h-3.5 text-gray-400" />
            Messages go out between
            <input type="time" value={form.workingHoursStart} onChange={(e) => set('workingHoursStart', e.target.value)} className={inputCls} />
            and
            <input type="time" value={form.workingHoursEnd} onChange={(e) => set('workingHoursEnd', e.target.value)} className={inputCls} />
            · at most
            <input type="number" min={1} value={form.dailyLimit} onChange={(e) => set('dailyLimit', Math.max(1, Number(e.target.value) || 1))} className={`${inputCls} w-24`} />
            a day
          </div>

          {save.error && (
            <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {save.error.message}
            </div>
          )}
          {save.isSuccess && !save.error && (
            <div className="flex items-center gap-2 text-sm text-emerald-700 bg-emerald-50 rounded-xl px-3 py-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> Saved.
            </div>
          )}

          <button
            type="submit"
            disabled={save.isPending}
            className="h-10 px-4 bg-[#1B2A4E] hover:bg-[#2C4177] disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center gap-2"
          >
            {save.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Save
          </button>
        </form>
      )}

      {list.length > 0 && (
        <div className="mt-5 border-t border-gray-100 pt-4">
          <h3 className="text-xs font-bold text-gray-700 mb-2">WhatsApp templates</h3>
          <div className="divide-y divide-gray-50">
            {list.map((t) => (
              <div key={t.name} className="py-1.5 flex items-center justify-between gap-3 text-xs">
                <span className="text-gray-800">{t.label} <span className="text-gray-400">· {t.name}</span></span>
                <span className={`shrink-0 px-2 py-0.5 rounded-full font-semibold ${t.approved ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
                  {t.approved ? 'Approved' : 'Not approved: plain text'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
