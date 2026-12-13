import type { SupabaseClient } from '@supabase/supabase-js';
import { isMainChampionship } from '@/lib/csfmmph/cycle';

type ChampionshipRef = {
  kind?: string | null;
  tier?: number | null;
  name?: string | null;
  category?: string | null;
} | null;
type SeasonRef = {
  id: string;
  label: string;
  start_date: string | null;
  end_date: string | null;
  status?: string | null;
  csf_championships?: ChampionshipRef | ChampionshipRef[];
};

// Une saison terminée ne bloque plus : seul un engagement en cours compte.
const OPEN_SEASON_STATUSES = ['draft', 'registration', 'scheduled', 'running', 'ready_to_close', 'suspended'];

function championshipOf(season: SeasonRef): ChampionshipRef {
  const value = season.csf_championships;
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

function isPrincipalLeague(season: SeasonRef) {
  const championship = championshipOf(season);
  return championship?.kind === 'league' && championship.tier === 1;
}

function overlaps(left: SeasonRef, right: SeasonRef) {
  if (left.start_date && left.end_date && right.start_date && right.end_date) {
    return left.start_date <= right.end_date && right.start_date <= left.end_date;
  }
  return left.label.trim().toLowerCase() === right.label.trim().toLowerCase();
}

function conflictMessage(target: SeasonRef, other: SeasonRef) {
  const championship = championshipOf(other);
  return `Ce player est déjà engagé dans ${championship?.name ?? 'un championnat principal'} (${other.label}) sur la même période. Un player ne peut disputer qu’un championnat principal par saison.`;
}

async function loadSeason(supabase: SupabaseClient, seasonId: string) {
  const { data } = await supabase
    .from('csf_seasons')
    .select('id, label, start_date, end_date, csf_championships(kind, tier, name, category)')
    .eq('id', seasonId)
    .maybeSingle();
  return (data as SeasonRef | null) ?? null;
}

export async function principalLeagueConflict(
  supabase: SupabaseClient,
  seasonId: string,
  memberId: string,
): Promise<string | null> {
  const target = await loadSeason(supabase, seasonId);
  if (!target || !isPrincipalLeague(target)) return null;

  const [{ data: participations }, { data: applications }] = await Promise.all([
    supabase.from('csf_participations').select('season_id').eq('member_id', memberId).eq('status', 'active').neq('season_id', seasonId),
    supabase
      .from('csf_season_applications')
      .select('season_id')
      .eq('member_id', memberId)
      .in('status', ['pending', 'accepted', 'waitlisted'])
      .neq('season_id', seasonId),
  ]);

  const otherIds = [...new Set([
    ...(participations ?? []).map((row) => row.season_id as string),
    ...(applications ?? []).map((row) => row.season_id as string),
  ])].filter(Boolean);
  if (otherIds.length === 0) return null;

  const { data: others } = await supabase
    .from('csf_seasons')
    .select('id, label, start_date, end_date, csf_championships(kind, tier, name, category)')
    .in('id', otherIds);
  for (const other of (others ?? []) as SeasonRef[]) {
    if (isPrincipalLeague(other) && overlaps(target, other)) {
      return conflictMessage(target, other);
    }
  }
  return null;
}

export async function principalLeagueConflicts(
  supabase: SupabaseClient,
  seasonId: string,
  memberIds: string[],
): Promise<Map<string, string>> {
  const conflicts = new Map<string, string>();
  if (memberIds.length === 0) return conflicts;
  const target = await loadSeason(supabase, seasonId);
  if (!target || !isPrincipalLeague(target)) return conflicts;

  const [{ data: participations }, { data: applications }] = await Promise.all([
    supabase
      .from('csf_participations')
      .select('member_id, season_id')
      .in('member_id', memberIds)
      .eq('status', 'active')
      .neq('season_id', seasonId),
    supabase
      .from('csf_season_applications')
      .select('member_id, season_id')
      .in('member_id', memberIds)
      .in('status', ['pending', 'accepted', 'waitlisted'])
      .neq('season_id', seasonId),
  ]);

  const rows = [
    ...(participations ?? []).map((row) => ({ memberId: row.member_id as string, seasonId: row.season_id as string })),
    ...(applications ?? []).map((row) => ({ memberId: row.member_id as string, seasonId: row.season_id as string })),
  ];
  const otherIds = [...new Set(rows.map((row) => row.seasonId))];
  if (otherIds.length === 0) return conflicts;

  const { data: others } = await supabase
    .from('csf_seasons')
    .select('id, label, start_date, end_date, csf_championships(kind, tier, name, category)')
    .in('id', otherIds);
  const otherMap = new Map(((others ?? []) as SeasonRef[]).map((season) => [season.id, season]));

  for (const row of rows) {
    const other = otherMap.get(row.seasonId);
    if (!other || !isPrincipalLeague(other) || !overlaps(target, other)) continue;
    if (!conflicts.has(row.memberId)) conflicts.set(row.memberId, conflictMessage(target, other));
  }
  return conflicts;
}

/* --------------------------------------------------------------------------
   Engagement unique : un player ne peut avoir qu'une participation active ou
   une candidature en cours (en attente, acceptée, liste d'attente) sur une
   période donnée. La règle s'applique à tous les championnats.
   -------------------------------------------------------------------------- */

export type EngagementSource = 'participation' | 'application';

export type SeasonEngagement = {
  source: EngagementSource;
  status: string;
  seasonId: string;
  seasonLabel: string;
  championshipName: string;
};

type EngagementCandidate = {
  source: EngagementSource;
  status: string;
  season: SeasonRef;
};

const ENGAGEMENT_PRIORITY: Record<string, number> = {
  'participation:active': 0,
  'application:accepted': 1,
  'application:pending': 2,
  'application:waitlisted': 3,
};

function priority(candidate: EngagementCandidate) {
  return ENGAGEMENT_PRIORITY[`${candidate.source}:${candidate.status}`] ?? 9;
}

export function pickEngagement(
  target: SeasonRef,
  candidates: EngagementCandidate[],
): SeasonEngagement | null {
  if (!target) return null;
  const relevant = candidates
    .filter((candidate) => candidate.season && candidate.season.id !== target.id)
    // La LdC et le barrage se jouent en plus de la ligue : ils ne comptent pas
    // comme un engagement qui bloquerait une candidature.
    .filter((candidate) => isMainChampionship(championshipOf(candidate.season) ?? {}))
    .filter((candidate) => overlaps(target, candidate.season))
    .sort((left, right) => priority(left) - priority(right));
  const best = relevant[0];
  if (!best) return null;
  return {
    source: best.source,
    status: best.status,
    seasonId: best.season!.id,
    seasonLabel: best.season!.label,
    championshipName: championshipOf(best.season)?.name ?? 'un championnat',
  };
}

export function engagementMessage(engagement: SeasonEngagement): string {
  const where = `${engagement.championshipName} (saison ${engagement.seasonLabel})`;
  if (engagement.source === 'participation') {
    return `Vous êtes déjà engagé dans ${where} : un player ne peut disputer qu’un championnat à la fois. Aucune autre candidature n’est acceptée.`;
  }
  if (engagement.status === 'accepted') {
    return `Votre candidature est déjà acceptée dans ${where} : un player ne peut disputer qu’un championnat à la fois.`;
  }
  if (engagement.status === 'waitlisted') {
    return `Vous êtes sur la liste d’attente de ${where} : retirez cette candidature ou attendez la décision avant d’en déposer une autre.`;
  }
  return `Vous avez déjà une candidature en attente dans ${where} : retirez-la ou attendez la décision avant d’en déposer une autre.`;
}

export function engagementTitle(engagement: SeasonEngagement): string {
  if (engagement.source === 'participation') return 'Déjà engagé cette saison';
  if (engagement.status === 'accepted') return 'Candidature déjà acceptée';
  return 'Candidature déjà en cours';
}

export async function activeEngagement(
  supabase: SupabaseClient,
  seasonId: string,
  memberId: string,
): Promise<SeasonEngagement | null> {
  const target = await loadSeason(supabase, seasonId);
  if (!target) return null;
  // Les coupes hors cycle et les sélections se jouent en parallèle des ligues.
  if (!isMainChampionship(championshipOf(target) ?? {})) return null;

  const [{ data: participations }, { data: applications }] = await Promise.all([
    supabase
      .from('csf_participations')
      .select('season_id')
      .eq('member_id', memberId)
      .eq('status', 'active')
      .neq('season_id', seasonId),
    supabase
      .from('csf_season_applications')
      .select('season_id, status')
      .eq('member_id', memberId)
      .in('status', ['pending', 'accepted', 'waitlisted'])
      .neq('season_id', seasonId),
  ]);

  const seasonIds = [...new Set([
    ...(participations ?? []).map((row) => row.season_id as string),
    ...(applications ?? []).map((row) => row.season_id as string),
  ])].filter(Boolean);
  if (seasonIds.length === 0) return null;

  const { data: seasons } = await supabase
    .from('csf_seasons')
    .select('id, label, start_date, end_date, status, csf_championships(kind, tier, name, category)')
    .in('id', seasonIds);
  const seasonMap = new Map(
    ((seasons ?? []) as SeasonRef[])
      .filter((season) => OPEN_SEASON_STATUSES.includes(season.status ?? ''))
      .map((season) => [season.id, season]),
  );

  const candidates: EngagementCandidate[] = [
    ...(participations ?? []).map((row) => ({
      source: 'participation' as const,
      status: 'active',
      season: seasonMap.get(row.season_id as string) ?? null,
    })),
    ...(applications ?? []).map((row) => ({
      source: 'application' as const,
      status: row.status as string,
      season: seasonMap.get(row.season_id as string) ?? null,
    })),
  ].filter((candidate) => candidate.season !== null) as EngagementCandidate[];

  return pickEngagement(target, candidates);
}
