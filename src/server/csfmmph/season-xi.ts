import { cache } from 'react';
import {
  buildBench,
  buildCombinedXi,
  lineupCandidates,
  playerKey,
  type LineupCandidate,
} from '@/lib/csfmmph/lineup';
import type { ChampionshipMatch, LineupSlot } from '@/lib/csfmmph/championship-view';
import { computeRatingMoves, type RatingMoves } from '@/lib/csfmmph/rating-moves';
import { rankingWeight } from '@/lib/csfmmph/ranking-scope';
import { seasonCountsForXi } from '@/lib/csfmmph/season-scope';
import { loadChampionshipPage, pickSeason, sortSeasons } from './championship';
import { listChampionships, listSeasons } from './data';

/** Seuil d'entrée dans l'onze de la saison. */
export const SEASON_XI_MIN_RATING = 6;

export type SeasonXiBlock = {
  slug: string;
  name: string;
  seasonLabel: string | null;
  /** Poids du championnat dans la note de saison : 1 pour les ligues et la LdC. */
  weight: number;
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
 * L'onze de la saison et les meilleures notes, tous les championnats réunis.
 * Partagé par la page et par l'image de partage : les deux ne peuvent pas
 * diverger.
 *
 * Tout championnat dont la saison est lancée compte — les cinq ligues, la Ligue
 * des Champions, les coupes et les sélections —, chacun avec son poids
 * (`rankingWeight`). Le barrage reste exclu : il distribue des places, il ne
 * fait pas une saison.
 */
export const loadSeasonXi = cache(async function loadSeasonXi(): Promise<SeasonXiData> {
  const [championships, seasons] = await Promise.all([listChampionships(), listSeasons()]);

  const opened = championships
    .map((championship) => {
      const own = sortSeasons(seasons.filter((season) => season.championship_id === championship.id));
      const current = pickSeason(own);
      return {
        championship,
        weight: rankingWeight(championship),
        status: current?.status ?? '',
        currentSeasonId: current?.id ?? null,
        latestSeasonId: own[0]?.id ?? null,
      };
    })
    .filter(({ weight, status, currentSeasonId, latestSeasonId }) => (
      weight > 0 && seasonCountsForXi({ status }, latestSeasonId, currentSeasonId)
    ));

  // En parallèle : chaque championnat coûte une vingtaine de requêtes, et la
  // page dépassait le temps limite de la fonction quand ils s'enchaînaient.
  const loaded = await Promise.all(
    opened.map(async ({ championship, weight }) => ({
      championship,
      weight,
      data: await loadChampionshipPage(championship.slug),
    })),
  );

  // Une saison `completed` compte : ses matchs sont définitifs. Seule une
  // édition archivée, remplacée par la suivante, est écartée.
  const blocks: SeasonXiBlock[] = loaded.flatMap(({ championship, weight, data }) => (
    data && data.season
      ? [{
        slug: championship.slug,
        name: championship.name,
        seasonLabel: data.season.label ?? null,
        weight,
        matches: data.matches.map((match) => ({ ...match, weight })),
      }]
      : []
  ));

  const matches = blocks.flatMap((block) => block.matches);
  const candidates = lineupCandidates(matches);
  // Deux temps : le onze de chaque championnat, puis la comparaison ligne par
  // ligne. Un player absent de l'onze de son championnat n'entre pas dans
  // l'onze de la saison, même si sa note dépasse un titulaire d'un autre.
  // La note de saison fait foi : `candidates` porte la fiche fusionnée de chaque
  // membre, tous championnats confondus. Le onze de chaque championnat sert de
  // porte d'entrée, pas de barème.
  const slots = buildCombinedXi(
    blocks.map((block) => lineupCandidates(block.matches)),
    { minRating: SEASON_XI_MIN_RATING, overall: candidates },
  );
  return {
    blocks,
    candidates,
    slots,
    bench: buildBench(candidates, {
      minRating: SEASON_XI_MIN_RATING,
      used: slots.flatMap((slot) => (slot.player ? [playerKey(slot.player)] : [])),
    }),
    moves: computeRatingMoves(matches),
  };
});
