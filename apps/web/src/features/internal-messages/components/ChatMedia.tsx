import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileText, ImageOff, Loader2, Play, X } from 'lucide-react';
import { staffChatApi, type ChatAttachment } from '../api/staff-chat.api';

export const formatBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

const extOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toUpperCase().slice(0, 4) : 'FILE');

/** Fetches an attachment (auth header needed) and exposes it as an object URL. */
function useMediaUrl(roomKey: string, fileId: string, enabled: boolean, localUrl?: string) {
  const q = useQuery({
    queryKey: ['staff-chat', 'media', roomKey, fileId],
    queryFn: () => staffChatApi.mediaBlob(roomKey, fileId),
    enabled: enabled && !localUrl && !!fileId,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: 1,
  });
  const [url, setUrl] = useState<string | undefined>(localUrl);
  useEffect(() => {
    if (localUrl) { setUrl(localUrl); return; }
    if (!q.data) return;
    const u = URL.createObjectURL(q.data);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [q.data, localUrl]);
  return { url, loading: q.isLoading && enabled && !localUrl, error: q.isError, blob: q.data, fetch: q.refetch };
}

function saveBlobUrl(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function ImageLightbox({ url, name, onClose }: { url: string; name: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[80] bg-black/90 flex flex-col" onClick={onClose} role="dialog" aria-label="Photo viewer">
      <div className="h-14 px-4 flex items-center justify-between text-white shrink-0" onClick={(e) => e.stopPropagation()}>
        <span className="text-sm truncate">{name}</span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => saveBlobUrl(url, name)} className="p-2 rounded-full hover:bg-white/10" aria-label="Download photo"><Download className="w-5 h-5" /></button>
          <button type="button" onClick={onClose} className="p-2 rounded-full hover:bg-white/10" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center p-4">
        <img src={url} alt={name} className="max-w-full max-h-full object-contain" onClick={(e) => e.stopPropagation()} />
      </div>
    </div>
  );
}

/** The media part of a chat bubble. `localUrl`/`progress` are set while the sender's upload is in flight. */
export function ChatMediaView({ roomKey, attachment, localUrl, progress, mine }: {
  roomKey: string; attachment: ChatAttachment; localUrl?: string; progress?: number; mine: boolean;
}) {
  const { kind, name, size, fileId } = attachment;
  const uploading = progress !== undefined;
  // Photos and voice notes load straight away; videos and documents only when tapped (saves data).
  const [requested, setRequested] = useState(kind === 'image' || kind === 'audio');
  const media = useMediaUrl(roomKey, fileId, requested, localUrl);
  const [viewing, setViewing] = useState(false);
  const [saving, setSaving] = useState(false);

  const overlay = uploading && (
    <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center text-white text-xs font-semibold gap-1 rounded-md">
      <Loader2 className="w-6 h-6 animate-spin" /> {progress}%
    </div>
  );

  if (kind === 'image') {
    return (
      <>
        <button type="button" onClick={() => media.url && !uploading && setViewing(true)}
          className="relative block -mx-1 -mt-0.5 mb-1 rounded-md overflow-hidden bg-black/5 min-w-[180px] min-h-[120px]" aria-label={`Open photo ${name}`}>
          {media.url
            ? <img src={media.url} alt={name} className="block max-w-[min(300px,65vw)] max-h-[320px] object-cover" />
            : <span className="w-[220px] h-[160px] flex items-center justify-center text-gray-400">
                {media.error ? <ImageOff className="w-6 h-6" /> : <Loader2 className="w-6 h-6 animate-spin" />}
              </span>}
          {overlay}
        </button>
        {viewing && media.url && <ImageLightbox url={media.url} name={name} onClose={() => setViewing(false)} />}
      </>
    );
  }

  if (kind === 'video') {
    return (
      <div className="relative -mx-1 -mt-0.5 mb-1 rounded-md overflow-hidden bg-black min-w-[220px]">
        {media.url ? (
          <video src={media.url} controls autoPlay={!localUrl && requested} playsInline className="block max-w-[min(320px,70vw)] max-h-[320px]" />
        ) : (
          <button type="button" onClick={() => setRequested(true)} className="w-[240px] h-[150px] flex flex-col items-center justify-center gap-1.5 text-white" aria-label={`Play video ${name}`}>
            {media.loading ? <Loader2 className="w-8 h-8 animate-spin" /> : <span className="w-12 h-12 rounded-full bg-black/50 ring-2 ring-white/70 flex items-center justify-center"><Play className="w-6 h-6 ml-0.5" /></span>}
            <span className="text-[11px] text-white/80">{media.error ? 'Could not load, tap to retry' : `Video · ${formatBytes(size)}`}</span>
          </button>
        )}
        {overlay}
      </div>
    );
  }

  if (kind === 'audio') {
    return (
      <div className="relative mb-1 min-w-[240px]">
        {media.url ? <audio src={media.url} controls className="w-full max-w-[280px] h-10" /> : (
          <div className="h-10 flex items-center gap-2 text-xs text-gray-500">
            {media.error ? 'Could not load audio' : <><Loader2 className="w-4 h-4 animate-spin" /> Loading audio…</>}
          </div>
        )}
        {uploading && <div className="text-[11px] text-gray-500">Uploading {progress}%</div>}
      </div>
    );
  }

  const download = async () => {
    if (uploading) return;
    try {
      setSaving(true);
      let url = media.url;
      if (!url) {
        const blob = await staffChatApi.mediaBlob(roomKey, fileId);
        url = URL.createObjectURL(blob);
        setTimeout(() => URL.revokeObjectURL(url as string), 60_000);
      }
      // PDFs open in a new tab for reading; everything else downloads.
      if (attachment.mimeType === 'application/pdf') window.open(url, '_blank', 'noopener');
      else saveBlobUrl(url, name);
    } catch {
      /* the button simply stays available to retry */
    } finally {
      setSaving(false);
    }
  };
  return (
    <button type="button" onClick={download}
      className={`-mx-1 -mt-0.5 mb-1 flex items-center gap-3 p-2.5 rounded-md text-left w-[min(280px,70vw)] ${mine ? 'bg-[#C7EFC1]' : 'bg-[#F5F6F6]'}`}
      aria-label={`Open ${name}`}>
      <span className="w-10 h-12 rounded bg-white flex flex-col items-center justify-center shrink-0 shadow-sm">
        <FileText className="w-5 h-5 text-[#E53935]" />
        <span className="text-[8px] font-bold text-gray-500">{extOf(name)}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] text-gray-900 truncate">{name}</span>
        <span className="block text-[11px] text-gray-500">{uploading ? `Uploading ${progress}%` : `${formatBytes(size)} · ${extOf(name)}`}</span>
      </span>
      <span className="w-8 h-8 rounded-full border border-gray-300 flex items-center justify-center text-gray-500 shrink-0">
        {saving || uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
      </span>
    </button>
  );
}
