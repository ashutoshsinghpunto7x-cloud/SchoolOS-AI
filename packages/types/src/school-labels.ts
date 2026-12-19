// Everyday subjects and exams, so the screens parents open most never wait on the AI.
const COMMON_LABELS: Record<string, string> = {
  english: 'अंग्रेज़ी', hindi: 'हिंदी', sanskrit: 'संस्कृत', urdu: 'उर्दू',
  maths: 'गणित', math: 'गणित', mathematics: 'गणित',
  science: 'विज्ञान', physics: 'भौतिक विज्ञान', chemistry: 'रसायन विज्ञान', biology: 'जीव विज्ञान',
  'social science': 'सामाजिक विज्ञान', 'social studies': 'सामाजिक विज्ञान', sst: 'सामाजिक विज्ञान',
  history: 'इतिहास', geography: 'भूगोल', civics: 'नागरिक शास्त्र', economics: 'अर्थशास्त्र',
  evs: 'पर्यावरण', 'environmental studies': 'पर्यावरण', computer: 'कंप्यूटर', computers: 'कंप्यूटर', 'computer science': 'कंप्यूटर',
  gk: 'सामान्य ज्ञान', 'general knowledge': 'सामान्य ज्ञान', 'moral science': 'नैतिक शिक्षा', 'moral education': 'नैतिक शिक्षा',
  art: 'कला', drawing: 'ड्रॉइंग', 'art & craft': 'कला और शिल्प', music: 'संगीत', dance: 'नृत्य',
  games: 'खेल', sports: 'खेल', 'physical education': 'शारीरिक शिक्षा',
  'half yearly': 'अर्धवार्षिक', 'half yearly examination': 'अर्धवार्षिक परीक्षा', 'half yearly exam': 'अर्धवार्षिक परीक्षा',
  annual: 'वार्षिक', 'annual examination': 'वार्षिक परीक्षा', 'annual exam': 'वार्षिक परीक्षा', 'final exam': 'वार्षिक परीक्षा',
  'unit test': 'यूनिट टेस्ट', 'pre board': 'प्री-बोर्ड',
};

/** "Unit Test 2" is "unit test" plus a number, so one entry covers every number. */
export function hindiSchoolLabel(label: string): string | undefined {
  const [, words, number] = /^(.*?)[\s-]*(\d*)$/.exec(label.toLowerCase().replace(/[-\s]+/g, ' ').trim())!;
  const hindi = COMMON_LABELS[words];
  return hindi && (number ? `${hindi} ${number}` : hindi);
}
