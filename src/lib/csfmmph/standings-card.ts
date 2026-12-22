import {
  bracketRounds,
  bracketTies,
  type ChampionshipMatch,
  type PhaseTableView,
  type StandingRowView,
} from './championship-view';
import { CSF_BUCKETS, csfPublicUrl } from './storage';

/**
 * Carte de partage du classement complet, rendue en PNG par `next/og`
 * (voir `components/csfmmph/StandingsCard`). La hauteur suit l'effectif :
 * un championnat à 24 joueurs ne doit pas être coupé.
 */
export const STANDINGS_CARD_WIDTH = 1080;
export const STANDINGS_ROW_HEIGHT = 62;
const HEAD_HEIGHT = 396;
const FOOT_HEIGHT = 124;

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

/** Une poule de la Ligue des Champions, telle que la page l'affiche. */
export type StandingsCardGroupRow = {
  id: string;
  position: number;
  name: string;
  club: string | null;
  logo: string | null;
  played: number;
  diff: string;
  points: number;
  /** Or plein = qualifié direct, or pointillé = repêché, grisé = éliminé. */
  status: 'qualified' | 'rescued' | 'out';
};

export type StandingsCardGroup = { name: string; rows: StandingsCardGroupRow[] };

export type StandingsCardGroups = {
  phaseName: string;
  qualifiersPerGroup: number;
  bestThirds: number;
  groups: StandingsCardGroup[];
};

/** Les poules d'une phase de groupes, avec le statut de chaque place. */
export function standingsCardGroups(phases: PhaseTableView[]): StandingsCardGroups | null {
  const phase = phases.find(
    (entry) => entry.phaseType === 'group' && entry.groups.some((group) => group.name !== null),
  );
  if (!phase) return null;

  const groups = phase.groups
    .filter((group) => group.name !== null)
    .map((group) => ({
      name: group.name as string,
      rows: group.rows.map((row) => {
        const third = phase.bestThirdsTable.find((entry) => entry.participation_id === row.participation_id);
        return {
          id: row.participation_id,
          position: row.position,
          name: row.display_name || row.nickname,
          club: row.club_name ?? null,
          logo: csfPublicUrl(CSF_BUCKETS.participationLogos, row.logo_path),
          played: row.played,
          diff: row.goal_diff > 0 ? `+${row.goal_diff}` : String(row.goal_diff),
          points: row.points,
          status: group.qualifiedIds.includes(row.participation_id)
            ? ('qualified' as const)
            : third?.qualified
              ? ('rescued' as const)
              : ('out' as const),
        };
      }),
    }));

  return {
    phaseName: phase.phaseName,
    qualifiersPerGroup: phase.qualifiersPerGroup,
    bestThirds: phase.bestThirds,
    groups,
  };
}

export type StandingsCardTieSide = {
  name: string;
  logo: string | null;
  score: number | null;
  penalties: number | null;
  winner: boolean;
  pending: boolean;
};

export type StandingsCardTie = {
  key: string;
  home: StandingsCardTieSide;
  away: StandingsCardTieSide;
  /** Aller-retour, ou match unique (phase finale d'une coupe). */
  twoLegged: boolean;
};

export type StandingsCardRound = { label: string; ties: StandingsCardTie[] };

function tieSide(
  team: ChampionshipMatch['home'],
  score: number | null,
  penalties: number | null,
  winner: boolean,
): StandingsCardTieSide {
  return {
    name: team?.name ?? 'À déterminer',
    logo: csfPublicUrl(CSF_BUCKETS.participationLogos, team?.logoPath ?? null),
    score,
    penalties,
    winner,
    pending: !team,
  };
}

/**
 * Tableau final : une colonne par tour, du premier tour à la finale. Le score
 * affiché est le cumul quand la confrontation se joue en deux manches, sinon
 * le score du match ; les tirs au but suivent le score qui les a décidés.
 */
export function standingsCardBracket(matches: ChampionshipMatch[]): StandingsCardRound[] {
  return bracketRounds(matches).map((round) => ({
    label: round.label,
    ties: bracketTies(round.matches).map((tie) => {
      const twoLegged = tie.legs.some((leg) => leg.leg === 2);
      const decided = tie.legs.filter((leg) => leg.homeScore !== null && leg.awayScore !== null);
      const last = decided.length > 0 ? decided[decided.length - 1] : null;
      const appui = tie.legs.find((leg) => leg.leg >= 3) ?? null;

      const side = (which: 'home' | 'away'): StandingsCardTieSide => {
        const team = which === 'home' ? tie.home : tie.away;
        const score = tie.aggregate
          ? tie.aggregate[which]
          : last
            ? (which === 'home' ? last.homeScore : last.awayScore)
            : null;
        let penalties: number | null = null;
        if (appui && appui.homePenalties !== null && appui.awayPenalties !== null) {
          // La manche d'appui peut recevoir l'équipe qui était à l'extérieur.
          const sameOrder = appui.home?.participationId === tie.home?.participationId;
          penalties = which === 'home'
            ? (sameOrder ? appui.homePenalties : appui.awayPenalties)
            : (sameOrder ? appui.awayPenalties : appui.homePenalties);
        } else if (!twoLegged && last) {
          penalties = which === 'home' ? last.homePenalties : last.awayPenalties;
        }
        return tieSide(team, score, penalties, tie.winnerId !== null && tie.winnerId === team?.participationId);
      };

      return { key: tie.key, home: side('home'), away: side('away'), twoLegged };
    }),
  }));
}

/** Largeur de la carte du tableau final : le bracket se lit en paysage. */
export const BRACKET_CARD_WIDTH = 1600;

/**
 * Géométrie des cartes. Le calcul de hauteur et le rendu lisent les mêmes
 * constantes : une carte ne peut pas être coupée par un écart de mise en page.
 */
export const CARD_LAYOUT = {
  padTop: 54,
  padBottom: 44,
  padX: 48,
  /** Bandeau, titre, sous-titre et légende. */
  header: 258,
  headerGap: 22,
  footer: 106,
} as const;

export const GROUP_CARD_LAYOUT = {
  head: 30,
  tableHead: 24,
  row: 46,
  padTop: 12,
  padBottom: 6,
  gap: 16,
} as const;

export const BRACKET_LAYOUT = {
  header: 219,
  headerGap: 20,
  label: 30,
  tie: 100,
  slot: 112,
  gap: 16,
} as const;

export function groupCardHeight(rowCount: number): number {
  return GROUP_CARD_LAYOUT.padTop
    + GROUP_CARD_LAYOUT.head
    + GROUP_CARD_LAYOUT.tableHead
    + Math.max(rowCount, 1) * GROUP_CARD_LAYOUT.row
    + GROUP_CARD_LAYOUT.padBottom;
}

function splitColumns<T>(items: T[]): [T[], T[]] {
  const half = Math.ceil(items.length / 2);
  return [items.slice(0, half), items.slice(half)];
}

/** Deux colonnes de poules : la hauteur suit la plus remplie. */
export function groupsCardHeight(groups: StandingsCardGroup[]): number {
  const columns = groups.length > 0 ? splitColumns(groups) : [[], []];
  const tallest = Math.max(0, ...columns.map((column) => column.reduce(
    (sum, group) => sum + groupCardHeight(group.rows.length) + GROUP_CARD_LAYOUT.gap,
    0,
  )));
  return CARD_LAYOUT.padTop + CARD_LAYOUT.header + CARD_LAYOUT.headerGap
    + tallest + CARD_LAYOUT.footer + CARD_LAYOUT.padBottom;
}

export function bracketCardHeight(rounds: StandingsCardRound[]): number {
  const deepest = rounds.reduce((max, round) => Math.max(max, round.ties.length), 1);
  return CARD_LAYOUT.padTop + BRACKET_LAYOUT.header + BRACKET_LAYOUT.headerGap
    + BRACKET_LAYOUT.label + deepest * BRACKET_LAYOUT.slot + CARD_LAYOUT.footer + CARD_LAYOUT.padBottom;
}

/** Hauteur d'une place du tableau : la colonne la plus profonde donne l'échelle. */
export function bracketSlotHeight(deepest: number, ties: number): number {
  if (ties <= 0) return BRACKET_LAYOUT.slot;
  return (deepest / ties) * BRACKET_LAYOUT.slot;
}

/** Ce que la carte doit montrer : les poules, le tableau final, ou le classement. */
export type StandingsCardVariant = 'table' | 'groups' | 'bracket';

export function standingsCardVariant(data: {
  phases: PhaseTableView[];
  matches: ChampionshipMatch[];
}): StandingsCardVariant {
  if (bracketRounds(data.matches).length > 0) return 'bracket';
  return standingsCardGroups(data.phases) ? 'groups' : 'table';
}

/** Nombre de journées réellement jouées : le maximum de matchs joués dans le tableau. */
export function standingsCardSummary(rows: StandingsCardRow[]) {
  const matchdays = rows.reduce((max, row) => Math.max(max, row.played), 0);
  return { players: rows.length, matchdays };
}

export function standingsCardPath(params: {
  slug: string;
  seasonId: string;
  version?: number;
  view?: StandingsCardVariant;
}) {
  const search = new URLSearchParams({ slug: params.slug, season: params.seasonId });
  if (params.view && params.view !== 'table') search.set('view', params.view);
  if (params.version) search.set('v', String(params.version));
  return `/api/csfmmph/standings-card?${search.toString()}`;
}

const CARD_FILE_SUFFIX: Record<StandingsCardVariant, string> = {
  table: 'classement',
  groups: 'poules',
  bracket: 'tableau-final',
};

export function standingsCardFilename(params: {
  slug: string;
  seasonLabel?: string | null;
  view?: StandingsCardVariant;
}) {
  const season = (params.seasonLabel ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `csfmmph-${params.slug}${season ? `-${season}` : ''}-${CARD_FILE_SUFFIX[params.view ?? 'table']}.png`;
}
