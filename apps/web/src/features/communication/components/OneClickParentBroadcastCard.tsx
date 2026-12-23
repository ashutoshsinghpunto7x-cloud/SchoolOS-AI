import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Coins, Loader2, MessageSquare, PhoneCall, Search, Send } from 'lucide-react';
import { toast } from 'sonner';
import { useStudentList } from '@/features/students/hooks/useStudents';
import { communicationApi } from '../api/communication.api';
import { useBulkCall, useBulkSendJob, useBulkWhatsApp } from '../hooks/useCommunication';
import type { BroadcastTopic } from '../api/communication.api';

const DEFAULT_VOICE_URL = 'https://schoolos-voices.vercel.app/ward-is-absent.mp3';

const AUDIENCE_OPTIONS = [
  { id: 'all_parents' as const, label: 'All Parents', short: 'All Parents' },
  { id: 'absent_today' as const, label: 'Absent Today', short: 'Absent Today' },
  { id: 'class_parents' as const, label: 'Specific Class', short: 'Class' },
  { id: 'specific_student' as const, label: 'Specific Student', short: 'Student' },
];

const TOPIC_TEMPLATES = [
  {
    id: 'absent',
    label: 'Ward Absent',
    audience: 'absent_today' as const,
    message: 'Dear Parent, your ward is marked absent today. Kindly inform the school office if this is an unplanned absence.',
    voiceUrl: 'https://schoolos-voices.vercel.app/ward-is-absent.mp3',
  },
  {
    id: 'fees_due',
    label: 'Fees Due / Defaulters',
    audience: 'fee_defaulters' as const,
    message: 'Gentle reminder from SchoolOS: Your child’s school fee payment is due. Kindly clear the pending dues at your earliest convenience.',
    voiceUrl: DEFAULT_VOICE_URL,
  },
  {
    id: 'weather_holiday',
    label: 'Weather / Holiday',
    audience: 'all_parents' as const,
    message: 'Important notice: Due to bad weather conditions, the school will remain closed tomorrow. Stay safe.',
    voiceUrl: DEFAULT_VOICE_URL,
  },
];

/** Dedicated WhatsApp & Voice Call broadcast card with defaulters checklist, absent list & student search. */
export function OneClickParentBroadcastCard() {
  const [audience, setAudience] = useState<'all_parents' | 'class_parents' | 'absent_today' | 'fee_defaulters' | 'specific_student'>('absent_today');
  const [className, setClassName] = useState('');
  const [section, setSection] = useState('');
  const [topicId, setTopicId] = useState('absent');
  const [message, setMessage] = useState(TOPIC_TEMPLATES[0].message);
  const [voiceUrl, setVoiceUrl] = useState(DEFAULT_VOICE_URL);
  const [selectedDefaulterIds, setSelectedDefaulterIds] = useState<string[]>([]);
  const [defaultersInitialized, setDefaultersInitialized] = useState(false);
  const [selectedAbsentIds, setSelectedAbsentIds] = useState<string[]>([]);
  const [absentInitialized, setAbsentInitialized] = useState(false);
  const [studentQuery, setStudentQuery] = useState('');
  const [selectedSpecificIds, setSelectedSpecificIds] = useState<string[]>([]);

  const bulkWhatsApp = useBulkWhatsApp();
  const bulkCall = useBulkCall();
  const [whatsAppJobId, setWhatsAppJobId] = useState<string | null>(null);
  const whatsAppJob = useBulkSendJob(whatsAppJobId);

  // How each topic goes out on WhatsApp (approved template or plain text).
  const topicPlans = useQuery({
    queryKey: ['communications', 'broadcast-topics'],
    queryFn: communicationApi.getBroadcastTopics,
    staleTime: 5 * 60_000,
  });

  const credits = useQuery({
    queryKey: ['communications', 'credits'],
    queryFn: communicationApi.getCredits,
    refetchInterval: 60_000,
  });

  const isFeeMode = topicId === 'fees_due';
  const isAbsentMode = !isFeeMode && audience === 'absent_today';
  const isSpecificStudentMode = !isFeeMode && audience === 'specific_student';

  const defaultersQuery = useQuery({
    queryKey: ['communications', 'fee-defaulters'],
    queryFn: communicationApi.getFeeDefaulters,
    enabled: isFeeMode,
  });

  const absentQuery = useQuery({
    queryKey: ['communications', 'absent-today'],
    queryFn: communicationApi.getAbsentToday,
    enabled: isAbsentMode,
  });

  const { data: allStudents = [], isLoading: studentsLoading } = useStudentList();

  const defaulters = defaultersQuery.data?.defaulters ?? [];
  const absentStudents = absentQuery.data?.absentStudents ?? [];

  // Default setting: check ALL defaulter student boxes once loaded
  useEffect(() => {
    if (isFeeMode && defaulters.length > 0 && !defaultersInitialized) {
      setSelectedDefaulterIds(defaulters.map((d) => d.studentId));
      setDefaultersInitialized(true);
    }
  }, [isFeeMode, defaulters, defaultersInitialized]);

  // Default setting: check ALL absent student boxes once loaded
  useEffect(() => {
    if (isAbsentMode && absentStudents.length > 0 && !absentInitialized) {
      setSelectedAbsentIds(absentStudents.map((s) => s.studentId));
      setAbsentInitialized(true);
    }
  }, [isAbsentMode, absentStudents, absentInitialized]);

  // Filter and sort students dynamically as the user types
  const sortedFilteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    const list = q
      ? allStudents.filter(
          (s) =>
            s.fullName.toLowerCase().includes(q) ||
            (s.class ?? '').toLowerCase().includes(q) ||
            (s.parentPhone ?? '').includes(q),
        )
      : allStudents;

    return [...list].sort((a, b) => {
      if (q) {
        const aStarts = a.fullName.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.fullName.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
      }
      return a.fullName.localeCompare(b.fullName);
    });
  }, [allStudents, studentQuery]);

  const toggleId = (id: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAllDefaulters = () => {
    setSelectedDefaulterIds(
      selectedDefaulterIds.length === defaulters.length ? [] : defaulters.map((d) => d.studentId),
    );
  };

  const toggleAllAbsent = () => {
    setSelectedAbsentIds(
      selectedAbsentIds.length === absentStudents.length ? [] : absentStudents.map((s) => s.studentId),
    );
  };

  const estCharsPerCall = Math.max(80, message.trim().length);
  const remainingChars = credits.data?.elevenLabs.remainingCharacters;
  const estCallsLeft = typeof remainingChars === 'number' ? Math.floor(remainingChars / estCharsPerCall) : null;
  const recipientCountForEstimate = isFeeMode
    ? selectedDefaulterIds.length
    : isAbsentMode
      ? selectedAbsentIds.length
      : isSpecificStudentMode
        ? selectedSpecificIds.length
        : null;
  const totalEstCallCredits =
    recipientCountForEstimate !== null ? estCharsPerCall * recipientCountForEstimate : null;

  const applyTopic = (t: (typeof TOPIC_TEMPLATES)[number]) => {
    setTopicId(t.id);
    setAudience(t.audience);
    setMessage(t.message);
    setVoiceUrl(t.voiceUrl);
    if (t.id === 'fees_due') {
      setDefaultersInitialized(false);
    }
    if (t.audience === 'absent_today') {
      setAbsentInitialized(false);
    }
  };

  const audienceLabel = isFeeMode
    ? `${selectedDefaulterIds.length} Defaulter${selectedDefaulterIds.length === 1 ? '' : 's'}`
    : isAbsentMode
      ? `${selectedAbsentIds.length} Absent`
      : isSpecificStudentMode
        ? `${selectedSpecificIds.length} Student${selectedSpecificIds.length === 1 ? '' : 's'}`
        : audience === 'class_parents'
          ? className.trim()
            ? `Class ${className.trim()}${section.trim() ? `-${section.trim().toUpperCase()}` : ''}`
            : 'Selected Class'
          : AUDIENCE_OPTIONS.find((o) => o.id === audience)?.short ?? 'Parents';

  const activeStudentIds = isFeeMode
    ? selectedDefaulterIds
    : isAbsentMode
      ? selectedAbsentIds
      : isSpecificStudentMode
        ? selectedSpecificIds
        : undefined;

  const currentTopic = TOPIC_TEMPLATES.find((t) => t.id === topicId);
  // The ready-made message, unedited, to the audience it was written for, goes
  // out as that topic's own template; anything else goes as typed.
  const useTemplate = Boolean(currentTopic && message.trim() === currentTopic.message.trim());
  const sendAudience = isFeeMode ? 'fee_defaulters' : audience;
  const plans = topicPlans.data?.topics ?? [];
  const deliveryPlan = useTemplate && currentTopic?.audience === sendAudience
    ? plans.find((p) => p.topic === topicId)
    : plans.find((p) => p.topic === (topicId === 'weather_holiday' ? 'weather_holiday' : 'custom'));

  const validateBeforeSend = (): boolean => {
    if (!message.trim()) {
      toast.error('Please write a message first', { duration: 2000 });
      return false;
    }
    if (isFeeMode && selectedDefaulterIds.length === 0) {
      toast.error('Select at least one defaulter student', { duration: 2000 });
      return false;
    }
    if (isAbsentMode && selectedAbsentIds.length === 0) {
      toast.error('Select at least one absent student', { duration: 2000 });
      return false;
    }
    if (isSpecificStudentMode && selectedSpecificIds.length === 0) {
      toast.error('Select at least one student', { duration: 2000 });
      return false;
    }
    if (audience === 'class_parents' && !className.trim()) {
      toast.error('Please enter a class', { duration: 2000 });
      return false;
    }
    return true;
  };

  const handleOneClickWhatsApp = async () => {
    if (!validateBeforeSend()) return;
    try {
      const res = await bulkWhatsApp.mutateAsync({
        audience: sendAudience,
        className: audience === 'class_parents' ? className.trim() : undefined,
        section: audience === 'class_parents' ? section.trim() : undefined,
        studentIds: activeStudentIds,
        message: message.trim(),
        topic: (topicId as BroadcastTopic) || 'custom',
        useTemplate,
      });
      setWhatsAppJobId(res.jobId);
      const told = res.alreadyTold ? ` (${res.alreadyTold} already told today, left out)` : '';
      if (res.totalRecipients === 0) {
        toast.info(`Nobody left to message${told}`, { duration: 3000 });
      } else {
        toast.success(`WhatsApp going out to ${res.totalRecipients} parent${res.totalRecipients === 1 ? '' : 's'}${told}`, { duration: 3000 });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send WhatsApp message', { duration: 2500 });
    }
  };

  const handleOneClickCall = async () => {
    if (!validateBeforeSend()) return;
    try {
      const res = await bulkCall.mutateAsync({
        audience: isFeeMode ? 'fee_defaulters' : audience,
        className: audience === 'class_parents' ? className.trim() : undefined,
        section: audience === 'class_parents' ? section.trim() : undefined,
        studentIds: activeStudentIds,
        script: message.trim(),
        voiceUrl,
      });
      toast.success(`Voice calls started for ${res.totalRecipients} parents`, { duration: 2500 });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not start voice calls', { duration: 2500 });
    }
  };

  return (
    <div className="bg-white rounded-[16px] border border-[#E8E2D6] p-4 shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[#EEF1F8] flex items-center justify-center shrink-0">
            <Send className="w-4 h-4 text-[#254A9A]" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#1B2A4E] leading-tight">Message or Call Parents</h3>
            <p className="text-[11px] text-[#55607A]">Pick who to reach, choose a topic or type your note, then send.</p>
          </div>
        </div>
        {typeof remainingChars === 'number' && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
            <Coins className="w-3.5 h-3.5 text-amber-600" />
            <span>
              {remainingChars.toLocaleString('en-IN')} credits left
              {estCallsLeft !== null ? ` (~${estCallsLeft} calls)` : ''}
            </span>
          </div>
        )}
      </div>

      {/* Topic quick-select (Fees Due, Absent, Weather) */}
      <div className="space-y-1">
        <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#55607A]">Topic</span>
        <div className="flex flex-wrap gap-1.5">
          {TOPIC_TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => applyTopic(t)}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                topicId === t.id
                  ? 'bg-[#254A9A] text-white border-[#254A9A]'
                  : 'bg-[#FBF8F3] text-[#1B2A4E] border-[#E8E2D6] hover:bg-[#EEF1F8]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. Who to contact — Defaulters checklist in Fees Due mode, or standard audience pills */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#55607A]">
            {isFeeMode ? `1. Send to (${selectedDefaulterIds.length}/${defaulters.length} defaulters)` : '1. Send to'}
          </span>
          {isFeeMode && defaulters.length > 0 && (
            <button
              type="button"
              onClick={toggleAllDefaulters}
              className="text-[11px] font-semibold text-[#254A9A] hover:underline cursor-pointer"
            >
              {selectedDefaulterIds.length === defaulters.length ? 'Deselect all' : 'Select all'}
            </button>
          )}
        </div>

        {isFeeMode ? (
          defaultersQuery.isLoading ? (
            <div className="py-4 flex items-center justify-center text-xs text-[#55607A] gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#254A9A]" /> Loading fee defaulters…
            </div>
          ) : defaulters.length === 0 ? (
            <div className="rounded-xl border border-[#E8E2D6] bg-[#FBF8F3] px-3 py-3 text-xs text-[#55607A]">
              No pending fee defaulters found.
            </div>
          ) : (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-[#E8E2D6] bg-[#FBF8F3] divide-y divide-[#E8E2D6]/60">
              {defaulters.map((d) => {
                const checked = selectedDefaulterIds.includes(d.studentId);
                return (
                  <button
                    key={d.studentId}
                    type="button"
                    onClick={() => toggleId(d.studentId, setSelectedDefaulterIds)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-white transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          checked ? 'bg-[#1B2A4E] border-[#1B2A4E] text-white' : 'bg-white border-gray-300'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0">
                        <span className="block text-xs font-semibold text-[#1B2A4E] truncate">{d.studentName}</span>
                        <span className="block text-[10px] text-[#55607A] truncate">
                          Class {d.className}{d.section ? `-${d.section}` : ''} · {d.parentName}
                        </span>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-red-600 shrink-0">
                      ₹{d.totalDue.toLocaleString('en-IN')}
                    </span>
                  </button>
                );
              })}
            </div>
          )
        ) : (
          <>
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

            {/* Absent Today: count + list of absent students */}
            {isAbsentMode && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#1B2A4E]">
                    Absent Today: {absentStudents.length} student{absentStudents.length === 1 ? '' : 's'}
                    {absentStudents.length > 0 ? ` (${selectedAbsentIds.length} selected)` : ''}
                  </span>
                  {absentStudents.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleAllAbsent}
                      className="text-[11px] font-semibold text-[#254A9A] hover:underline cursor-pointer"
                    >
                      {selectedAbsentIds.length === absentStudents.length ? 'Deselect all' : 'Select all'}
                    </button>
                  )}
                </div>

                {absentQuery.isLoading ? (
                  <div className="py-3 flex items-center justify-center text-xs text-[#55607A] gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#254A9A]" /> Loading absent students…
                  </div>
                ) : absentStudents.length === 0 ? (
                  <div className="rounded-xl border border-[#E8E2D6] bg-[#FBF8F3] px-3 py-2.5 text-xs text-[#55607A]">
                    No students marked absent today.
                  </div>
                ) : (
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-[#E8E2D6] bg-[#FBF8F3] divide-y divide-[#E8E2D6]/60">
                    {absentStudents.map((s) => {
                      const checked = selectedAbsentIds.includes(s.studentId);
                      return (
                        <button
                          key={s.studentId}
                          type="button"
                          onClick={() => toggleId(s.studentId, setSelectedAbsentIds)}
                          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-white transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                checked ? 'bg-[#1B2A4E] border-[#1B2A4E] text-white' : 'bg-white border-gray-300'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                            <div className="min-w-0">
                              <span className="block text-xs font-semibold text-[#1B2A4E] truncate">{s.studentName}</span>
                              <span className="block text-[10px] text-[#55607A] truncate">
                                Class {s.className}{s.section ? `-${s.section}` : ''} · {s.parentName}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Specific Student: live search bar that sorts matching students as you type */}
            {isSpecificStudentMode && (
              <div className="space-y-1.5 pt-1">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#55607A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                    placeholder="Type student name, class or phone…"
                    className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#E8E2D6] text-xs text-[#1B2A4E] bg-[#FBF8F3] focus:outline-none focus:bg-white"
                  />
                </div>

                {studentsLoading ? (
                  <div className="py-3 flex items-center justify-center text-xs text-[#55607A] gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#254A9A]" /> Loading students…
                  </div>
                ) : sortedFilteredStudents.length === 0 ? (
                  <div className="rounded-xl border border-[#E8E2D6] bg-[#FBF8F3] px-3 py-2.5 text-xs text-[#55607A]">
                    No matching students found.
                  </div>
                ) : (
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-[#E8E2D6] bg-[#FBF8F3] divide-y divide-[#E8E2D6]/60">
                    {sortedFilteredStudents.slice(0, 50).map((s) => {
                      const checked = selectedSpecificIds.includes(s._id);
                      return (
                        <button
                          key={s._id}
                          type="button"
                          onClick={() => toggleId(s._id, setSelectedSpecificIds)}
                          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-white transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                checked ? 'bg-[#1B2A4E] border-[#1B2A4E] text-white' : 'bg-white border-gray-300'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                            <div className="min-w-0">
                              <span className="block text-xs font-semibold text-[#1B2A4E] truncate">{s.fullName}</span>
                              <span className="block text-[10px] text-[#55607A] truncate">
                                Class {s.class}{s.section ? `-${s.section}` : ''} · {s.parentPhone}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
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

      {deliveryPlan && (
        <p className={`text-[11px] rounded-lg px-2.5 py-1.5 border ${
          deliveryPlan.delivery === 'template'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-amber-50 border-amber-200 text-amber-800'
        }`}>
          WhatsApp: {deliveryPlan.note}
        </p>
      )}

      {/* 3. Actions + Call Credit Cost Estimate */}
      <div className="text-[11px] text-[#55607A] flex items-center justify-between gap-2 flex-wrap">
        <span>
          Est. call cost: ~{estCharsPerCall} credits / parent
          {totalEstCallCredits !== null ? ` (~${totalEstCallCredits.toLocaleString('en-IN')} total)` : ''}
        </span>
        {credits.data?.elevenLabs.estimatedMinutesLeft !== undefined && (
          <span>~{credits.data.elevenLabs.estimatedMinutesLeft} mins remaining</span>
        )}
      </div>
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
      {whatsAppJobId && whatsAppJob.data && (
        <div className="text-[11px] text-[#1B2A4E] flex items-center gap-2 flex-wrap">
          {whatsAppJob.data.status === 'PROCESSING' && <Loader2 className="w-3 h-3 animate-spin text-[#254A9A]" />}
          <span className="font-semibold">
            {whatsAppJob.data.status === 'PROCESSING' ? 'Sending WhatsApp…' : 'WhatsApp finished:'}
          </span>
          <span className="text-emerald-700">{whatsAppJob.data.sent} sent</span>
          <span className="text-red-600">{whatsAppJob.data.failed} failed</span>
          <span className="text-[#55607A]">{whatsAppJob.data.skipped} skipped (no number, outside hours or limit)</span>
        </div>
      )}
    </div>
  );
}
