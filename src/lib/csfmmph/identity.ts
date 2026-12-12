export type CompetitionAccent = 'champions' | 'premier' | 'liga' | 'seriea' | 'bundesliga' | 'ligue1' | 'gold';

const RULES: Array<{ accent: CompetitionAccent; test: RegExp }> = [
  { accent: 'champions', test: /champions|europe/i },
  // Bundesliga avant Liga : « Bunde|sliga » contient « liga ».
  { accent: 'bundesliga', test: /bundesliga|allemagne|germany/i },
  { accent: 'premier', test: /premier|england|angleterre/i },
  { accent: 'liga', test: /\bliga\b|espagne|spain/i },
  { accent: 'seriea', test: /\bserie\s*a\b|italie|italy/i },
  { accent: 'ligue1', test: /ligue\s*1|france/i },
];

export function competitionAccent(input: { slug?: string | null; name?: string | null }): CompetitionAccent {
  const haystack = `${input.slug ?? ''} ${input.name ?? ''}`;
  return RULES.find((rule) => rule.test.test(haystack))?.accent ?? 'gold';
}

export function accentStyle(accent: CompetitionAccent) {
  return { 'data-accent': accent } as Record<string, string>;
}

/** Libellé court pour les cartes repliées du deck (jamais tronqué par le CSS). */
export function competitionShortLabel(name: string, shortName?: string | null) {
  const source = shortName?.trim() || name;
  const cleaned = source
    .replace(/CSFMMPH/gi, '')
    .replace(/[—–-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return name.slice(0, 14);
  return cleaned.length > 18 ? `${cleaned.slice(0, 17).trimEnd()}…` : cleaned;
}
