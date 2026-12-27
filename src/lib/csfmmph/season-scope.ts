type SeasonScope = { status?: string | null };

/**
 * L'onze de la saison réunit les championnats dont la saison courante a démarré.
 * Une édition archivée reste comptée tant qu'aucune saison plus récente ne l'a
 * remplacée : après la clôture du Week-end Challenge, ses matchs sont définitifs
 * et doivent compter, comme ceux d'une saison `completed`.
 */
export function seasonCountsForXi(season: SeasonScope | null, latestSeasonId: string | null, currentSeasonId: string | null) {
  if (!season?.status) return false;
  if (season.status === 'archived') return Boolean(currentSeasonId && currentSeasonId === latestSeasonId);
  return ['scheduled', 'running', 'ready_to_close', 'suspended', 'completed'].includes(season.status);
}
