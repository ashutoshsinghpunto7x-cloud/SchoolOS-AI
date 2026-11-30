import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { StaffChatPanel } from '../components/StaffChatPanel';

/** Full-screen WhatsApp-style staff chat — reachable from the chat icon in every staff dashboard's topbar. */
export const StaffChatPage = () => {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  // The driver dashboard has no topbar, so give it its own way back.
  const isDriver = user?.role === 'driver';
  return (
    <div className={`w-full max-w-6xl mx-auto flex flex-col px-0 sm:px-4 pt-0 sm:pt-4 pb-0 sm:pb-4 ${
      isDriver ? 'h-[100dvh]' : 'h-[calc(100dvh-128px)] md:h-[calc(100dvh-76px)]'}`}>
      {isDriver && (
        <button type="button" onClick={() => navigate('/driver')} className="self-start m-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-gray-200 text-xs font-semibold text-gray-700">
          <ArrowLeft className="w-3.5 h-3.5" /> Dashboard
        </button>
      )}
      <StaffChatPanel initialRoomKey={params.get('room')} />
    </div>
  );
};
