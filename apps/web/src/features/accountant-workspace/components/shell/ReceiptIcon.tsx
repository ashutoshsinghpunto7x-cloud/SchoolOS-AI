/** Paper receipt with lines. The receipt icon in this version of lucide has a dollar sign on it. */
export const ReceiptIcon = ({ className, strokeWidth = 2 }: { className?: string; strokeWidth?: number }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 3v18l2.300-1.500L9.700 21l2.300-1.500 2.300 1.500 2.400-1.500L19 21V3H5z" />
    <path d="M9 8h6M9 12h6M9 16h3" />
  </svg>
);
