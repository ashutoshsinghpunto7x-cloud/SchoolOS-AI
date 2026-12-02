import { Fragment } from 'react';
import { Printer, Sprout } from 'lucide-react';
import { PERSONALITY_DOMAINS, personalityCycleLabel, type PersonalityProfile, type PersonalityTrait } from '@schoolos/types';
import { fillName, firstName, type PersonalityLang } from './personality.shared';

/** A line from one end of the nature to the other, with a dot where the child sits
 *  today (and fainter dots for earlier cycles). Colour is the domain's — never
 *  red/green, because no position on the line is better than another. */
function SpectrumLine({ t, color, lang, name }: { t: PersonalityTrait; color: string; lang: PersonalityLang; name: string }) {
  const low = lang === 'hi' ? t.lowHi : t.lowEn;
  const high = lang === 'hi' ? t.highHi : t.highEn;
  const pct = (p: number) => `${4 + p * 92}%`;
  return (
    <div className="py-3">
      <p className="text-sm font-medium text-gray-900">{fillName(lang === 'hi' ? t.hi : t.en, name)}</p>
      <div className="relative h-9 mt-1">
        <div className="absolute left-[4%] right-[4%] top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-gray-100" />
        {[0, 0.25, 0.5, 0.75, 1].map((p) => (
          <span key={p} className="absolute top-1/2 w-1.5 h-1.5 -translate-y-1/2 -translate-x-1/2 rounded-full bg-gray-300" style={{ left: pct(p) }} />
        ))}
        {(t.earlier ?? []).map((e) => (
          <span
            key={e.cycleKey}
            title={personalityCycleLabel(e.cycleKey, true)}
            className="absolute top-1/2 w-3.5 h-3.5 -translate-y-1/2 -translate-x-1/2 rounded-full border-2 bg-white"
            style={{ left: pct(e.position), borderColor: color, opacity: 0.45 }}
          />
        ))}
        {t.position != null && (
          <span
            className="absolute top-1/2 w-6 h-6 -translate-y-1/2 -translate-x-1/2 rounded-full border-[3px] border-white shadow-md"
            style={{ left: pct(t.position), background: color }}
            aria-label={t.selected[0]?.[lang]}
          />
        )}
      </div>
      <div className="flex justify-between text-[11px] text-gray-500 gap-3">
        <span className="max-w-[45%]">{low}</span>
        <span className="max-w-[45%] text-right">{high}</span>
      </div>
      {t.selected[0] && <p className="text-xs font-semibold mt-1" style={{ color }}>{t.selected[0][lang]}</p>}
    </div>
  );
}

function Ring({ percent, color }: { percent: number; color: string }) {
  const r = 34, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 90 90" className="w-24 h-24 shrink-0" role="img" aria-label={`${percent}%`}>
      <circle cx="45" cy="45" r={r} fill="none" stroke="#eee9dc" strokeWidth="9" />
      <circle cx="45" cy="45" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round"
        strokeDasharray={`${(percent / 100) * c} ${c}`} transform="rotate(-90 45 45)" />
      <text x="45" y="51" textAnchor="middle" fontSize="19" fontWeight="700" fill="#1B2A4E">{percent}%</text>
    </svg>
  );
}

const T = {
  hi: {
    summary: 'सारांश', nature: 'स्वभाव और रुझान', attendance: 'उपस्थिति', exams: 'परीक्षा परिणाम',
    habits: 'किन आदतों को बढ़ावा दें', days: 'दिन', avg: 'औसत', teacherNote: 'शिक्षक की निजी टिप्पणी', print: 'प्रिंट',
    noAtt: 'अभी उपस्थिति का रिकॉर्ड नहीं', noExam: 'अभी प्रकाशित परीक्षा परिणाम नहीं',
    legend: 'गहरा बिंदु = अभी, हल्के गोले = पिछले मूल्यांकन', quality: 'यह गुणात्मक अवलोकन है — कोई ग्रेड या रैंक नहीं।',
    up: 'सुधार', down: 'थोड़ी गिरावट', steady: 'स्थिर', other: 'अन्य बातें',
  },
  en: {
    summary: 'Summary', nature: 'Nature & tendencies', attendance: 'Attendance', exams: 'Exam results',
    habits: 'Habits to nurture', days: 'days', avg: 'average', teacherNote: "Teacher's private note", print: 'Print',
    noAtt: 'No attendance records yet', noExam: 'No published exam results yet',
    legend: 'Solid dot = now, faint circles = earlier surveys', quality: 'A qualitative observation — no grade or rank.',
    up: 'Improving', down: 'Slight dip', steady: 'Steady', other: 'Other observations',
  },
} as const;

/** The Personality & Growth report: survey graphics + attendance + exam results + narrative. */
export function PersonalityReport({ profile, lang }: { profile: PersonalityProfile; lang: PersonalityLang }) {
  const t = T[lang];
  const name = firstName(profile.name);
  const spectrums = profile.traits.filter((x) => x.kind === 'spectrum' && x.position != null);
  const others = profile.traits.filter((x) => x.kind !== 'spectrum');

  return (
    <div className="space-y-4 print:space-y-3">
      <section className="rounded-2xl bg-white border border-gray-100 shadow-sm p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">{profile.cycleLabel}</p>
            <h2 className="text-lg font-bold text-gray-900 mt-0.5">{t.summary}</h2>
          </div>
          <button type="button" onClick={() => window.print()}
            className="print:hidden h-9 px-3 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 flex items-center gap-1.5 hover:bg-gray-50">
            <Printer className="w-3.5 h-3.5" /> {t.print}
          </button>
        </div>
        <p className="text-sm text-gray-700 leading-relaxed mt-3 whitespace-pre-line">{profile.summary[lang]}</p>
      </section>

      {/* Attendance + exams, side by side */}
      <div className="grid sm:grid-cols-2 gap-4">
        <section className="rounded-2xl bg-white border border-gray-100 shadow-sm p-5">
          <h3 className="text-sm font-bold text-gray-900 mb-3">{t.attendance}</h3>
          {profile.attendance.percent == null ? (
            <p className="text-sm text-gray-500">{t.noAtt}</p>
          ) : (
            <div className="flex items-center gap-4">
              <Ring percent={profile.attendance.percent} color="#0ea5e9" />
              <p className="text-sm text-gray-600">
                {profile.attendance.presentDays}/{profile.attendance.totalDays} {t.days}
                <span className="block text-xs text-gray-400 mt-0.5">{profile.attendance.sinceLabel} →</span>
              </p>
            </div>
          )}
        </section>
        <section className="rounded-2xl bg-white border border-gray-100 shadow-sm p-5">
          <div className="flex items-baseline justify-between mb-3">
            <h3 className="text-sm font-bold text-gray-900">{t.exams}</h3>
            {profile.academics.trend && (
              <span className="text-xs font-semibold text-gray-500">{t[profile.academics.trend]}</span>
            )}
          </div>
          {profile.academics.averagePercent == null ? (
            <p className="text-sm text-gray-500">{t.noExam}</p>
          ) : (
            <>
              <p className="text-2xl font-bold text-[#1B2A4E]">{profile.academics.averagePercent}% <span className="text-xs font-medium text-gray-400">{t.avg}</span></p>
              <div className="mt-3 space-y-1.5">
                {profile.academics.subjects.slice(0, 8).map((s) => (
                  <div key={s.subject} className="flex items-center gap-2 text-xs">
                    <span className="w-24 truncate text-gray-600">{s.subject}</span>
                    <div className="flex-1 h-2 rounded-full bg-gray-100 overflow-hidden">
                      <div className="h-full rounded-full bg-[#1B2A4E]/70" style={{ width: `${Math.min(100, s.percent)}%` }} />
                    </div>
                    <span className="w-9 text-right font-semibold text-gray-700">{s.percent}%</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Spectrum lines grouped by domain */}
      {spectrums.length > 0 && (
        <section className="rounded-2xl bg-white border border-gray-100 shadow-sm p-5">
          <h3 className="text-sm font-bold text-gray-900">{t.nature}</h3>
          <p className="text-[11px] text-gray-400 mt-0.5">{t.legend} · {t.quality}</p>
          <div className="divide-y divide-gray-100 mt-1">
            {PERSONALITY_DOMAINS.map((d) => {
              const rows = spectrums.filter((x) => x.domain === d.id);
              if (!rows.length) return null;
              return (
                <Fragment key={d.id}>
                  <p className="pt-3 text-xs font-bold uppercase tracking-wider" style={{ color: d.color }}>{lang === 'hi' ? d.hi : d.en}</p>
                  {rows.map((r) => <SpectrumLine key={r.questionId} t={r} color={d.color} lang={lang} name={name} />)}
                </Fragment>
              );
            })}
          </div>
        </section>
      )}

      {others.length > 0 && (
        <section className="rounded-2xl bg-white border border-gray-100 shadow-sm p-5">
          <h3 className="text-sm font-bold text-gray-900 mb-2">{t.other}</h3>
          <ul className="space-y-3">
            {others.map((o) => (
              <li key={o.questionId}>
                <p className="text-sm text-gray-700">{fillName(lang === 'hi' ? o.hi : o.en, name)}</p>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {o.selected.map((s) => (
                    <span key={s.id} className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#1B2A4E]/5 text-[#1B2A4E]">{s[lang]}</span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {profile.habits.length > 0 && (
        <section className="rounded-2xl bg-emerald-50/70 border border-emerald-100 p-5">
          <h3 className="text-sm font-bold text-emerald-900 flex items-center gap-1.5 mb-2"><Sprout className="w-4 h-4" /> {t.habits}</h3>
          <ul className="space-y-2">
            {profile.habits.map((h) => (
              <li key={h.hi} className="text-sm text-emerald-950 leading-snug flex gap-2"><span aria-hidden>🌱</span><span>{h[lang]}</span></li>
            ))}
          </ul>
        </section>
      )}

      {profile.note && (
        <section className="rounded-2xl bg-amber-50 border border-amber-100 p-5 print:hidden">
          <h3 className="text-sm font-bold text-amber-900 mb-1">{t.teacherNote}</h3>
          <p className="text-sm text-amber-950 whitespace-pre-line">{profile.note}</p>
        </section>
      )}
    </div>
  );
}
