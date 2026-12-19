import type { ChildSummary } from '../types';

const BACKGROUNDS = ['#CFE0F8', '#FAD9E6', '#CDEAF4', '#FCE6C4'];

/** Child's photo, or a drawn school child. Brothers and sisters get different
 *  colours, and every second one wears glasses, so they are easy to tell apart. */
export function KidAvatar({ child, index, size = 32 }: {
  child: Pick<ChildSummary, 'gender' | 'photoUrl'>;
  /** Place among the family's children. */
  index: number;
  size?: number;
}) {
  const girl = child.gender === 'female';
  if (child.photoUrl) {
    return <img src={child.photoUrl} alt="" width={size} height={size} className="rounded-full object-cover shrink-0" style={{ width: size, height: size }} />;
  }
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="rounded-full shrink-0">
      <rect width="64" height="64" fill={girl && index % 4 === 0 ? BACKGROUNDS[1] : BACKGROUNDS[index % 4]} />
      {girl && <path d="M17 30c0-11 6-18 15-18s15 7 15 18v14H17z" fill="#3B2417" />}
      {/* blazer, shirt, tie */}
      <path d="M10 64c1-11 9-16 22-16s21 5 22 16z" fill="#27407A" />
      <path d="M25 48l7 9 7-9-2-4H27z" fill="#fff" />
      <path d="M32 52l2.6 2.6L33.4 64h-2.8l-1.2-9.4z" fill={girl ? '#C4302B' : '#1B2A4E'} />
      <rect x="27.5" y="39" width="9" height="10" rx="4" fill="#E0A579" />
      <circle cx="32" cy="30" r="12.5" fill="#F0BC92" />
      {girl ? (
        <path d="M19.5 31c0-11 5-16 12.5-16s12.5 5 12.5 16c-3-2-5-5-6-9-4 4-12 5-16 4-1 2-2 4-3 5z" fill="#3B2417" />
      ) : (
        <path d="M19.5 29c-1-10 5-16 13-16 7 0 13 5 12 16-2-2-3-4-3-6-5 1-13 1-18-2-1 3-2 6-4 8z" fill="#2A1B14" />
      )}
      <circle cx="27.4" cy="31.5" r="1.5" fill="#2A1B14" />
      <circle cx="36.6" cy="31.5" r="1.5" fill="#2A1B14" />
      <path d="M28 36.5c2.4 2 5.6 2 8 0" stroke="#9B4F35" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      {!girl && index % 2 === 0 && (
        <g fill="none" stroke="#1B2A4E" strokeWidth="1.4">
          <rect x="23.2" y="28.2" width="8" height="6.6" rx="2.6" />
          <rect x="32.8" y="28.2" width="8" height="6.6" rx="2.6" />
        </g>
      )}
    </svg>
  );
}
