import { useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, Radio, Send, Sparkles, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { StudentSearch } from '../components/StudentSearch';
import { CommunicationCard } from '../components/CommunicationCard';
import { CommunicationTimeline } from '../components/CommunicationTimeline';
import { CallModal } from '../components/CallModal';
import { WhatsAppModal } from '../components/WhatsAppModal';
import { NoteModal } from '../components/NoteModal';
import { AISummaryCard } from '../components/AISummaryCard';
import { OneClickParentBroadcastCard } from '../components/OneClickParentBroadcastCard';
import { useCommunicationList, useCreateNote, useSendWhatsApp } from '../hooks/useCommunication';
import type { Student } from '@schoolos/types';

type ModalType = 'call' | 'whatsapp' | 'note' | null;

interface CommunicationWorkspaceProps {
  /** Pre-select a student (e.g. when navigating from StudentProfile). */
  initialStudent?: Student;
  /** Open a modal immediately after mount. Requires initialStudent. */
  initialAction?: 'call' | 'whatsapp' | 'note';
}

// ── Empty center state ────────────────────────────────────────────────────────

const NoneSelected = () => (
  <div className="max-w-2xl mx-auto space-y-5">
    <OneClickParentBroadcastCard />

    <div className="flex flex-col items-center justify-center text-center py-8 px-6 bg-white/60 rounded-2xl border border-dashed border-[#E8E2D6]">
      <Users className="w-6 h-6 text-[#254A9A]/60 mb-2" strokeWidth={1.5} />
      <p className="text-xs text-[#55607A]">
        Or select an individual student from the list to view their timeline and send a 1-on-1 call or WhatsApp.
      </p>
    </div>
  </div>
);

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
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);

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
      <div className="h-full flex flex-col overflow-hidden font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]">
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Left panel — student search (full height on mobile when no student selected) */}
          <aside
            className={`w-full lg:w-72 flex-shrink-0 border-b lg:border-b-0 lg:border-r border-[#E8E2D6] bg-white flex-col overflow-hidden ${
              selectedStudent ? 'hidden lg:flex' : 'flex flex-1 lg:flex-none'
            }`}
          >
            <div className="flex-shrink-0 px-4 pt-3.5 pb-3 border-b border-[#E8E2D6]/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#1B2A4E]">Students</h2>
                <p className="text-xs text-[#55607A] mt-0.5 truncate">Select a student or broadcast</p>
              </div>
              <button
                type="button"
                onClick={() => setBroadcastOpen(true)}
                className="lg:hidden h-8 px-3 rounded-full bg-[#1B2A4E] hover:bg-[#152240] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs"
              >
                <Send className="w-3.5 h-3.5" /> Message / Call
              </button>
              {selectedStudent && (
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="hidden lg:flex h-8 px-3 rounded-lg bg-[#EEF1F8] hover:bg-[#E2E8F5] text-[#1B2A4E] text-xs font-semibold items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5 text-[#254A9A]" /> Broadcast
                </button>
              )}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
              <StudentSearch selectedStudent={selectedStudent} onSelect={setSelectedStudent} />
            </div>
          </aside>

          {/* Center panel — communication */}
          <main
            className={`flex-1 min-w-0 overflow-y-auto bg-[#FBF8F3] px-3.5 sm:px-6 pt-4 pb-24 sm:py-6 ${
              selectedStudent ? 'block' : 'hidden lg:block'
            }`}
          >
            {selectedStudent ? (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="lg:hidden mb-3 inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-white border border-[#E8E2D6] text-xs font-semibold text-[#1B2A4E] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> All Students
                </button>
                <CenterContent
                  student={selectedStudent}
                  onCall={() => setOpenModal('call')}
                  onWhatsApp={() => setOpenModal('whatsapp')}
                  onNote={() => setOpenModal('note')}
                />
              </>
            ) : (
              <NoneSelected />
            )}
          </main>

          {/* Right panel — AI assistant (desktop side panel) */}
          {selectedStudent && (
            <aside className="hidden lg:flex w-80 flex-shrink-0 border-l border-[#E8E2D6] bg-white flex-col overflow-hidden">
              <AISummaryCard
                student={selectedStudent}
                onCall={() => setOpenModal('call')}
                onWhatsApp={() => setOpenModal('whatsapp')}
              />
            </aside>
          )}
        </div>

        {/* Mobile pull-up / pull-down AI assistant drawer */}
        {selectedStudent && (
          <div className="lg:hidden flex-shrink-0 border-t border-[#E8E2D6] bg-white shadow-[0_-4px_16px_rgba(27,42,78,0.08)]">
            <button
              type="button"
              onClick={() => setAiPanelOpen((v) => !v)}
              aria-expanded={aiPanelOpen}
              className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#FBF8F3] transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[#EEF1F8] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-[#254A9A]" />
                </div>
                <div className="min-w-0">
                  <span className="block text-xs font-bold text-[#1B2A4E]">AI Assistant</span>
                  <span className="block text-[11px] text-[#55607A] truncate">
                    Focused on {selectedStudent.fullName}
                  </span>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#EEF1F8] text-[#1B2A4E] text-[11px] font-semibold shrink-0">
                {aiPanelOpen ? (
                  <>
                    Pull down <ChevronDown className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    Pull up <ChevronUp className="w-3.5 h-3.5" />
                  </>
                )}
              </span>
            </button>

            {aiPanelOpen && (
              <div className="max-h-[55vh] overflow-y-auto border-t border-[#E8E2D6]/60">
                <AISummaryCard
                  student={selectedStudent}
                  onCall={() => setOpenModal('call')}
                  onWhatsApp={() => setOpenModal('whatsapp')}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Modals ──────────────────────────────────────────────────────────── */}
      {broadcastOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex items-end sm:items-center justify-center bg-black/40 p-3"
          onClick={() => setBroadcastOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[85vh] overflow-y-auto relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setBroadcastOpen(false)}
              aria-label="Close"
              className="absolute top-3 right-3 z-10 w-7 h-7 rounded-full bg-[#FBF8F3] hover:bg-[#EFEAE0] text-[#1B2A4E] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <OneClickParentBroadcastCard />
          </div>
        </div>
      )}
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
