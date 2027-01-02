import { cache } from 'react';
import type {
  CsfChampionship, CsfMatchStatus, CsfPhaseStandingRow, CsfSeason,
} from '@/lib/csfmmph/types';
import { isChampionsLeague } from '@/lib/csfmmph/cycle';
import { competitionAccent } from '@/lib/csfmmph/identity';
import {
  applyLeagueZones, buildDefences, buildLineup, buildPhaseTables, buildScorers, buildSeasonSummary, lineupMatchday,
  buildStandingViews, buildZones, splitRounds,
  type ChampionshipMatch, type ChampionshipSide, type ChampionshipTeam, type DefenceRow, type FinalRankingView,
  type LineupSlot, type PhaseTableView, type RoundGroup, type ScorerRow, type SeasonSummary, type StandingRowView,
  type StandingZone, type ZoneRule,
} from '@/lib/csfmmph/championship-view';
import { buildXiFromMatches } from '@/lib/csfmmph/lineup';
import type { MatchStats } from '@/lib/csfmmph/ratings';
import { csfPublicClient } from './client';
import { recordCsfIncident } from './incidents';
import {
  getChampionshipBySlug, getSeasonFinalRanking, getSeasonStandings, listChampionships, listSeasons,
} from './data';

export type ChampionshipPageData = {
  championship: CsfChampionship;
  seasons: CsfSeason[];
  season: CsfSeason | null;
  teams: ChampionshipTeam[];
  standings: StandingRowView[];
  matches: ChampionshipMatch[];
  rounds: RoundGroup[];
  summary: SeasonSummary;
  scorers: ScorerRow[];
  defences: DefenceRow[];
  phases: PhaseTableView[];
  finalRanking: FinalRankingView[];
  zoneLegend: StandingZone[];
  lineup: LineupSlot[];
  lineupMatchday: number | null;
  podium: Array<{ position: number; name: string; code: string; logoPath: string | null }>;
  archived: boolean;
};

type ParticipationRow = {
  id: string;
  member_id: string;
  display_name: string | null;
  logo_asset_id: string | null;
  club_name_snapshot: string | null;
  status: string;
  csf_members: { nickname?: string; community_code?: string } | null;
};

const SEASON_PRIORITY = ['running', 'scheduled', 'registration', 'ready_to_close', 'suspended', 'completed', 'archived', 'draft'];

function seasonTimestamp(season: CsfSeason): number {
  const value = season.start_date ?? season.created_at;
  return value ? new Date(value).getTime() : 0;
}

export function sortSeasons(seasons: CsfSeason[]): CsfSeason[] {
  return [...seasons].sort((a, b) => seasonTimestamp(b) - seasonTimestamp(a));
}

export function pickSeason(seasons: CsfSeason[], requested?: string): CsfSeason | null {
  if (seasons.length === 0) return null;
  if (requested) {
    const match = seasons.find((season) => season.id === requested);
    if (match) return match;
  }
  for (const status of SEASON_PRIORITY) {
    const match = seasons.find((season) => season.status === status);
    if (match) return match;
  }
  return seasons[0];
}

export async function loadTeams(seasonId: string) {
  const db = csfPublicClient();
  if (!db) return [] as ChampionshipTeam[];

  const { data: participations } = await db
    .from('csf_participations')
    .select('id, member_id, display_name, logo_asset_id, club_name_snapshot, status, csf_members!csf_participations_member_id_fkey(nickname, community_code)')
    .eq('season_id', seasonId);

  const rows = (participations ?? []) as unknown as ParticipationRow[];
  const assetIds = rows.map((row) => row.logo_asset_id).filter(Boolean) as string[];
  const empty = '00000000-0000-0000-0000-000000000000';
  const { data: assets } = await db
    .from('csf_participation_assets')
    .select('id, storage_path')
    .in('id', assetIds.length > 0 ? assetIds : [empty]);
  const assetMap = new Map((assets ?? []).map((asset) => [asset.id as string, asset.storage_path as string]));

  return rows.map((row) => ({
    participationId: row.id,
    memberId: row.member_id,
    name: row.display_name || row.csf_members?.nickname || 'Player',
    nickname: row.csf_members?.nickname ?? 'Player',
    code: row.csf_members?.community_code ?? '',
    clubName: row.club_name_snapshot,
    logoPath: row.logo_asset_id ? assetMap.get(row.logo_asset_id) ?? null : null,
  })) satisfies ChampionshipTeam[];
}

function toSide(team: ChampionshipTeam | undefined): ChampionshipSide | null {
  if (!team) return null;
  return {
    participationId: team.participationId,
    memberId: team.memberId,
    name: team.name,
    nickname: team.nickname,
    code: team.code,
    clubName: team.clubName,
    logoPath: team.logoPath,
  };
}

export async function loadMatches(seasonId: string, teams: Map<string, ChampionshipTeam>): Promise<ChampionshipMatch[]> {
  const db = csfPublicClient();
  if (!db) return [];

  const { data: matches } = await db
    .from('csf_matches')
    .select('*')
    .eq('season_id', seasonId)
    .order('matchday', { ascending: true, nullsFirst: false })
    .order('bracket_slot', { ascending: true, nullsFirst: false });

  const rows = (matches ?? []) as Array<Record<string, unknown>>;
  const ids = rows.map((row) => row.id as string);
  const empty = '00000000-0000-0000-0000-000000000000';
  const { data: results } = await db
    .from('csf_match_results')
    .select('match_id, home_score, away_score, home_penalties, away_penalties, validated_at')
    .in('match_id', ids.length > 0 ? ids : [empty])
    .eq('is_current', true);
  const resultMap = new Map((results ?? []).map((result) => [result.match_id as string, result]));

  const { data: statsRows } = await db
    .from('csf_match_stats')
    .select('*')
    .in('match_id', ids.length > 0 ? ids : [empty]);
  const statsMap = new Map((statsRows ?? []).map((row) => [row.match_id as string, row]));

  const toStats = (row: Record<string, unknown> | undefined): MatchStats | null => {
    if (!row) return null;
    const side = (prefix: 'home' | 'away') => ({
      shots: (row[`${prefix}_shots`] as number | null) ?? null,
      shotsOnTarget: (row[`${prefix}_shots_on_target`] as number | null) ?? null,
      possession: (row[`${prefix}_possession`] as number | null) ?? null,
      passAccuracy: (row[`${prefix}_pass_accuracy`] as number | null) ?? null,
      fouls: (row[`${prefix}_fouls`] as number | null) ?? null,
      offsides: (row[`${prefix}_offsides`] as number | null) ?? null,
    });
    return { home: side('home'), away: side('away') };
  };

  return rows.map((row) => {
    const result = resultMap.get(row.id as string);
    const status = row.status as CsfMatchStatus;
    const counted = status === 'validated' || status === 'forfeit';
    const shown = counted || status === 'live' || status === 'submitted';
    return {
      id: row.id as string,
      matchday: (row.matchday as number | null) ?? null,
      roundLabel: (row.round_label as string | null) ?? null,
      stage: (row.stage as string) ?? 'league',
      groupName: (row.group_name as string | null) ?? null,
      status,
      scheduledAt: (row.scheduled_at as string | null) ?? null,
      leg: (row.leg as number) ?? 1,
      bracketSlot: (row.bracket_slot as number | null) ?? null,
      home: toSide(teams.get(row.home_participation_id as string)),
      away: toSide(teams.get(row.away_participation_id as string)),
      homeScore: shown && result ? (result.home_score as number) : null,
      awayScore: shown && result ? (result.away_score as number) : null,
      homePenalties: shown && result ? ((result.home_penalties as number | null) ?? null) : null,
      awayPenalties: shown && result ? ((result.away_penalties as number | null) ?? null) : null,
      counted,
      validatedAt: counted && result ? ((result.validated_at as string | null) ?? null) : null,
      stats: toStats(statsMap.get(row.id as string)),
    } satisfies ChampionshipMatch;
  });
}

async function loadPhaseTables(seasonId: string): Promise<PhaseTableView[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data: phases } = await db
    .from('csf_season_phases')
    .select('id, name, ordinal, phase_type, settings')
    .eq('season_id', seasonId)
    .order('ordinal');
  const list = (phases ?? []) as Array<{
    id: string; name: string; ordinal: number; phase_type: string; settings?: Record<string, unknown> | null;
  }>;
  if (list.length === 0) return [];

  const rowsByPhase: Record<string, CsfPhaseStandingRow[]> = {};
  await Promise.all(list.map(async (phase) => {
    const { data } = await db.rpc('csf_phase_standings', { p_phase_id: phase.id });
    rowsByPhase[phase.id] = (data ?? []) as CsfPhaseStandingRow[];
  }));

  const withData = list.filter((phase) =>
    phase.phase_type === 'knockout'
    || phase.phase_type === 'playoff'
    || (rowsByPhase[phase.id] ?? []).length > 0
    || (phase.phase_type === 'group' && Number(phase.settings?.groups ?? 0) > 0));
  return buildPhaseTables(withData, rowsByPhase);
}

// generateMetadata et la page chargent les mêmes données : `cache` évite le double appel.
/** Journée seule : la carte de partage n'a pas besoin du classement ni des phases. */
export async function loadMatchdayMatches(seasonId: string, matchday: number): Promise<ChampionshipMatch[]> {
  const teams = await loadTeams(seasonId);
  const teamMap = new Map(teams.map((team) => [team.participationId, team]));
  const matches = await loadMatches(seasonId, teamMap);
  return matches.filter((match) => match.matchday === matchday);
}

export const loadChampionshipPage = cache(async function loadChampionshipPage(
  slug: string,
  requestedSeason?: string,
): Promise<ChampionshipPageData | null> {
  try {
    return await buildChampionshipPage(slug, requestedSeason);
  } catch (error) {
    await recordCsfIncident('championship-page', error, { slug, season: requestedSeason ?? null });
    throw error;
  }
});

async function buildChampionshipPage(
  slug: string,
  requestedSeason?: string,
): Promise<ChampionshipPageData | null> {
  const championship = await getChampionshipBySlug(slug);
  if (!championship) return null;

  const seasons = sortSeasons(await listSeasons(championship.id));
  const season = pickSeason(seasons, requestedSeason);
  if (!season) {
    return {
      championship,
      seasons,
      season: null,
      teams: [],
      standings: [],
      matches: [],
      rounds: [],
      summary: buildSeasonSummary([], 0),
      scorers: [],
      defences: [],
      phases: [],
      finalRanking: [],
      zoneLegend: [],
      lineup: buildLineup([], []),
      lineupMatchday: null,
      podium: [],
      archived: false,
    };
  }

  const [teams, standings, phases, finalRanking, championshipList] = await Promise.all([
    loadTeams(season.id),
    getSeasonStandings(season.id),
    loadPhaseTables(season.id),
    getSeasonFinalRanking(season.id),
    listChampionships(),
  ]);

  const teamMap = new Map(teams.map((team) => [team.participationId, team]));
  const matches = await loadMatches(season.id, teamMap);

  const db = csfPublicClient();
  let zoneRules: ZoneRule[] = [];
  if (db) {
    const { data } = await db
      .from('csf_championship_qualification_rules')
      .select('position_from, position_to, qualification_type, target_championship_id')
      .eq('source_championship_id', championship.id)
      .eq('active', true)
      .order('priority');
    zoneRules = (data ?? []) as typeof zoneRules;
  }
  const championshipNames = Object.fromEntries(championshipList.map((item) => [item.id, item.name]));
  const zonesByPosition = applyLeagueZones(buildZones(zoneRules, championshipNames), {
    participants: standings.length,
    continental: competitionAccent(championship) === 'champions',
  });

  const standingsView = buildStandingViews(standings, matches, zonesByPosition);
  const zoneLegend = Array.from(
    new Map(
      Object.values(zonesByPosition).flat().map((zone) => [zone.label, zone]),
    ).values(),
  );

  const podium: Array<{ position: number; name: string; code: string; logoPath: string | null }> = [];
  const podiumSeats: Array<[number, string | null]> = [
    [1, season.champion_participation_id],
    [2, season.runner_up_participation_id],
    [3, season.third_place_participation_id],
  ];
  for (const [position, participationId] of podiumSeats) {
    const team = participationId ? teamMap.get(participationId) : undefined;
    if (team) podium.push({ position, name: team.name, code: team.code, logoPath: team.logoPath });
  }

  const lineupDay = lineupMatchday(matches);
  // Une ligue à dix peut doubler son meilleur player ; la LdC, à 24, jamais.
  const lineup = buildXiFromMatches(matches, lineupDay, {
    maxPerPlayer: isChampionsLeague(championship) ? 1 : 2,
  });

  const finalRankingView: FinalRankingView[] = finalRanking.map((row) => ({
    ...row,
    team: teamMap.get(row.participation_id) ?? null,
  }));

  return {
    championship,
    seasons,
    season,
    teams,
    standings: standingsView,
    matches,
    rounds: splitRounds(matches),
    summary: buildSeasonSummary(matches, standings.length),
    scorers: buildScorers(standingsView),
    defences: buildDefences(standingsView),
    phases,
    finalRanking: finalRankingView,
    zoneLegend,
    lineup,
    lineupMatchday: lineupDay,
    podium,
    archived: season.status === 'archived' || season.status === 'completed',
  };
}
