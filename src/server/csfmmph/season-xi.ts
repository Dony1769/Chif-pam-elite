import { cache } from 'react';
import { buildBench, buildCombinedXi, lineupCandidates, type LineupCandidate } from '@/lib/csfmmph/lineup';
import type { ChampionshipMatch, LineupSlot } from '@/lib/csfmmph/championship-view';
import { isMainChampionship } from '@/lib/csfmmph/cycle';
import { computeRatingMoves, type RatingMoves } from '@/lib/csfmmph/rating-moves';
import { loadChampionshipPage } from './championship';
import { listChampionships } from './data';

/** Seuil d'entrée dans le onze des cinq ligues réunies. */
export const SEASON_XI_MIN_RATING = 6;

export type SeasonXiBlock = {
  slug: string;
  name: string;
  seasonLabel: string | null;
  matches: ChampionshipMatch[];
};

export type SeasonXiData = {
  blocks: SeasonXiBlock[];
  candidates: LineupCandidate[];
  slots: LineupSlot[];
  /** Les cinq remplaçants, choisis après le onze. */
  bench: LineupSlot[];
  /** Mouvements depuis le dernier résultat validé, alignés sur `candidates`. */
  moves: RatingMoves;
};

/**
 * Le onze de la saison et les meilleures notes, toutes ligues principales
 * réunies. Partagé par la page et par l'image de partage : les deux ne peuvent
 * pas diverger.
 */
export const loadSeasonXi = cache(async function loadSeasonXi(): Promise<SeasonXiData> {
  const championships = await listChampionships();
  // `isMainChampionship` écarte la Ligue des Champions et le barrage : le onze
  // réunit les cinq ligues, pas les six compétitions `category = 'main'`.
  const leagues = championships.filter(
    (championship) => championship.category === 'main' && isMainChampionship(championship),
  );

  // En parallèle : cinq championnats chargés en série dépassaient le temps
  // limite de la fonction, ce qui servait une page d'incident.
  const loaded = await Promise.all(
    leagues.map(async (league) => ({ league, data: await loadChampionshipPage(league.slug) })),
  );

  const blocks: SeasonXiBlock[] = loaded.flatMap(({ league, data }) => (
    data && data.season
      ? [{
        slug: league.slug,
        name: league.name,
        seasonLabel: data.season.label ?? null,
        matches: data.matches,
      }]
      : []
  ));

  const matches = blocks.flatMap((block) => block.matches);
  const candidates = lineupCandidates(matches);
  // Deux temps : le onze de chaque ligue, puis la comparaison ligne par ligne
  // entre ligues. Un joueur absent du onze de sa ligue n'entre pas dans le onze
  // des cinq ligues, même si sa note dépasse un titulaire d'une autre ligue.
  const slots = buildCombinedXi(
    blocks.map((block) => lineupCandidates(block.matches)),
    { minRating: SEASON_XI_MIN_RATING },
  );
  return {
    blocks,
    candidates,
    slots,
    bench: buildBench(candidates, {
      minRating: SEASON_XI_MIN_RATING,
      used: slots.flatMap((slot) => (slot.player ? [slot.player.participationId] : [])),
    }),
    moves: computeRatingMoves(matches),
  };
});
