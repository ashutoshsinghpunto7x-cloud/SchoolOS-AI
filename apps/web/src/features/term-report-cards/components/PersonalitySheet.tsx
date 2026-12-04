import type { CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PERSONALITY_DOMAINS, type PersonalityProfile, type SchoolSettings, type TermReportCard, type ReportCardTemplate } from '@schoolos/types';
import { personalityApi, fillName, firstName } from '@/features/personality-evaluation/personality.shared';
import { TermReportCardDocument, type ReportCardStudentHeader } from './TermReportCardDocument';

const RULE = '1px solid #000';
const label: CSSProperties = { fontSize: '8px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', margin: '0 0 3px' };

/** Page 2 of the printed term report card: the Personality & Growth profile (survey +
 *  attendance + exam results). Black-and-white safe, qualitative — no grade, no rank. */
export function PersonalitySheet({ profile, student, schoolSettings }: {
  profile: PersonalityProfile; student: ReportCardStudentHeader; schoolSettings?: SchoolSettings;
}) {
  const name = firstName(student.fullName);
  const spectrums = profile.traits.filter((t) => t.kind === 'spectrum' && t.position != null);
  const interests = profile.traits.find((t) => t.questionId === 'A1');
  const pct = (p: number) => `${4 + p * 92}%`;

  return (
    <div data-no-translate
      className="bg-white mx-auto"
      style={{
        width: '297mm', height: '210mm', padding: '12mm 16mm', color: '#000', boxSizing: 'border-box',
        fontFamily: 'Georgia, "Times New Roman", "Noto Sans Devanagari", serif', fontSize: '10px',
        display: 'flex', flexDirection: 'column', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact',
      } as CSSProperties}
    >
      <div style={{ textAlign: 'center', borderBottom: '1.5px solid #000', paddingBottom: '4px' }}>
        <h1 style={{ fontSize: '14px', fontWeight: 700, margin: 0 }}>{(schoolSettings?.schoolName || 'School').toUpperCase()}</h1>
        <p style={{ fontSize: '10px', fontWeight: 700, margin: '2px 0 0' }}>
          व्यक्तित्व एवं विकास रिपोर्ट · Personality &amp; Growth Report
        </p>
        <p style={{ fontSize: '9px', margin: '2px 0 0' }}>
          {student.fullName.toUpperCase()} · Class {student.class}-{student.section}{student.rollNumber ? ` · Roll ${student.rollNumber}` : ''} · {profile.cycleLabel}
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '52% 48%', gap: '12px', marginTop: '8px', flex: 1, minHeight: 0 }}>
        {/* Left: narrative */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minHeight: 0 }}>
          <div style={{ border: RULE, padding: '6px' }}>
            <p style={label}>सारांश</p>
            <p style={{ fontSize: '8.6px', lineHeight: 1.4, whiteSpace: 'pre-line', margin: 0 }}>{profile.summary.hi}</p>
          </div>
          <div style={{ border: RULE, padding: '6px' }}>
            <p style={label}>Summary</p>
            <p style={{ fontSize: '7.4px', lineHeight: 1.35, whiteSpace: 'pre-line', margin: 0, color: '#222' }}>{profile.summary.en}</p>
          </div>
          {interests?.selected.length ? (
            <p style={{ fontSize: '8.5px', margin: 0 }}><b>रुचि / Interests:</b> {interests.selected.map((s) => `${s.hi} / ${s.en}`).join(', ')}</p>
          ) : null}
        </div>

        {/* Right: graphics */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minHeight: 0 }}>
          <div style={{ border: RULE, padding: '6px' }}>
            <p style={label}>स्वभाव एवं रुझान / Nature &amp; tendencies</p>
            {PERSONALITY_DOMAINS.map((d) => {
              const rows = spectrums.filter((t) => t.domain === d.id);
              if (!rows.length) return null;
              return (
                <div key={d.id}>
                  <p style={{ fontSize: '7px', fontWeight: 700, margin: '3px 0 0', textDecoration: 'underline' }}>{d.hi} / {d.en}</p>
                  {rows.map((t) => (
                    <div key={t.questionId} style={{ marginTop: '2px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '6.6px', lineHeight: 1.1 }}>
                        <span>{t.lowHi}</span><span style={{ textAlign: 'right' }}>{t.highHi}</span>
                      </div>
                      <div style={{ position: 'relative', height: '9px' }}>
                        <div style={{ position: 'absolute', left: '4%', right: '4%', top: '4px', height: '1px', background: '#000' }} />
                        {(t.earlier ?? []).map((e) => (
                          <span key={e.cycleKey} style={{ position: 'absolute', top: '1.5px', left: pct(e.position), width: '6px', height: '6px', marginLeft: '-3px', border: '1px solid #000', borderRadius: '50%', background: '#fff' }} />
                        ))}
                        <span style={{ position: 'absolute', top: '0.5px', left: pct(t.position!), width: '8px', height: '8px', marginLeft: '-4px', borderRadius: '50%', background: '#000' }} />
                      </div>
                      <p style={{ fontSize: '6.6px', margin: 0, color: '#333' }}>{fillName(t.hi, name)}</p>
                    </div>
                  ))}
                </div>
              );
            })}
            <p style={{ fontSize: '6px', margin: '4px 0 0', color: '#444' }}>● अभी / now &nbsp; ○ पिछले मूल्यांकन / earlier &nbsp;·&nbsp; गुणात्मक अवलोकन — कोई ग्रेड या रैंक नहीं / qualitative, no grade or rank</p>
          </div>

          <div style={{ display: 'flex', gap: '6px' }}>
            <div style={{ border: RULE, padding: '5px', flex: 1 }}>
              <p style={label}>उपस्थिति / Attendance</p>
              <p style={{ fontSize: '12px', fontWeight: 700, margin: 0 }}>{profile.attendance.percent != null ? `${profile.attendance.percent}%` : '—'}</p>
              <p style={{ fontSize: '6.8px', margin: 0 }}>{profile.attendance.presentDays}/{profile.attendance.totalDays} days</p>
            </div>
            <div style={{ border: RULE, padding: '5px', flex: 1 }}>
              <p style={label}>परीक्षा औसत / Exam average</p>
              <p style={{ fontSize: '12px', fontWeight: 700, margin: 0 }}>{profile.academics.averagePercent != null ? `${profile.academics.averagePercent}%` : '—'}</p>
              <p style={{ fontSize: '6.8px', margin: 0 }}>{profile.academics.trend === 'up' ? 'Improving' : profile.academics.trend === 'down' ? 'Slight dip' : profile.academics.trend === 'steady' ? 'Steady' : ''}</p>
            </div>
          </div>

          {profile.habits.length > 0 && (
            <div style={{ border: RULE, padding: '5px' }}>
              <p style={label}>किन आदतों को बढ़ावा दें / Habits to nurture</p>
              <ul style={{ margin: 0, paddingLeft: '11px', fontSize: '7.4px', lineHeight: 1.3 }}>
                {profile.habits.slice(0, 4).map((h) => <li key={h.hi}>{h.hi}</li>)}
              </ul>
            </div>
          )}
        </div>
      </div>

      <p style={{ textAlign: 'center', fontSize: '7px', marginTop: '6px', color: '#555' }}>
        Based on the class teacher&apos;s observation, attendance and exam results · Verified by SchoolOS AI
      </p>
    </div>
  );
}

/** The term report card plus, when the class teacher has submitted a personality survey,
 *  its Personality & Growth page. `printSecondPage` controls whether that page is rendered
 *  (preview on screen shows only the card; print and bulk print include it). */
export function TermReportCardWithPersonality({
  reportCard, template, student, schoolSettings, qrDataUri, hideWarnings = true, includePersonality = true,
}: {
  reportCard: TermReportCard; template: ReportCardTemplate; student: ReportCardStudentHeader & { _id?: string };
  schoolSettings?: SchoolSettings; qrDataUri?: string; hideWarnings?: boolean; includePersonality?: boolean;
}) {
  const studentId = reportCard.studentId;
  const { data: profile } = useQuery({
    queryKey: ['personality', 'profile', studentId],
    queryFn: () => personalityApi.getProfile(studentId),
    enabled: includePersonality && !!studentId,
    retry: false, // a non-class-teacher gets 403 — just print the card without the extra page
    staleTime: 60_000,
  });
  return (
    <>
      <div style={includePersonality && profile ? { breakAfter: 'page' } : undefined}>
        <TermReportCardDocument
          reportCard={reportCard} template={template} student={student}
          schoolSettings={schoolSettings} qrDataUri={qrDataUri} hideWarnings={hideWarnings}
        />
      </div>
      {includePersonality && profile && <PersonalitySheet profile={profile} student={student} schoolSettings={schoolSettings} />}
    </>
  );
}
