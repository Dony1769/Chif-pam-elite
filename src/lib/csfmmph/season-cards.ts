import { playerKey, type LineupCandidate } from './lineup';
import type { RankMove } from './rating-moves';
import type { LineupSlot } from './championship-view';
import { preferredRole } from './ratings';
import { CSF_BUCKETS, csfPublicUrl } from './storage';

/**
 * Données des deux images de la saison : l'onze officiel (tous les championnats
 * réunis) et le classement des vingt meilleures notes. Rendues par `next/og`.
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
  /** Places gagnées (positif) ou perdues depuis le dernier résultat validé. */
  move: number | null;
  /** false : aucune référence de classement, la colonne reste vide. */
  moveTracked: boolean;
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

export function topPlayersCardRows(
  candidates: LineupCandidate[],
  limit = TOP_PLAYERS_LIMIT,
  moves?: Map<string, RankMove>,
): TopPlayersCardRow[] {
  return [...candidates]
    .sort((left, right) => right.summary.average - left.summary.average
      || right.summary.matches - left.summary.matches
      || left.name.localeCompare(right.name, 'fr'))
    .slice(0, limit)
    .map((candidate, index) => {
      const move = moves?.get(playerKey(candidate)) ?? null;
      return {
        rank: index + 1,
        name: candidate.name,
        club: candidate.clubName,
        rating: Number(candidate.summary.average.toFixed(2)),
        matches: candidate.summary.matches,
        role: preferredRole(candidate.summary),
        move: move?.delta ?? null,
        moveTracked: Boolean(moves),
      };
    });
}

/** Codes de poste courts, comme sur les composés d'avant-match. */
const ROLE_CODES: Record<string, string> = {
  Gardien: 'GB',
  Défenseur: 'DC',
  Milieu: 'MC',
  Attaquant: 'AC',
  'Latéral gauche': 'DG',
  'Défenseur central': 'DC',
  'Latéral droit': 'DD',
  'Milieu gauche': 'MG',
  'Milieu axial': 'MC',
  'Milieu droit': 'MD',
  'Ailier gauche': 'AG',
  'Avant-centre': 'AC',
  'Ailier droit': 'AD',
};

export function roleCode(label: string): string {
  return ROLE_CODES[label] ?? label.slice(0, 2).toUpperCase();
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
