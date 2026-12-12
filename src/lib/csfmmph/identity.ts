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

export type CompetitionIdentity = {
  country: string | null;
  region: string;
  tagline: string;
};

const IDENTITIES: Record<CompetitionAccent, CompetitionIdentity> = {
  champions: { country: 'Europe', region: 'Compétition continentale', tagline: 'Le sommet des champions CSFMMPH.' },
  premier: { country: 'Angleterre', region: 'Championnat national', tagline: 'L’exigence du jeu anglais.' },
  liga: { country: 'Espagne', region: 'Championnat national', tagline: 'La technicité au pouvoir.' },
  seriea: { country: 'Italie', region: 'Championnat national', tagline: 'La science du résultat.' },
  bundesliga: { country: 'Allemagne', region: 'Championnat national', tagline: 'L’intensité allemande.' },
  ligue1: { country: 'France', region: 'Championnat national', tagline: 'Le laboratoire des talents.' },
  gold: { country: null, region: 'Compétition officielle', tagline: 'Une compétition de la CSFMMPH.' },
};

export function competitionIdentity(input: { slug?: string | null; name?: string | null }): CompetitionIdentity {
  return IDENTITIES[competitionAccent(input)];
}

/** Code affiché sur l'écusson quand aucun logo n'est disponible. */
export function competitionCrestCode(name: string, shortName?: string | null): string {
  const source = (shortName?.trim() || name).replace(/CSFMMPH/gi, '').replace(/[—–-]/g, ' ').trim();
  const words = source.split(/\s+/).filter((word) => word.length > 1);
  if (words.length >= 2) return words.slice(0, 3).map((word) => word[0]).join('').toUpperCase();
  const single = (words[0] ?? source).replace(/[^\p{L}\p{N}]/gu, '');
  return (single.slice(0, 3) || 'CSF').toUpperCase();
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
