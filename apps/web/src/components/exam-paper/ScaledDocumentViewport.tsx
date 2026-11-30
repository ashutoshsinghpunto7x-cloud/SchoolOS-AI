import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';

export function ZoomControls({
  zoom,
  onChange,
  min = 1,
  max = 2.5,
  step = 0.25,
}: {
  zoom: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <div className="inline-flex items-center rounded-lg bg-white border border-gray-200 h-9 px-1 gap-0.5 shrink-0">
      <button
        type="button"
        onClick={() => onChange(Math.max(min, Number((zoom - step).toFixed(2))))}
        disabled={zoom <= min}
        aria-label="Zoom out"
        className="w-7 h-7 flex items-center justify-center rounded text-gray-600 hover:bg-gray-100 disabled:opacity-35"
      >
        <ZoomOut className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onChange(min)}
        className="px-1.5 text-[11px] font-semibold text-gray-700 tabular-nums hover:bg-gray-100 rounded h-7"
        title="Reset to fit screen"
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, Number((zoom + step).toFixed(2))))}
        disabled={zoom >= max}
        aria-label="Zoom in"
        className="w-7 h-7 flex items-center justify-center rounded text-gray-600 hover:bg-gray-100 disabled:opacity-35"
      >
        <ZoomIn className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/** Scales an A4/fixed-width printable sheet to fit the screen width by default
 *  and supports button + two-finger pinch zooming with smooth panning. */
export function ScaledDocumentViewport({
  zoom,
  onZoomChange,
  children,
}: {
  zoom: number;
  onZoomChange: (next: number) => void;
  children: ReactNode;
}) {
  const [containerWidth, setContainerWidth] = useState(0);
  const [sheetSize, setSheetSize] = useState<{ w: number; h: number }>({ w: 794, h: 1123 });
  const viewportRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const pinchRef = useRef<{ dist: number; startZoom: number } | null>(null);

  useEffect(() => {
    const vp = viewportRef.current;
    const sheet = sheetRef.current;
    if (!vp) return;
    const measure = () => {
      setContainerWidth(vp.clientWidth);
      if (sheet) {
        setSheetSize({
          w: sheet.offsetWidth || 794,
          h: sheet.offsetHeight || 1123,
        });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(vp);
    if (sheet) ro.observe(sheet);
    return () => ro.disconnect();
  }, [children]);

  const fitScale = containerWidth > 0 ? Math.min(1, Math.max(0.25, (containerWidth - 24) / sheetSize.w)) : 1;
  const effectiveScale = fitScale * zoom;

  return (
    <div
      ref={viewportRef}
      className="py-4 sm:py-8 px-3 overflow-auto touch-pan-x touch-pan-y"
      onTouchStart={(e) => {
        if (e.touches.length === 2) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          pinchRef.current = { dist: Math.hypot(dx, dy), startZoom: zoom };
        }
      }}
      onTouchMove={(e) => {
        if (e.touches.length === 2 && pinchRef.current) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          const ratio = Math.hypot(dx, dy) / (pinchRef.current.dist || 1);
          const next = Math.min(2.5, Math.max(1, Number((pinchRef.current.startZoom * ratio).toFixed(2))));
          onZoomChange(next);
        }
      }}
      onTouchEnd={() => {
        pinchRef.current = null;
      }}
    >
      <div
        className="mx-auto shadow-sm bg-white"
        style={{
          width: Math.round(sheetSize.w * effectiveScale),
          height: Math.round(sheetSize.h * effectiveScale),
        }}
      >
        <div
          ref={sheetRef}
          style={{
            width: 'fit-content',
            transform: `scale(${effectiveScale})`,
            transformOrigin: 'top left',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
