export type CompetitionAccent = 'champions' | 'premier' | 'liga' | 'seriea' | 'bundesliga' | 'ligue1' | 'gold';

const RULES: Array<{ accent: CompetitionAccent; test: RegExp }> = [
  { accent: 'champions', test: /champions|europe/i },
  { accent: 'premier', test: /premier|england|angleterre/i },
  { accent: 'liga', test: /liga|espagne|spain/i },
  { accent: 'seriea', test: /serie\s*a|italie|italy/i },
  { accent: 'bundesliga', test: /bundesliga|allemagne|germany/i },
  { accent: 'ligue1', test: /ligue\s*1|france/i },
];

export function competitionAccent(input: { slug?: string | null; name?: string | null }): CompetitionAccent {
  const haystack = `${input.slug ?? ''} ${input.name ?? ''}`;
  return RULES.find((rule) => rule.test.test(haystack))?.accent ?? 'gold';
}

export function accentStyle(accent: CompetitionAccent) {
  return { 'data-accent': accent } as Record<string, string>;
}
