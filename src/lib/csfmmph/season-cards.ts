import type { LineupCandidate } from './lineup';
import type { LineupSlot } from './championship-view';
import { preferredRole } from './ratings';
import { CSF_BUCKETS, csfPublicUrl } from './storage';

/**
 * Données des deux images de la saison : le onze des cinq ligues réunies et le
 * classement des vingt meilleures notes. Rendues en PNG par `next/og`.
 */
export const SEASON_XI_CARD_SIZE = { width: 1080, height: 1350 };
export const TOP_PLAYERS_CARD_SIZE = { width: 1080, height: 1350 };

export const TOP_PLAYERS_LIMIT = 20;

export type XiCardRow = {
  slotId: string;
  role: LineupSlot['role'];
  label: string;
  name: string | null;
  club: string | null;
  rating: number | null;
  /** Écusson du club, en URL absolue : l'image est rendue hors du navigateur. */
  logoUrl: string | null;
};

export type TopPlayersCardRow = {
  rank: number;
  name: string;
  club: string | null;
  rating: number;
  matches: number;
  role: 'GK' | 'DEF' | 'MID' | 'ATT';
};

export function xiCardRows(slots: LineupSlot[]): XiCardRow[] {
  return slots.map((slot) => ({
    slotId: slot.id,
    role: slot.role,
    label: slot.label,
    name: slot.player?.name ?? null,
    club: slot.player?.clubName ?? null,
    rating: slot.player?.rating ?? null,
    logoUrl: csfPublicUrl(CSF_BUCKETS.participationLogos, slot.player?.logoPath ?? null),
  }));
}

export function xiCardFilled(rows: XiCardRow[]): number {
  return rows.filter((row) => row.name).length;
}

export function topPlayersCardRows(candidates: LineupCandidate[], limit = TOP_PLAYERS_LIMIT): TopPlayersCardRow[] {
  return candidates.slice(0, limit).map((candidate, index) => ({
    rank: index + 1,
    name: candidate.name,
    club: candidate.clubName,
    rating: Number(candidate.summary.average.toFixed(2)),
    matches: candidate.summary.matches,
    role: preferredRole(candidate.summary),
  }));
}

/**
 * Longueur relative des barres du classement : la meilleure note touche le bout
 * de la piste, la dernière garde 26 % pour rester lisible. Sans échelle, deux
 * notes séparées de 0,05 donneraient des barres indiscernables.
 */
export function ratingBarPercents(rows: TopPlayersCardRow[]): number[] {
  if (rows.length === 0) return [];
  const values = rows.map((row) => row.rating);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min;
  return values.map((value) => (
    span === 0 ? 100 : Math.round(26 + (74 * (value - min)) / span)
  ));
}

export function seasonXiCardPath(version?: number) {
  return version ? `/api/csfmmph/season-xi-card?v=${version}` : '/api/csfmmph/season-xi-card';
}

export function topPlayersCardPath(version?: number) {
  return version ? `/api/csfmmph/top-players-card?v=${version}` : '/api/csfmmph/top-players-card';
}

export function seasonXiCardFilename(season?: string | null) {
  const slug = (season ?? 'saison').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
  return `csfmmph-onze-${slug}.png`;
}

export function topPlayersCardFilename() {
  return 'csfmmph-top-20.png';
}
