import type { CsfChampionship } from './types';

const ACTIVE_SEASON_STATUSES = ['draft', 'registration', 'scheduled', 'running', 'ready_to_close'];

export const CHAMPIONSHIP_STATUS_LABELS: Record<string, string> = {
  draft: 'Préparation',
  registration: 'Inscriptions',
  registration_open: 'Inscriptions ouvertes',
  scheduled: 'En attente',
  running: 'En cours',
  ready_to_close: 'Prête à clôturer',
  completed: 'Clôturé',
  archived: 'Archivé',
  suspended: 'Suspendu',
  upcoming: 'À venir',
};

export function championshipStatusLabel(status: string): string {
  return CHAMPIONSHIP_STATUS_LABELS[status] ?? 'Compétition officielle';
}

type SeasonStatusRow = {
  championship_id: string;
  status: string;
  created_at: string;
};

/** Saison la plus récente encore ouverte d'un championnat. */
export function activeSeasonOf<T extends SeasonStatusRow>(
  championshipId: string,
  seasons: T[],
): T | null {
  return seasons
    .filter((season) => season.championship_id === championshipId
      && ACTIVE_SEASON_STATUSES.includes(season.status))
    .sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime())[0] ?? null;
}

/**
 * Le championnat porte souvent `upcoming` alors qu'une édition est déjà ouverte :
 * c'est le statut de la saison qui fait foi pour l'affichage.
 */
export function displayChampionshipStatus(
  championship: Pick<CsfChampionship, 'id' | 'status'>,
  seasons: SeasonStatusRow[],
): string {
  return activeSeasonOf(championship.id, seasons)?.status ?? championship.status;
}
