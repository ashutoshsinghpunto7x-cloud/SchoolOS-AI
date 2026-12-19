import { useFeature } from '@/lib/featureFlags/FeatureFlagProvider';

/** Greeting over a night-time hill scene; snow and a snowman while the winter look is on. */
export function HomeBanner({ title, text }: { title: string; text: string }) {
  const winter = useFeature('winter-theme-dashboards');
  return (
    <section className="relative overflow-hidden rounded-[22px] bg-[#14204A] text-white h-[156px]">
      <svg viewBox="0 0 400 148" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" className="absolute inset-0 w-full h-full">
        <rect width="400" height="148" fill="#14204A" />
        <circle cx="381" cy="22" r="13" fill="#F8E9B8" />
        {[[262, 30], [242, 56], [300, 18], [318, 44], [196, 60], [268, 70], [390, 58]].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="1.5" fill="#fff" opacity="0.75" />
        ))}
        <path d="M0 148V122l48-30 40 26 58-34 62 38 52-38 60 42 44-28 36 24v26z" fill="#3E5FA8" />
        {winter && <path d="M48 92l-16 10 9 3 8-4 9 5 6-3zM146 84l-18 11 11 4 8-4 10 5 8-3zM260 84l-17 12 11 3 7-4 9 4 8-3z" fill="#E6EFFB" />}
        <path d="M0 148v-18c60-18 120-12 190 2s150 8 210-8v24z" fill={winter ? '#8FB1E8' : '#2E4A86'} />
        <path d="M0 148v-8c90-14 150-4 220 0s130-2 180-6v14z" fill={winter ? '#EAF2FD' : '#24396C'} />
        {[[24, 108, 1], [44, 114, 0.75], [204, 112, 0.8], [376, 106, 0.9]].map(([x, y, s]) => (
          <g key={x} transform={`translate(${x} ${y}) scale(${s})`} fill="#1B3A7A">
            <path d="M0 0l10 14H-10z" /><path d="M0 8l13 17h-26z" /><rect x="-2" y="25" width="4" height="6" />
          </g>
        ))}
        {winter && (
          <g transform="translate(344 46)">
            <circle cx="0" cy="72" r="25" fill="#fff" /><circle cx="0" cy="37" r="18" fill="#fff" />
            <path d="M-20 50l-16-10M20 50l17-13" stroke="#6B4428" strokeWidth="3" strokeLinecap="round" />
            <path d="M-17 47c9 7 25 7 34 0l1 6c-11 7-25 7-36 0z" fill="#C4302B" /><path d="M8 52l9 2-2 17-8-2z" fill="#C4302B" />
            <rect x="-11" y="5" width="22" height="16" rx="2" fill="#1B2A4E" /><rect x="-17" y="19" width="34" height="4.5" rx="2" fill="#1B2A4E" /><rect x="-11" y="14.5" width="22" height="4.5" fill="#C4302B" />
            <circle cx="-6" cy="34" r="2" fill="#1B2A4E" /><circle cx="6" cy="34" r="2" fill="#1B2A4E" />
            <path d="M0 37l13 3.5L0 43z" fill="#F08A24" />
            <circle cx="0" cy="66" r="1.9" fill="#1B2A4E" /><circle cx="0" cy="76" r="1.9" fill="#1B2A4E" />
          </g>
        )}
      </svg>
      <div className="relative pl-5 pt-4 max-w-[70%] [text-shadow:0_1px_6px_rgba(20,32,74,0.9)]">
        <h1 className="text-xl font-semibold leading-snug m-0">{title}</h1>
        <p className="text-[15px] leading-snug text-[#E3EBFA] mt-0.5 mb-0">{text}</p>
      </div>
    </section>
  );
}
