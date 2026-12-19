import type { Student } from '@schoolos/types';

const BACKGROUNDS = ['#CBE1FD', '#FCD5BE', '#CFF0DB', '#DDD4FB', '#FEE9A8'];

/** The student's photo, or a drawing of a pupil in school uniform. The drawing
 *  follows the gender on the admission record and is the same for everyone
 *  apart from its background, so it never claims to be a likeness. */
export function StudentFace({ student, size }: { student: Pick<Student, '_id' | 'fullName' | 'gender' | 'photoUrl'>; size: number }) {
  if (student.photoUrl) {
    return <img src={student.photoUrl} alt="" width={size} height={size} style={{ width: size, height: size }} className="rounded-full object-cover shrink-0" />;
  }
  let hash = 0;
  for (const ch of student._id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const bg = BACKGROUNDS[hash % BACKGROUNDS.length];
  const girl = student.gender === 'female';
  const hair = '#2B2320';
  const skin = '#D9A07A';

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="rounded-full shrink-0">
      <rect width="64" height="64" fill={bg} />
      {girl && <path d="M19 30c-1.5-13 5-18.500 13-18.500S46.500 17 45 30l1.500 15c-4 2.500-25 2.500-29 0z" fill={hair} />}
      <path d="M9 66c0-13 9-18 23-18s23 5 23 18z" fill="#24479B" />
      <path d="M24.500 48.500 32 59l7.500-10.500-4-3h-7z" fill="#fff" />
      <path d="M30.200 53.500h3.600l1.400 10.500h-6.400z" fill="#1B2A4E" />
      <path d="m29.700 57.500 4.600-1.800.3 2-5.200 2z" fill="#F0B23E" />
      <path d="M27.800 40h8.400v7.500c-2 2.300-6.400 2.300-8.400 0z" fill="#C88D67" />
      {!girl && <><circle cx="20.800" cy="31" r="2.600" fill={skin} /><circle cx="43.200" cy="31" r="2.600" fill={skin} /></>}
      <ellipse cx="32" cy="30.500" rx="11.200" ry="12.800" fill={skin} />
      {girl
        ? <path d="M20.500 30c.5-10 5-14 11.500-14s11 4 11.500 14c-3-2-5.500-5-7-8.500-3 4.500-9 8-16 8.500z" fill={hair} />
        : <path d="M20.300 28.500C19.500 19 24.500 14 32 14s13 5 11.700 14.500c-1.700-2-2.700-4.300-3.200-6.500-5 1.800-11.500 1.800-16.500 0-.7 2.500-1.900 4.800-3.700 6.500z" fill={hair} />}
      <g fill="#2B2320"><circle cx="27.500" cy="31.500" r="1.400" /><circle cx="36.500" cy="31.500" r="1.400" /></g>
      <path d="M28 37.300c2.300 2 5.700 2 8 0" fill="none" stroke="#8A4B33" strokeWidth="1.500" strokeLinecap="round" />
    </svg>
  );
}
