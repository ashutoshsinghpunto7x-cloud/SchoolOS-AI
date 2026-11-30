import { useState } from 'react';
import { Users, PhoneCall, MessageSquare, Loader2, Radio } from 'lucide-react';
import { toast } from 'sonner';
import { StudentSearch } from '../components/StudentSearch';
import { CommunicationCard } from '../components/CommunicationCard';
import { CommunicationTimeline } from '../components/CommunicationTimeline';
import { CallModal } from '../components/CallModal';
import { WhatsAppModal } from '../components/WhatsAppModal';
import { NoteModal } from '../components/NoteModal';
import { AISummaryCard } from '../components/AISummaryCard';
import { useCommunicationList, useCreateNote, useSendWhatsApp, useBulkWhatsApp, useBulkCall } from '../hooks/useCommunication';
import type { Student } from '@schoolos/types';

type ModalType = 'call' | 'whatsapp' | 'note' | null;

interface CommunicationWorkspaceProps {
  /** Pre-select a student (e.g. when navigating from StudentProfile). */
  initialStudent?: Student;
  /** Open a modal immediately after mount. Requires initialStudent. */
  initialAction?: 'call' | 'whatsapp' | 'note';
}

// ── Empty center state ────────────────────────────────────────────────────────

const VOICE_PRESETS = [
  {
    id: 'admission-confirmation',
    label: 'Admission Confirmation',
    voiceUrl: '/voices/admission-confirmation.mp3',
    script: 'Congratulations! Your child’s admission has been confirmed. Please check your SchoolOS portal for onboarding details.',
  },
  {
    id: 'bad-weather-closure',
    label: 'Bad Weather Closure',
    voiceUrl: '/voices/bad-weather-closure.mp3',
    script: 'Important notice: Due to bad weather conditions, the school will remain closed tomorrow. Stay safe.',
  },
  {
    id: 'fees-due',
    label: 'Fees Due',
    voiceUrl: '/voices/fees-due.mp3',
    script: 'Gentle reminder: Your child’s school fee payment is due. Kindly clear the pending dues at your earliest convenience.',
  },
];

const NoneSelected = () => {
  const [audience, setAudience] = useState<'all_parents' | 'class_parents' | 'absent_today'>('all_parents');
  const [className, setClassName] = useState('');
  const [section, setSection] = useState('');
  const [message, setMessage] = useState('Dear Parent, this is an important update from the school administration.');
  const [voiceUrl, setVoiceUrl] = useState('');
  const bulkWhatsApp = useBulkWhatsApp();
  const bulkCall = useBulkCall();

  const applyPreset = (preset: (typeof VOICE_PRESETS)[number]) => {
    setMessage(preset.script);
    setVoiceUrl(`${window.location.origin}${preset.voiceUrl}`);
  };

  const handleOneClickWhatsApp = async () => {
    if (!message.trim()) {
      toast.error('Enter a message first', { duration: 2000 });
      return;
    }
    try {
      const res = await bulkWhatsApp.mutateAsync({
        audience,
        className: audience === 'class_parents' ? className.trim() : undefined,
        section: audience === 'class_parents' ? section.trim() : undefined,
        message: message.trim(),
      });
      toast.success(`WhatsApp broadcast queued for ${res.totalRecipients} parents via ${res.provider}`, { duration: 2000 });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send WhatsApp broadcast', { duration: 2000 });
    }
  };

  const handleOneClickCall = async () => {
    if (!message.trim()) {
      toast.error('Enter a call script or message first', { duration: 2000 });
      return;
    }
    try {
      const res = await bulkCall.mutateAsync({
        audience,
        className: audience === 'class_parents' ? className.trim() : undefined,
        section: audience === 'class_parents' ? section.trim() : undefined,
        script: message.trim(),
        voiceUrl: voiceUrl.trim() || undefined,
      });
      toast.success(`Voice calls queued for ${res.totalRecipients} parents via ${res.provider}`, { duration: 2000 });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not trigger voice calls', { duration: 2000 });
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="bg-white rounded-2xl border border-[#E8E2D6] p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#EEF1F8] flex items-center justify-center shrink-0">
            <Radio className="w-5 h-5 text-[#254A9A]" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#1B2A4E]">1-Click Parent Broadcast (n8n · WhatsApp & AI Calling)</h3>
            <p className="text-xs text-[#55607A]">Send a WhatsApp message or place an AI voice call to all parents in a single click.</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all_parents' as const, label: 'All Parents' },
            { id: 'absent_today' as const, label: "Today's Absent Students' Parents" },
            { id: 'class_parents' as const, label: 'Specific Class / Section' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setAudience(opt.id)}
              className={`h-9 px-3.5 rounded-full text-xs font-semibold border transition-colors ${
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
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="Class (e.g. 6)"
              className="h-10 px-3 rounded-xl border border-[#E8E2D6] text-sm text-[#1B2A4E] bg-[#FBF8F3] focus:outline-none focus:bg-white"
            />
            <input
              type="text"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              placeholder="Section (optional, e.g. A)"
              className="h-10 px-3 rounded-xl border border-[#E8E2D6] text-sm text-[#1B2A4E] bg-[#FBF8F3] focus:outline-none focus:bg-white"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-[#55607A] mb-1">WhatsApp Message / AI Call Script</label>
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write the message or voice call script for parents…"
            className="w-full rounded-xl border border-[#E8E2D6] px-3.5 py-2.5 text-sm text-[#1B2A4E] bg-[#FBF8F3] focus:outline-none focus:bg-white resize-y"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#55607A] mb-1.5">Pre-generated Voice Presets</label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {VOICE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  voiceUrl.endsWith(preset.voiceUrl)
                    ? 'bg-[#254A9A] text-white border-[#254A9A]'
                    : 'bg-white text-[#1B2A4E] border-[#E8E2D6] hover:bg-[#EEF1F8]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <label className="block text-xs font-semibold text-[#55607A] mb-1">Voice Audio URL / Voice ID (optional, for AI Calls)</label>
          <input
            type="text"
            value={voiceUrl}
            onChange={(e) => setVoiceUrl(e.target.value)}
            placeholder="Select a preset above or paste audio URL…"
            className="w-full h-10 px-3.5 rounded-xl border border-[#E8E2D6] text-sm text-[#1B2A4E] bg-[#FBF8F3] focus:outline-none focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleOneClickWhatsApp}
            disabled={bulkWhatsApp.isPending}
            className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {bulkWhatsApp.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}
            1-Click WhatsApp All Parents
          </button>
          <button
            type="button"
            onClick={handleOneClickCall}
            disabled={bulkCall.isPending}
            className="h-11 px-4 rounded-xl bg-gradient-to-r from-[#1B2A4E] to-[#254A9A] hover:from-[#152240] hover:to-[#1E3D82] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {bulkCall.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <PhoneCall className="w-4 h-4" />}
            1-Click Call All Parents
          </button>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center text-center py-8 px-6 bg-white/60 rounded-2xl border border-dashed border-[#E8E2D6]">
        <Users className="w-6 h-6 text-[#254A9A]/60 mb-2" strokeWidth={1.5} />
        <p className="text-xs text-[#55607A]">
          Or select an individual student from the list to view their timeline and send a 1-on-1 call or WhatsApp.
        </p>
      </div>
    </div>
  );
};

// ── Center panel content ──────────────────────────────────────────────────────

interface CenterContentProps {
  student: Student;
  onCall: () => void;
  onWhatsApp: () => void;
  onNote: () => void;
}

const CenterContent = ({ student, onCall, onWhatsApp, onNote }: CenterContentProps) => {
  const { data: communications = [], isLoading } = useCommunicationList(student._id);

  return (
    <div className="flex flex-col gap-5">
      <CommunicationCard
        student={student}
        onCall={onCall}
        onWhatsApp={onWhatsApp}
        onNote={onNote}
      />

      <div>
        <div className="flex items-center gap-3 mb-4">
          <h3 className="text-sm font-bold text-gray-900">Communication History</h3>
          {communications.length > 0 && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
              {communications.length}
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-20 bg-white rounded-xl border border-gray-100 animate-pulse" />
            ))}
          </div>
        ) : (
          <CommunicationTimeline communications={communications} />
        )}
      </div>
    </div>
  );
};

// ── Workspace ─────────────────────────────────────────────────────────────────

export const CommunicationWorkspace = ({
  initialStudent,
  initialAction,
}: CommunicationWorkspaceProps = {}) => {
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(initialStudent ?? null);
  const [openModal, setOpenModal] = useState<ModalType>(initialAction ?? null);

  const studentId = selectedStudent?._id ?? '';

  const createNote = useCreateNote(studentId);
  const sendWhatsApp = useSendWhatsApp(studentId);

  const closeModal = () => setOpenModal(null);

  const handleWhatsAppSend = async (message: string) => {
    await sendWhatsApp.mutateAsync(message);
    toast.success('Message sent successfully!', {
      description: `WhatsApp sent to ${selectedStudent?.fatherName}`,
    });
    closeModal();
  };

  const handleNoteSave = async (note: string) => {
    await createNote.mutateAsync(note);
    toast.success('Note saved', { description: 'Added to communication history.' });
    closeModal();
  };

  return (
    <>
      {/* ── Responsive layout ──────────────────────────────────────────────── */}
      <div className="min-h-full lg:h-full flex flex-col overflow-x-hidden lg:overflow-hidden font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]">
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Left panel — student search */}
          <aside className="w-full lg:w-72 flex-shrink-0 border-b lg:border-b-0 lg:border-r border-[#E8E2D6] bg-white flex flex-col max-h-64 lg:max-h-none overflow-hidden">
            <div className="flex-shrink-0 px-4 pt-4 pb-3 border-b border-[#E8E2D6]/60 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#1B2A4E]">Students</h2>
                <p className="text-xs text-[#55607A] mt-0.5">Select or use 1-Click Broadcast</p>
              </div>
              {selectedStudent && (
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="h-8 px-3 rounded-lg bg-[#EEF1F8] hover:bg-[#E2E8F5] text-[#1B2A4E] text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5 text-[#254A9A]" /> Broadcast
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto lg:overflow-hidden">
              <StudentSearch selectedStudent={selectedStudent} onSelect={setSelectedStudent} />
            </div>
          </aside>

          {/* Center panel — communication */}
          <main className="flex-1 min-w-0 overflow-y-auto bg-[#FBF8F3] px-3.5 sm:px-6 py-4 sm:py-6">
            {selectedStudent ? (
              <CenterContent
                student={selectedStudent}
                onCall={() => setOpenModal('call')}
                onWhatsApp={() => setOpenModal('whatsapp')}
                onNote={() => setOpenModal('note')}
              />
            ) : (
              <NoneSelected />
            )}
          </main>

          {/* Right panel — AI assistant */}
          {selectedStudent && (
            <aside className="w-full lg:w-80 flex-shrink-0 border-t lg:border-t-0 lg:border-l border-[#E8E2D6] bg-white flex flex-col overflow-hidden">
              <AISummaryCard
                student={selectedStudent}
                onCall={() => setOpenModal('call')}
                onWhatsApp={() => setOpenModal('whatsapp')}
              />
            </aside>
          )}
        </div>
      </div>

      {/* ── Modals ──────────────────────────────────────────────────────────── */}
      {openModal === 'call' && selectedStudent && (
        <CallModal student={selectedStudent} onClose={closeModal} />
      )}
      {openModal === 'whatsapp' && selectedStudent && (
        <WhatsAppModal student={selectedStudent} onClose={closeModal} onSend={handleWhatsAppSend} />
      )}
      {openModal === 'note' && selectedStudent && (
        <NoteModal onClose={closeModal} onSave={handleNoteSave} />
      )}
    </>
  );
};
