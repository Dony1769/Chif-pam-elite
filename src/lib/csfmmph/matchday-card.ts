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
