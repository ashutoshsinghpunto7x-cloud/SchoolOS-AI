import {
  personalityQuestionById,
  type PersonalityBand,
  type PersonalityProfile,
  type PersonalityTrait,
} from '@schoolos/types';

interface SummaryInput {
  firstName: string;
  band: PersonalityBand;
  cycleLabel: string;
  traits: PersonalityTrait[];
  attendance: PersonalityProfile['attendance'];
  academics: PersonalityProfile['academics'];
}

const fill = (text: string, n: string) => text.replace(/\{n\}/g, n);

/** How far an answer sits from the middle — extremes make the more telling lines. */
function distinctiveness(t: PersonalityTrait): number {
  if (t.kind === 'spectrum' && t.position != null) return Math.abs(t.position - 0.5);
  return 0.3; // choices carry no order, so they rank in the middle
}

/**
 * Builds the narrative for the Personality & Growth report from three sources —
 * the class teacher's survey, attendance and exam results. It is descriptive
 * only: no grade, no ranking, and no answer is ever called good or bad.
 */
export function composePersonalitySummary(input: SummaryInput): {
  summary: { hi: string; en: string };
  habits: { hi: string; en: string }[];
} {
  const { firstName: n, cycleLabel, traits, attendance, academics } = input;
  const hi: string[] = [];
  const en: string[] = [];

  hi.push(`${n} का ${cycleLabel} का समग्र चित्र। यह मूल्यांकन गुणात्मक है — कोई भी स्वभाव अच्छा या बुरा नहीं होता; शांत बच्चा भी उतना ही खास है जितना सक्रिय बच्चा।`);
  en.push(`${n}'s overall picture for ${cycleLabel}. This is a qualitative observation — no nature is good or bad; a quiet child is as special as an active one.`);

  // ── Nature, social, emotional, learning style: the most telling lines ──
  const describing = traits
    .filter((t) => ['nature', 'social', 'emotional', 'learning', 'character'].includes(t.domain) && t.kind !== 'multi')
    .sort((a, b) => distinctiveness(b) - distinctiveness(a));
  const picked: PersonalityTrait[] = [];
  const seenDomains = new Set<string>();
  for (const t of describing) { // prefer a spread across domains first
    if (picked.length >= 4) break;
    if (!seenDomains.has(t.domain)) { picked.push(t); seenDomains.add(t.domain); }
  }
  for (const t of describing) {
    if (picked.length >= 4) break;
    if (!picked.includes(t)) picked.push(t);
  }
  if (picked.length) {
    hi.push(`शिक्षक के अवलोकन में:\n${picked.map((t) => `• ${fill(t.hi, n)} — ${t.selected.map((s) => s.hi).join(', ')}`).join('\n')}`);
    en.push(`From the teacher's observation:\n${picked.map((t) => `• ${fill(t.en, n)} — ${t.selected.map((s) => s.en).join(', ')}`).join('\n')}`);
  }

  // ── Interests & co-curricular ──
  const interests = traits.find((t) => t.questionId === 'A1');
  if (interests?.selected.length) {
    hi.push(`रुचि के क्षेत्र: ${interests.selected.map((s) => s.hi).join(', ')}।`);
    en.push(`Interests: ${interests.selected.map((s) => s.en).join(', ')}.`);
  }
  const participation = traits.find((t) => t.questionId === 'A2');
  if (participation?.selected.length) {
    hi.push(`गतिविधियों में भागीदारी: ${participation.selected[0].hi}।`);
    en.push(`Participation in activities: ${participation.selected[0].en}.`);
  }

  // ── Food habits (smaller classes) ──
  const food = traits.filter((t) => t.domain === 'food' && t.kind !== 'multi').slice(0, 3);
  if (food.length) {
    hi.push(`खान-पान:\n${food.map((t) => `• ${fill(t.hi, n)} — ${t.selected[0].hi}`).join('\n')}`);
    en.push(`Food habits:\n${food.map((t) => `• ${fill(t.en, n)} — ${t.selected[0].en}`).join('\n')}`);
  }

  // ── Attendance ──
  const a = attendance.percent;
  if (a != null) {
    const base = `${attendance.sinceLabel} से अब तक उपस्थिति ${a}% रही`;
    const baseEn = `Attendance since ${attendance.sinceLabel} has been ${a}%`;
    if (a >= 90) { hi.push(`${base} — नियमित उपस्थिति सीखने की निरंतरता में मदद करती है।`); en.push(`${baseEn} — regular attendance keeps learning continuous.`); }
    else if (a >= 75) { hi.push(`${base}; नियमितता थोड़ी और बढ़ाई जा सकती है।`); en.push(`${baseEn}; regularity can be improved a little.`); }
    else { hi.push(`${base}; घर और स्कूल मिलकर नियमित आने पर ध्यान दें।`); en.push(`${baseEn}; home and school can work together on regular attendance.`); }
  }

  // ── Exam results ──
  if (academics.averagePercent != null) {
    const trendHi = academics.trend === 'up' ? 'पिछली परीक्षा की तुलना में सुधार दिख रहा है'
      : academics.trend === 'down' ? 'पिछली परीक्षा की तुलना में थोड़ी गिरावट है, थोड़े अभ्यास से संभल सकती है'
      : academics.trend === 'steady' ? 'प्रदर्शन स्थिर बना हुआ है' : '';
    const trendEn = academics.trend === 'up' ? 'showing improvement over the previous exam'
      : academics.trend === 'down' ? 'a slight dip from the previous exam that some practice can recover'
      : academics.trend === 'steady' ? 'performance is holding steady' : '';
    hi.push(`परीक्षा परिणामों का औसत ${academics.averagePercent}% है${trendHi ? ` — ${trendHi}` : ''}।`);
    en.push(`Exam results average ${academics.averagePercent}%${trendEn ? ` — ${trendEn}` : ''}.`);
  }

  // ── Where the three sources meet ──
  const attention = traits.find((t) => t.questionId === 'L2');
  if (attention?.position != null && attention.position <= 0.25 && academics.trend === 'down') {
    hi.push('ध्यान टिकाने की चुनौती और परीक्षा प्रदर्शन साथ-साथ देखे जाएँ — छोटे-छोटे अध्ययन-सत्र मदद करेंगे।');
    en.push('Attention span and exam results are worth looking at together — short study sessions will help.');
  }
  if (a != null && a < 75 && academics.trend === 'down') {
    hi.push('कम उपस्थिति का असर अंकों पर दिख सकता है।');
    en.push('Lower attendance may be showing up in the marks.');
  }
  if (interests?.selected.length && academics.trend === 'up') {
    hi.push('रुचि की गतिविधियों के साथ पढ़ाई में भी सकारात्मक गति दिख रही है — दोनों को साथ बढ़ावा दें।');
    en.push('Interest activities and studies are both moving positively — keep nurturing both together.');
  }

  // ── Habits to nurture: the tips attached to the options actually chosen ──
  const habits: { hi: string; en: string }[] = [];
  for (const t of traits) {
    const q = personalityQuestionById(t.questionId);
    if (!q) continue;
    for (const s of t.selected) {
      const opt = q.options.find((o) => o.id === s.id);
      if (opt?.tipHi && opt.tipEn && !habits.some((h) => h.hi === opt.tipHi)) habits.push({ hi: opt.tipHi, en: opt.tipEn });
    }
  }

  return { summary: { hi: hi.join('\n\n'), en: en.join('\n\n') }, habits: habits.slice(0, 6) };
}
