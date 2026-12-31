import type {
  CsfChampionship, CsfFinalRankingRow, CsfMatchStatus, CsfPhaseStandingRow, CsfStandingRow,
} from './types';
import type { MatchStats } from './ratings';

/** Résultat d'un match pour un camp donné. */
export type MatchOutcome = 'W' | 'D' | 'L';

export type ChampionshipSide = {
  participationId: string;
  memberId?: string;
  name: string;
  nickname: string;
  code: string;
  clubName: string | null;
  logoPath: string | null;
};

export type ChampionshipMatch = {
  id: string;
  matchday: number | null;
  roundLabel: string | null;
  stage: string;
  groupName: string | null;
  status: CsfMatchStatus;
  scheduledAt: string | null;
  leg: number;
  bracketSlot: number | null;
  home: ChampionshipSide | null;
  away: ChampionshipSide | null;
  homeScore: number | null;
  awayScore: number | null;
  homePenalties: number | null;
  awayPenalties: number | null;
  counted: boolean;
  /** Horodatage de validation du résultat courant : repère des mouvements au classement. */
  validatedAt?: string | null;
  /** Poids du championnat dans le classement des notes (1 par défaut). */
  weight?: number;
  /** Match d'un championnat principal (ligue ou Ligue des Champions). */
  main?: boolean;
  /** Poids du match dans la performance Ballon d'Or (1 ligue/LdC, 0,45 Week-end, 0,50 Nouvel An). */
  performanceWeight?: number;
  /** Relevés avancés facultatifs (tirs, possession, passes, fautes, hors-jeu). */
  stats?: MatchStats | null;
};

export type ChampionshipTeam = {
  participationId: string;
  memberId?: string;
  name: string;
  nickname: string;
  code: string;
  clubName: string | null;
  logoPath: string | null;
};

export type StandingRowView = CsfStandingRow & {
  form: MatchOutcome[];
  cleanSheets: number;
  biggestWin: { margin: number; label: string } | null;
  zones: StandingZone[];
};

export type StandingZoneType = 'champion' | 'direct' | 'playoff' | 'other';

export type StandingZone = {
  type: StandingZoneType;
  label: string;
};

export type RoundGroup = {
  key: string;
  label: string;
  matchday: number | null;
  matches: ChampionshipMatch[];
};

export type SeasonSummary = {
  participants: number;
  matchesPlayed: number;
  matchesScheduled: number;
  goals: number;
  goalsPerMatch: number;
  currentMatchday: number | null;
  totalMatchdays: number | null;
  biggestWin: { label: string; margin: number } | null;
  drawRate: number;
};

export type ScorerRow = {
  participationId: string;
  name: string;
  code: string;
  clubName: string | null;
  logoPath: string | null;
  goals: number;
  played: number;
  goalsPerMatch: number;
};

export type DefenceRow = {
  participationId: string;
  name: string;
  code: string;
  clubName: string | null;
  logoPath: string | null;
  conceded: number;
  played: number;
  cleanSheets: number;
};

export type FinalRankingView = CsfFinalRankingRow & {
  team: ChampionshipTeam | null;
};

/** Statuts qui comptent au classement (aligné sur la vue csf_match_outcomes). */
const COUNTED_STATUSES: CsfMatchStatus[] = ['validated', 'forfeit'];

export function matchCounts(status: CsfMatchStatus): boolean {
  return COUNTED_STATUSES.includes(status);
}

export function matchOutcome(match: ChampionshipMatch, participationId: string): MatchOutcome | null {
  if (!match.counted || match.homeScore === null || match.awayScore === null) return null;
  const home = match.home?.participationId === participationId;
  const away = match.away?.participationId === participationId;
  if (!home && !away) return null;
  const own = home ? match.homeScore : match.awayScore;
  const other = home ? match.awayScore : match.homeScore;
  if (own > other) return 'W';
  if (own === other) return 'D';
  return 'L';
}

function sideGoals(match: ChampionshipMatch, participationId: string) {
  const home = match.home?.participationId === participationId;
  if (home) return { own: match.homeScore ?? 0, other: match.awayScore ?? 0 };
  return { own: match.awayScore ?? 0, other: match.homeScore ?? 0 };
}

export function computeForm(matches: ChampionshipMatch[], participationId: string, limit = 5): MatchOutcome[] {
  const played = matches
    .filter((match) => match.counted && matchOutcome(match, participationId) !== null)
    .sort((a, b) => orderOf(a) - orderOf(b));
  return played
    .slice(-limit)
    .map((match) => matchOutcome(match, participationId))
    .filter((outcome): outcome is MatchOutcome => outcome !== null)
    .reverse();
}

function orderOf(match: ChampionshipMatch): number {
  if (match.scheduledAt) return new Date(match.scheduledAt).getTime();
  return (match.matchday ?? 0) * 1e9 + (match.bracketSlot ?? 0);
}

export function computeTeamExtras(matches: ChampionshipMatch[], participationId: string) {
  let cleanSheets = 0;
  let biggestWin: { margin: number; label: string } | null = null;
  for (const match of matches) {
    if (!match.counted || matchOutcome(match, participationId) === null) continue;
    const { own, other } = sideGoals(match, participationId);
    if (other === 0) cleanSheets += 1;
    const margin = own - other;
    const opponent = match.home?.participationId === participationId ? match.away : match.home;
    if (margin > 0 && (!biggestWin || margin > biggestWin.margin)) {
      biggestWin = {
        margin,
        label: `${own}–${other} vs ${opponent?.name ?? 'adversaire'}`,
      };
    }
  }
  return { cleanSheets, biggestWin };
}

export function buildStandingViews(
  standings: CsfStandingRow[],
  matches: ChampionshipMatch[],
  zonesByPosition: Record<number, StandingZone[]>,
): StandingRowView[] {
  return standings.map((row) => {
    const extras = computeTeamExtras(matches, row.participation_id);
    return {
      ...row,
      form: computeForm(matches, row.participation_id),
      cleanSheets: extras.cleanSheets,
      biggestWin: extras.biggestWin,
      zones: zonesByPosition[row.position] ?? [],
    };
  });
}

export type ZoneRule = {
  position_from: number;
  position_to: number;
  qualification_type: StandingZoneType;
  target_championship_id: string;
};

export function buildZones(
  rules: ZoneRule[],
  championshipNames: Record<string, string>,
): Record<number, StandingZone[]> {
  const zones: Record<number, StandingZone[]> = {};
  for (const rule of rules) {
    const target = championshipNames[rule.target_championship_id] ?? 'la phase suivante';
    const label = rule.qualification_type === 'playoff' ? `Barrage · ${target}` : `Qualification · ${target}`;
    // Une place qui mène au barrage reste une qualification directe en base,
    // mais s'affiche en bleu comme un barrage.
    const type: StandingZoneType = rule.qualification_type === 'playoff' || /barrage/i.test(target)
      ? 'playoff'
      : rule.qualification_type;
    for (let position = rule.position_from; position <= rule.position_to; position += 1) {
      zones[position] = [...(zones[position] ?? []), { type, label }];
    }
  }
  return zones;
}

/**
 * Complète les zones issues des règles SQL avec la hiérarchie d'un championnat national :
 * 1er = champion, 2e à 4e = qualification pour la Ligue des Champions.
 */
export function applyLeagueZones(
  zones: Record<number, StandingZone[]>,
  options: { participants: number; continental?: boolean; directLabel?: string },
): Record<number, StandingZone[]> {
  const { participants, continental = false, directLabel = 'Qualification · Ligue des Champions' } = options;
  if (continental || participants < 2) return zones;

  const next: Record<number, StandingZone[]> = {};
  for (const [position, list] of Object.entries(zones)) next[Number(position)] = [...list];

  next[1] = [
    { type: 'champion', label: 'Champion CSFMMPH' },
    ...(next[1] ?? []).filter((zone) => zone.type !== 'direct'),
  ];

  const lastDirect = Math.min(4, participants);
  for (let position = 2; position <= lastDirect; position += 1) {
    const existing = next[position] ?? [];
    if (existing.some((zone) => zone.type === 'direct' || zone.type === 'champion')) continue;
    next[position] = [{ type: 'direct', label: directLabel }, ...existing];
  }
  return next;
}

export function splitRounds(matches: ChampionshipMatch[]): RoundGroup[] {
  const groups = new Map<string, RoundGroup>();
  for (const match of matches) {
    const key = match.roundLabel
      || (match.matchday ? `Journée ${match.matchday}` : match.groupName ? `Groupe ${match.groupName}` : 'Matchs');
    const group = groups.get(key) ?? {
      key,
      label: key,
      matchday: match.matchday,
      matches: [],
    };
    group.matches.push(match);
    if (group.matchday === null) group.matchday = match.matchday;
    groups.set(key, group);
  }
  return Array.from(groups.values()).sort((a, b) => {
    if (a.matchday !== null && b.matchday !== null) return a.matchday - b.matchday;
    return a.key.localeCompare(b.key, 'fr');
  });
}

export type BracketRound = {
  label: string;
  order: number;
  matches: ChampionshipMatch[];
};

/**
 * Regroupe les matchs à élimination directe par tour. Les colonnes vont du
 * premier tour (slots les plus hauts) vers la finale (slot 1).
 */
export function bracketRounds(matches: ChampionshipMatch[]): BracketRound[] {
  const groups = new Map<string, BracketRound>();
  for (const match of matches) {
    if (match.stage !== 'knockout' && match.stage !== 'playoff') continue;
    const label = match.roundLabel ?? 'Phase finale';
    const group = groups.get(label) ?? { label, order: 0, matches: [] };
    group.matches.push(match);
    group.order = Math.max(group.order, match.bracketSlot ?? 0);
    groups.set(label, group);
  }
  return Array.from(groups.values())
    .map((group) => ({
      ...group,
      matches: [...group.matches].sort((a, b) => (a.bracketSlot ?? 0) - (b.bracketSlot ?? 0)),
    }))
    .sort((a, b) => b.order - a.order);
}

export type BracketTie = {
  key: string;
  slot: number;
  label: string;
  /** Manches de la confrontation, de l'aller à l'appui. */
  legs: ChampionshipMatch[];
  home: ChampionshipSide | null;
  away: ChampionshipSide | null;
  /** Cumul des manches jouées, hors appui. */
  aggregate: { home: number; away: number } | null;
  winnerId: string | null;
  played: boolean;
  hasAppui: boolean;
};

/**
 * Regroupe les manches d'une même confrontation (même tour, même slot). La
 * manche d'appui n'apparaît que si elle a été créée par le moteur, quand le
 * cumul des deux manches était à égalité.
 */
export function bracketTies(matches: ChampionshipMatch[]): BracketTie[] {
  const groups = new Map<string, ChampionshipMatch[]>();
  for (const match of matches) {
    if (match.stage !== 'knockout' && match.stage !== 'playoff') continue;
    const round = (match.roundLabel ?? '').replace(/\s*\(retour\)$/i, '');
    const key = `${round}|${match.bracketSlot ?? match.id}`;
    groups.set(key, [...(groups.get(key) ?? []), match]);
  }

  return [...groups.entries()]
    .map(([key, legs]) => {
      const ordered = [...legs].sort((a, b) => a.leg - b.leg);
      const first = ordered[0];
      const homeId = first.home?.participationId ?? null;
      const awayId = first.away?.participationId ?? null;
      const appui = ordered.find((leg) => leg.leg >= 3) ?? null;

      let aggregate: BracketTie['aggregate'] = null;
      if (ordered.some((leg) => leg.leg === 2)) {
        let home = 0;
        let away = 0;
        let counted = 0;
        for (const leg of ordered) {
          if (leg.leg >= 3) continue;
          if (leg.homeScore === null || leg.awayScore === null) continue;
          counted += 1;
          const atHome = leg.home?.participationId === homeId;
          home += atHome ? leg.homeScore : leg.awayScore;
          away += atHome ? leg.awayScore : leg.homeScore;
        }
        aggregate = counted > 0 ? { home, away } : null;
      }

      let winnerId: string | null = null;
      if (appui && appui.homeScore !== null && appui.awayScore !== null) {
        if (appui.homeScore !== appui.awayScore) {
          winnerId = (appui.homeScore > appui.awayScore ? appui.home : appui.away)?.participationId ?? null;
        } else if (appui.homePenalties !== null && appui.awayPenalties !== null
          && appui.homePenalties !== appui.awayPenalties) {
          winnerId = (appui.homePenalties > appui.awayPenalties ? appui.home : appui.away)?.participationId ?? null;
        }
      } else if (aggregate && ordered.filter((leg) => leg.leg < 3).every((leg) => leg.homeScore !== null)) {
        if (aggregate.home !== aggregate.away) winnerId = aggregate.home > aggregate.away ? homeId : awayId;
      }

      return {
        key,
        slot: first.bracketSlot ?? 0,
        label: (first.roundLabel ?? 'Phase finale').replace(/\s*\(retour\)$/i, ''),
        legs: ordered,
        home: first.home,
        away: first.away,
        aggregate,
        winnerId,
        played: ordered.every((leg) => leg.homeScore !== null && leg.awayScore !== null),
        hasAppui: Boolean(appui),
      } satisfies BracketTie;
    })
    .sort((a, b) => a.slot - b.slot);
}

export type MatchScope = 'all' | 'upcoming' | 'results';

export type MatchFilter = {
  scope: MatchScope;
  matchday: number | null;
  teamId: string | null;
};

export function matchdaysOf(matches: ChampionshipMatch[]): number[] {
  const values = new Set<number>();
  for (const match of matches) if (match.matchday !== null) values.add(match.matchday);
  return Array.from(values).sort((a, b) => a - b);
}

export function filterMatches(matches: ChampionshipMatch[], filter: MatchFilter): ChampionshipMatch[] {
  return matches.filter((match) => {
    if (filter.scope === 'upcoming' && (match.counted || match.status === 'cancelled')) return false;
    if (filter.scope === 'results' && !match.counted) return false;
    if (filter.matchday !== null && match.matchday !== filter.matchday) return false;
    if (filter.teamId !== null
      && match.home?.participationId !== filter.teamId
      && match.away?.participationId !== filter.teamId) return false;
    return true;
  });
}

export function nextMatches(matches: ChampionshipMatch[], limit = 4): ChampionshipMatch[] {
  return matches
    .filter((match) => !match.counted && match.status !== 'cancelled'
      && match.status !== 'live' && match.status !== 'submitted')
    .sort((a, b) => {
      const left = a.scheduledAt ? new Date(a.scheduledAt).getTime() : Number.MAX_SAFE_INTEGER;
      const right = b.scheduledAt ? new Date(b.scheduledAt).getTime() : Number.MAX_SAFE_INTEGER;
      return left - right || (a.matchday ?? 0) - (b.matchday ?? 0);
    })
    .slice(0, limit);
}

export function recentResults(matches: ChampionshipMatch[], limit = 6): ChampionshipMatch[] {
  return matches
    .filter((match) => match.counted && match.homeScore !== null && match.awayScore !== null)
    .sort((a, b) => orderOf(b) - orderOf(a))
    .slice(0, limit);
}

export function buildSeasonSummary(matches: ChampionshipMatch[], participants: number): SeasonSummary {
  const counted = matches.filter((match) => match.counted && match.homeScore !== null && match.awayScore !== null);
  const goals = counted.reduce((total, match) => total + (match.homeScore ?? 0) + (match.awayScore ?? 0), 0);
  const draws = counted.filter((match) => match.homeScore === match.awayScore).length;
  const matchdays = matches.map((match) => match.matchday).filter((value): value is number => value !== null);
  const playedDays = counted.map((match) => match.matchday).filter((value): value is number => value !== null);

  let biggestWin: { label: string; margin: number } | null = null;
  for (const match of counted) {
    const margin = Math.abs((match.homeScore ?? 0) - (match.awayScore ?? 0));
    if (!biggestWin || margin > biggestWin.margin) {
      biggestWin = {
        margin,
        label: `${match.home?.name ?? '?'} ${match.homeScore}–${match.awayScore} ${match.away?.name ?? '?'}`,
      };
    }
  }

  return {
    participants,
    matchesPlayed: counted.length,
    matchesScheduled: matches.filter((match) => !match.counted && match.status !== 'cancelled').length,
    goals,
    goalsPerMatch: counted.length === 0 ? 0 : Number((goals / counted.length).toFixed(2)),
    currentMatchday: playedDays.length > 0 ? Math.max(...playedDays) : (matchdays.length > 0 ? Math.min(...matchdays) : null),
    totalMatchdays: matchdays.length > 0 ? Math.max(...matchdays) : null,
    biggestWin,
    drawRate: counted.length === 0 ? 0 : Math.round((draws / counted.length) * 100),
  };
}

export function buildScorers(standings: CsfStandingRow[], limit = 8): ScorerRow[] {
  return standings
    .filter((row) => row.goals_for > 0)
    .sort((a, b) => b.goals_for - a.goals_for || b.played - a.played || a.position - b.position)
    .slice(0, limit)
    .map((row) => ({
      participationId: row.participation_id,
      name: row.display_name || row.nickname,
      code: row.community_code,
      clubName: row.club_name ?? null,
      logoPath: row.logo_path,
      goals: row.goals_for,
      played: row.played,
      goalsPerMatch: row.played === 0 ? 0 : Number((row.goals_for / row.played).toFixed(2)),
    }));
}

export function buildDefences(standings: CsfStandingRow[], limit = 8): DefenceRow[] {
  return standings
    .filter((row) => row.played > 0)
    .sort((a, b) => a.goals_against - b.goals_against || b.played - a.played)
    .slice(0, limit)
    .map((row) => ({
      participationId: row.participation_id,
      name: row.display_name || row.nickname,
      code: row.community_code,
      clubName: row.club_name ?? null,
      logoPath: row.logo_path,
      conceded: row.goals_against,
      played: row.played,
      cleanSheets: 0,
    }));
}

export type PhaseTableGroup = {
  name: string | null;
  rows: CsfPhaseStandingRow[];
  qualifiedIds: string[];
};

export type BestThirdRow = CsfPhaseStandingRow & { qualified: boolean };

export type PhaseTableView = {
  phaseId: string;
  phaseName: string;
  ordinal: number;
  phaseType: string;
  qualifiersPerGroup: number;
  bestThirds: number;
  groups: PhaseTableGroup[];
  bestThirdsTable: BestThirdRow[];
};

type PhaseInput = {
  id: string;
  name: string;
  ordinal: number;
  phase_type: string;
  settings?: Record<string, unknown> | null;
};

/**
 * Tables de phase. Pour les groupes, marque les qualifiés directs puis
 * repêche les meilleurs troisièmes (Ligue des Champions : 4 sur 6).
 */
export function buildPhaseTables(
  phases: PhaseInput[],
  rowsByPhase: Record<string, CsfPhaseStandingRow[]>,
): PhaseTableView[] {
  return phases.map((phase) => {
    const rows = rowsByPhase[phase.id] ?? [];
    const settings = phase.settings ?? {};
    const qualifiersPerGroup = Number(settings.qualifiers_per_group ?? 2);
    const bestThirds = Number(settings.best_thirds ?? 0);

    const groupNames = Array.from(new Set(rows.map((row) => row.group_name).filter(Boolean))) as string[];
    const declaredGroups = Number(settings.groups ?? 0);
    const placeholders = phase.phase_type === 'group' && groupNames.length === 0 && declaredGroups > 0
      ? Array.from({ length: declaredGroups }, (_, index) => `Groupe ${String.fromCharCode(65 + index)}`)
      : [];
    const names = groupNames.length > 0 ? groupNames : placeholders;
    const groups: PhaseTableGroup[] = (names.length > 0
      ? names.map((name) => ({ name, rows: rows.filter((row) => row.group_name === name) }))
      : [{ name: null, rows }]
    ).map((group) => ({
      ...group,
      qualifiedIds: group.rows
        .filter((row) => row.position <= qualifiersPerGroup)
        .map((row) => row.participation_id),
    }));

    const thirdPlaced = groups
      .map((group) => group.rows.find((row) => row.position === qualifiersPerGroup + 1))
      .filter((row): row is CsfPhaseStandingRow => Boolean(row))
      .sort((a, b) =>
        b.points - a.points
        || b.goal_diff - a.goal_diff
        || b.wins - a.wins
        || b.goals_for - a.goals_for
        || a.goals_against - b.goals_against
        || String(a.group_name ?? '').localeCompare(String(b.group_name ?? '')));

    const bestThirdsTable: BestThirdRow[] = thirdPlaced.map((row, index) => ({
      ...row,
      qualified: index < bestThirds,
    }));

    return {
      phaseId: phase.id,
      phaseName: phase.name,
      ordinal: phase.ordinal,
      phaseType: phase.phase_type,
      qualifiersPerGroup,
      bestThirds,
      groups,
      bestThirdsTable,
    };
  });
}

export function isChampionshipActive(championship: CsfChampionship): boolean {
  return championship.status === 'running' || championship.status === 'registration_open';
}

/** Résumé de la saison pour l'en-tête : libellé lisible d'une plage de dates. */
export function seasonPeriod(start: string | null, end: string | null): string | null {
  if (!start && !end) return null;
  const format = (value: string | null) =>
    value ? new Date(value).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }) : '…';
  return `${format(start)} → ${format(end)}`;
}

export type LineupRole = 'GK' | 'DEF' | 'MID' | 'ATT';

export type LineupPlayer = {
  participationId: string;
  /** Membre du player : un membre peut avoir plusieurs participations (ligue, LdC). */
  memberId?: string | null;
  name: string;
  code: string;
  clubName: string | null;
  logoPath: string | null;
  rating: number;
  played: number;
  goals: number;
  conceded: number;
  cleanSheets: number;
};

export type LineupSlot = {
  id: string;
  role: LineupRole;
  label: string;
  player: LineupPlayer | null;
};

const SLOT_LABELS: Record<LineupRole, string[]> = {
  GK: ['Gardien'],
  DEF: ['Latéral gauche', 'Défenseur central', 'Défenseur central', 'Latéral droit'],
  MID: ['Milieu gauche', 'Milieu axial', 'Milieu droit'],
  ATT: ['Ailier gauche', 'Avant-centre', 'Ailier droit'],
};

const DISPLAY_ORDER: LineupRole[] = ['ATT', 'MID', 'DEF', 'GK'];
const PICK_ORDER: LineupRole[] = ['GK', 'ATT', 'MID', 'DEF'];

function emptySlots(): LineupSlot[] {
  return DISPLAY_ORDER.flatMap((role) => SLOT_LABELS[role].map((label, index) => ({
    id: `${role}-${index}`,
    role,
    label,
    player: null,
  })));
}

function ratingOf(row: CsfStandingRow, cleanSheets: number): number {
  const played = Math.max(row.played, 1);
  const raw = 6
    + (row.wins / played) * 1.6
    + (row.goals_for / played) * 0.45
    - (row.goals_against / played) * 0.35
    + Math.min(cleanSheets, 5) * 0.08;
  return Math.round(Math.min(10, Math.max(3, raw)) * 10) / 10;
}

function roleScore(role: LineupRole, row: CsfStandingRow, cleanSheets: number): number {
  if (row.played === 0) return Number.NEGATIVE_INFINITY;
  const played = Math.max(row.played, 1);
  const winRate = row.wins / played;
  const attack = row.goals_for / played;
  const defence = row.goals_against / played;
  switch (role) {
    case 'GK':
      return -defence * 1.2 + cleanSheets * 0.4 - (row.losses / played) * 0.3;
    case 'DEF':
      return -defence * 1.0 + cleanSheets * 0.3 + winRate * 0.6;
    case 'MID':
      return winRate * 1.2 + attack * 0.5 + (row.points / played) * 0.15;
    default:
      return row.goals_for * 1.0 + attack * 0.8 + winRate * 0.4;
  }
}

/**
 * Onze type 4-3-3 : le gardien est le joueur qui encaisse le moins, les attaquants
 * les meilleurs buteurs, les milieux et défenseurs les plus réguliers.
 *
 * Un joueur peut occuper jusqu'à trois postes : quand l'effectif est réduit, les
 * meilleures performances remplissent le onze au lieu de laisser des postes libres.
 */
const MAX_PLACES_PER_PLAYER = 3;

/**
 * Journée du onze type : celle en cours de jeu, sinon la dernière journée connue.
 * Le onze se réinitialise donc dès qu'une nouvelle journée commence.
 */
export function lineupMatchday(matches: ChampionshipMatch[]): number | null {
  const days = [...new Set(
    matches
      .filter((match) => match.matchday !== null && match.status !== 'cancelled')
      .map((match) => match.matchday as number),
  )].sort((left, right) => left - right);
  if (days.length === 0) return null;
  const pending = days.find((day) => matches.some(
    (match) => match.matchday === day && !match.counted && match.status !== 'cancelled',
  ));
  return pending ?? days[days.length - 1];
}

/**
 * Journées entièrement terminées, de la plus récente à la plus ancienne.
 * Une journée est terminée quand tous ses matchs sont comptés (validés ou
 * forfaits) : c'est ce que l'administration peut revoir dans le onze type.
 */
export function finishedMatchdays(matches: ChampionshipMatch[]): number[] {
  const byDay = new Map<number, { open: boolean }>();
  for (const match of matches) {
    if (match.matchday === null || match.status === 'cancelled') continue;
    const entry = byDay.get(match.matchday) ?? { open: false };
    if (!match.counted) entry.open = true;
    byDay.set(match.matchday, entry);
  }
  return [...byDay.entries()]
    .filter(([, entry]) => !entry.open)
    .map(([matchday]) => matchday)
    .sort((left, right) => right - left);
}

/**
 * Onze type d'une journée donnée : seules les rencontres de cette journée
 * comptent, les statistiques de la saison servent à l'identité des joueurs.
 */
export function buildLineupForMatchday(
  standings: CsfStandingRow[],
  matches: ChampionshipMatch[],
  matchday: number,
): { lineup: LineupSlot[]; matchday: number } {
  const dayMatches = matches.filter((match) => match.matchday === matchday);
  const rows = standings.map((row) => {
    let played = 0, wins = 0, draws = 0, losses = 0, goalsFor = 0, goalsAgainst = 0, points = 0;
    for (const match of dayMatches) {
      if (!match.counted || match.homeScore === null || match.awayScore === null) continue;
      const home = match.home?.participationId === row.participation_id;
      const away = match.away?.participationId === row.participation_id;
      if (!home && !away) continue;
      const own = home ? match.homeScore : match.awayScore;
      const other = home ? match.awayScore : match.homeScore;
      played += 1;
      goalsFor += own;
      goalsAgainst += other;
      if (own > other) { wins += 1; points += 3; }
      else if (own === other) { draws += 1; points += 1; }
      else losses += 1;
    }
    return {
      ...row,
      played, wins, draws, losses,
      goals_for: goalsFor, goals_against: goalsAgainst,
      goal_diff: goalsFor - goalsAgainst, points,
    };
  });
  return { lineup: buildLineup(rows, dayMatches), matchday };
}

/** Onze type de la journée en cours, sinon de la dernière journée connue. */
export function buildMatchdayLineup(
  standings: CsfStandingRow[],
  matches: ChampionshipMatch[],
): { lineup: LineupSlot[]; matchday: number | null } {
  const matchday = lineupMatchday(matches);
  if (matchday === null) return { lineup: buildLineup(standings, matches), matchday: null };
  return buildLineupForMatchday(standings, matches, matchday);
}

export function buildLineup(standings: CsfStandingRow[], matches: ChampionshipMatch[]): LineupSlot[] {
  const slots = emptySlots();
  const pool = standings
    .filter((row) => row.played > 0)
    .map((row) => ({ row, cleanSheets: computeTeamExtras(matches, row.participation_id).cleanSheets }));
  if (pool.length === 0) return slots;

  const places = new Map<string, number>();
  const pick = (role: LineupRole) => {
    let best: (typeof pool)[number] | null = null;
    let bestPlaces = Number.POSITIVE_INFINITY;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const candidate of pool) {
      const taken = places.get(candidate.row.participation_id) ?? 0;
      if (taken >= MAX_PLACES_PER_PLAYER) continue;
      const score = roleScore(role, candidate.row, candidate.cleanSheets);
      if (taken < bestPlaces || (taken === bestPlaces && score > bestScore)) {
        best = candidate;
        bestPlaces = taken;
        bestScore = score;
      }
    }
    if (!best) return null;
    places.set(best.row.participation_id, bestPlaces + 1);
    return best;
  };

  for (const role of PICK_ORDER) {
    for (const slot of slots) {
      if (slot.role !== role) continue;
      const picked = pick(role);
      if (!picked) continue;
      slot.player = {
        participationId: picked.row.participation_id,
        name: picked.row.display_name || picked.row.nickname,
        code: picked.row.community_code,
        clubName: picked.row.club_name ?? null,
        logoPath: picked.row.logo_path,
        rating: ratingOf(picked.row, picked.cleanSheets),
        played: picked.row.played,
        goals: picked.row.goals_for,
        conceded: picked.row.goals_against,
        cleanSheets: picked.cleanSheets,
      };
    }
  }
  return slots;
}
