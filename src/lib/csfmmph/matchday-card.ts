import type { ChampionshipMatch } from './championship-view';
import type { CompetitionAccent } from './identity';
import { CSF_BUCKETS, csfPublicUrl } from './storage';

/**
 * Carte de partage d'une journée : les scores du moment, matchs ouverts
 * compris. Rendue en PNG par `next/og` (voir `components/csfmmph/MatchdayCard`).
 */
export const MATCHDAY_CARD_SIZE = { width: 1080, height: 1350 };

export const CARD_PALETTE: Record<CompetitionAccent, { accent: string; ink: string; glow: string }> = {
  champions: { accent: '#8f74ff', ink: '#e7e0ff', glow: 'rgba(143, 116, 255, 0.32)' },
  premier: { accent: '#2fd6a5', ink: '#d6fff2', glow: 'rgba(47, 214, 165, 0.3)' },
  liga: { accent: '#ff9f45', ink: '#ffe6c9', glow: 'rgba(255, 159, 69, 0.3)' },
  seriea: { accent: '#ff6b7f', ink: '#ffd9df', glow: 'rgba(255, 107, 127, 0.3)' },
  bundesliga: { accent: '#59b6ff', ink: '#d8ecff', glow: 'rgba(89, 182, 255, 0.3)' },
  ligue1: { accent: '#b9e34d', ink: '#eaf8c4', glow: 'rgba(185, 227, 77, 0.28)' },
  gold: { accent: '#d8b45a', ink: '#f6e7bd', glow: 'rgba(216, 180, 90, 0.28)' },
};

export type MatchdayCardRow = {
  id: string;
  home: string;
  away: string;
  homeClub: string | null;
  awayClub: string | null;
  homeLogo: string | null;
  awayLogo: string | null;
  homeScore: string;
  awayScore: string;
  status: string;
  tone: 'played' | 'live' | 'pending';
  homeWon: boolean;
  awayWon: boolean;
  kickoff: string | null;
};

const STATUS_LABELS: Record<string, string> = {
  scheduled: 'À venir',
  pending: 'À venir',
  postponed: 'Reporté',
  live: 'En cours',
  submitted: 'À valider',
  validated: 'Terminé',
  disputed: 'Contesté',
  forfeit: 'Forfait',
  cancelled: 'Annulé',
};

function tone(status: string): MatchdayCardRow['tone'] {
  if (status === 'validated' || status === 'forfeit') return 'played';
  if (status === 'live' || status === 'submitted' || status === 'disputed') return 'live';
  return 'pending';
}

const KICKOFF = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function kickoff(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return KICKOFF.format(date).replace(',', ' ·');
}

/** Lignes de la carte, dans l'ordre des journées du calendrier. */
export function matchdayCardRows(matches: ChampionshipMatch[]): MatchdayCardRow[] {
  return matches.map((match) => {
    const homeScore = match.homeScore;
    const awayScore = match.awayScore;
    const scored = homeScore !== null && awayScore !== null;
    return {
      id: match.id,
      home: match.home?.name ?? 'À déterminer',
      away: match.away?.name ?? 'À déterminer',
      homeClub: match.home?.clubName ?? null,
      awayClub: match.away?.clubName ?? null,
      homeLogo: csfPublicUrl(CSF_BUCKETS.participationLogos, match.home?.logoPath),
      awayLogo: csfPublicUrl(CSF_BUCKETS.participationLogos, match.away?.logoPath),
      homeScore: scored ? String(homeScore) : '–',
      awayScore: scored ? String(awayScore) : '–',
      status: STATUS_LABELS[match.status] ?? match.status,
      tone: tone(match.status),
      homeWon: scored && (homeScore as number) > (awayScore as number),
      awayWon: scored && (awayScore as number) > (homeScore as number),
      kickoff: kickoff(match.scheduledAt),
    };
  });
}

/**
 * Densité d'une carte de journée. Une journée de Ligue des Champions compte
 * douze matchs : les tailles descendent par palier pour que tout tienne au-dessus
 * du pied de carte, sans jamais rogner une rencontre.
 */
export type MatchdayCardDensity = {
  title: number;
  pad: number;
  crest: number;
  name: number;
  club: number;
  score: number;
  listGap: number;
  status: number;
  vs: number;
  radius: number;
};

export const MATCHDAY_CARD_DENSITIES: MatchdayCardDensity[] = [
  { title: 92, pad: 16, crest: 46, name: 26, club: 15, score: 33, listGap: 18, status: 14, vs: 19, radius: 22 },
  { title: 80, pad: 12, crest: 38, name: 22, club: 13, score: 28, listGap: 12, status: 13, vs: 17, radius: 18 },
  { title: 70, pad: 10, crest: 34, name: 20, club: 12, score: 24, listGap: 8, status: 12, vs: 16, radius: 16 },
  { title: 58, pad: 6, crest: 26, name: 16, club: 11, score: 22, listGap: 5, status: 11, vs: 14, radius: 14 },
];

export function matchdayCardDensity(count: number): MatchdayCardDensity {
  if (count > 12) return MATCHDAY_CARD_DENSITIES[3];
  if (count > 8) return MATCHDAY_CARD_DENSITIES[2];
  if (count > 6) return MATCHDAY_CARD_DENSITIES[1];
  return MATCHDAY_CARD_DENSITIES[0];
}

/** Hauteur d'une ligne, marges comprises. */
export function matchdayCardListHeight(count: number, density: MatchdayCardDensity) {
  if (count < 1) return 0;
  const line = Math.max(density.crest, density.name + density.club + 3) + density.pad * 2;
  return count * line + (count - 1) * density.listGap;
}

/** Place laissée à la liste entre l'en-tête, le titre et le pied de carte. */
export function matchdayCardListBudget(density: MatchdayCardDensity) {
  const chrome = 62 + 54 + 56 + (42 + Math.round(density.title * 1.02) + 14 + 23) + 34 + 28 + 88;
  return MATCHDAY_CARD_SIZE.height - chrome;
}

export function matchdayCardTitle(matchday: number, label?: string | null) {
  const value = label?.trim();
  return value && value.length > 0 ? value : `Journée ${matchday}`;
}

export function matchdayCardSummary(rows: MatchdayCardRow[]) {
  const played = rows.filter((row) => row.tone === 'played').length;
  const live = rows.filter((row) => row.tone === 'live').length;
  const goals = rows.reduce((total, row) => {
    const home = Number(row.homeScore);
    const away = Number(row.awayScore);
    return total + (Number.isFinite(home) ? home : 0) + (Number.isFinite(away) ? away : 0);
  }, 0);
  return { played, live, pending: rows.length - played - live, goals };
}

export function matchdayCardPath(params: { slug: string; seasonId: string; matchday: number; version?: number }) {
  const search = new URLSearchParams({
    slug: params.slug,
    season: params.seasonId,
    matchday: String(params.matchday),
  });
  if (params.version) search.set('v', String(params.version));
  return `/api/csfmmph/matchday-card?${search.toString()}`;
}

export function matchdayCardFilename(params: { slug: string; matchday: number }) {
  return `csfmmph-${params.slug}-j${params.matchday}.png`;
}
