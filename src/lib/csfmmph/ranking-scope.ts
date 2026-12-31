import { isBarrage, isChampionsLeague, isMainChampionship } from './cycle';

type ChampionshipLike = {
  name?: string | null;
  slug?: string | null;
  kind?: string | null;
  category?: string | null;
};

/**
 * Poids d'un championnat dans le classement des notes.
 *
 * Une note de saison est la moyenne pondérée des notes de matchs : un match de
 * Supercoupe compte autant qu'un match de ligue, une coupe la moitié, un match
 * de sélection un quart, et le Week-end Challenge 0,45. Le barrage est
 * exclu (poids 0) — il ne sert qu'à désigner les qualifiés de la Ligue des
 * Champions.
 */
export const RANKING_WEIGHT = {
  core: 1,
  cup: 0.5,
  world: 0.25,
  /** Le Week-end Challenge change de formule à chaque édition, mais reste un vrai tournoi : presque une coupe. */
  light: 0.45,
  excluded: 0,
} as const;

function isSupercup(championship: ChampionshipLike): boolean {
  return `${championship.name ?? ''} ${championship.slug ?? ''}`.toLowerCase().includes('supercoupe');
}

function isWeekendChallenge(championship: ChampionshipLike): boolean {
  return `${championship.name ?? ''} ${championship.slug ?? ''}`.toLowerCase().includes('week-end');
}

function isNewYearCup(championship: ChampionshipLike): boolean {
  return `${championship.name ?? ''} ${championship.slug ?? ''}`.toLowerCase().includes('nouvel an');
}

export function rankingWeight(championship: ChampionshipLike): number {
  if (isBarrage(championship)) return RANKING_WEIGHT.excluded;
  if (isChampionsLeague(championship)) return RANKING_WEIGHT.core;
  if (isMainChampionship(championship)) return RANKING_WEIGHT.core;
  if (championship.category === 'world') return RANKING_WEIGHT.world;
  if (isSupercup(championship)) return RANKING_WEIGHT.core;
  if (isWeekendChallenge(championship)) return RANKING_WEIGHT.light;
  if (championship.category === 'special') return RANKING_WEIGHT.cup;
  return RANKING_WEIGHT.excluded;
}

/**
 * Poids d'un match dans la performance Ballon d'Or. Les ligues principales et
 * la Ligue des Champions comptent plein ; le Week-end Challenge compte 0,45,
 * la Coupe du Nouvel An 0,50, parce qu'ils restent de vrais tournois sans
 * valoir une saison de ligue. Les autres compétitions hors cycle ne comptent pas.
 */
export function performanceWeight(championship: ChampionshipLike): number {
  if (isBarrage(championship)) return RANKING_WEIGHT.excluded;
  if (isChampionsLeague(championship) || isMainChampionship(championship)) return RANKING_WEIGHT.core;
  if (isWeekendChallenge(championship)) return RANKING_WEIGHT.light;
  if (isNewYearCup(championship)) return RANKING_WEIGHT.cup;
  return RANKING_WEIGHT.excluded;
}

/** Libellé du périmètre affiché sur la carte partageable. */
export function rankingScopeLabel(weights: number[]): string {
  const minor = weights.some((weight) => weight > 0 && weight < RANKING_WEIGHT.core);
  return minor
    ? 'Cinq ligues, Ligue des Champions et compétitions'
    : 'Cinq ligues + Ligue des Champions';
}
