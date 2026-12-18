import type { StandingRowView } from './championship-view';
import { CSF_BUCKETS, csfPublicUrl } from './storage';

/**
 * Carte de partage du classement complet, rendue en PNG par `next/og`
 * (voir `components/csfmmph/StandingsCard`). La hauteur suit l'effectif :
 * un championnat à 24 joueurs ne doit pas être coupé.
 */
export const STANDINGS_CARD_WIDTH = 1080;
export const STANDINGS_ROW_HEIGHT = 62;
const HEAD_HEIGHT = 452;
const FOOT_HEIGHT = 118;

export type StandingsCardZone = 'champion' | 'direct' | 'playoff' | null;

export type StandingsCardRow = {
  id: string;
  position: number;
  name: string;
  club: string | null;
  logo: string | null;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  diff: string;
  points: number;
  zone: StandingsCardZone;
};

export function standingsCardRows(rows: StandingRowView[]): StandingsCardRow[] {
  return rows.map((row) => ({
    id: row.participation_id,
    position: row.position,
    name: row.display_name || row.nickname,
    club: row.club_name ?? null,
    logo: csfPublicUrl(CSF_BUCKETS.participationLogos, row.logo_path),
    played: row.played,
    wins: row.wins,
    draws: row.draws,
    losses: row.losses,
    goalsFor: row.goals_for,
    goalsAgainst: row.goals_against,
    diff: row.goal_diff > 0 ? `+${row.goal_diff}` : String(row.goal_diff),
    points: row.points,
    zone: (row.zones.find((zone) => zone.type !== 'other')?.type ?? null) as StandingsCardZone,
  }));
}

/** « Qualification · Ligue des Champions » se lit « Ligue des Champions » sur la carte. */
export function standingsCardZoneLabel(label: string): string {
  const short = label.replace(/^Qualification\s*·\s*/i, '').trim();
  return short.length > 0 ? short : label;
}

export function standingsCardHeight(rowCount: number): number {
  return HEAD_HEIGHT + rowCount * STANDINGS_ROW_HEIGHT + FOOT_HEIGHT;
}

/** Nombre de journées réellement jouées : le maximum de matchs joués dans le tableau. */
export function standingsCardSummary(rows: StandingsCardRow[]) {
  const matchdays = rows.reduce((max, row) => Math.max(max, row.played), 0);
  return { players: rows.length, matchdays };
}

export function standingsCardPath(params: { slug: string; seasonId: string; version?: number }) {
  const search = new URLSearchParams({ slug: params.slug, season: params.seasonId });
  if (params.version) search.set('v', String(params.version));
  return `/api/csfmmph/standings-card?${search.toString()}`;
}

export function standingsCardFilename(params: { slug: string; seasonLabel?: string | null }) {
  const season = (params.seasonLabel ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `csfmmph-${params.slug}${season ? `-${season}` : ''}-classement.png`;
}
