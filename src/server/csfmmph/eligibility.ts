import type { SupabaseClient } from '@supabase/supabase-js';

type ChampionshipRef = { kind?: string | null; tier?: number | null; name?: string | null } | null;
type SeasonRef = {
  id: string;
  label: string;
  start_date: string | null;
  end_date: string | null;
  csf_championships?: ChampionshipRef | ChampionshipRef[];
};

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
    .select('id, label, start_date, end_date, csf_championships(kind, tier, name)')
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
    .select('id, label, start_date, end_date, csf_championships(kind, tier, name)')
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
    .select('id, label, start_date, end_date, csf_championships(kind, tier, name)')
    .in('id', otherIds);
  const otherMap = new Map(((others ?? []) as SeasonRef[]).map((season) => [season.id, season]));

  for (const row of rows) {
    const other = otherMap.get(row.seasonId);
    if (!other || !isPrincipalLeague(other) || !overlaps(target, other)) continue;
    if (!conflicts.has(row.memberId)) conflicts.set(row.memberId, conflictMessage(target, other));
  }
  return conflicts;
}
