import type {
  CsfAdminBadge, CsfAdminHierarchyRow, CsfChampionship, CsfClub, CsfFinalRankingRow, CsfMatch, CsfMember, CsfParticipation,
  CsfPhaseEntry, CsfPhaseGroup, CsfPhaseStandingRow, CsfQualification, CsfQualificationRule,
  CsfRecord, CsfSeason, CsfSeasonApplication, CsfSeasonPhase, CsfSeasonRegistrationSettings,
  CsfStandingRow, CsfTie, CsfTrophyAward,
} from '@/lib/csfmmph/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { csfPublicClient, csfServerClient } from './client';

export async function listAdminBadges(): Promise<Record<string, CsfAdminBadge>> {
  const db = csfPublicClient();
  if (!db) return {};
  const { data } = await db.from('csf_admin_badges').select('member_id, role');
  const badges: Record<string, CsfAdminBadge> = {};
  for (const row of (data ?? []) as Array<{ member_id: string; role: CsfAdminBadge }>) {
    badges[row.member_id] = row.role;
  }
  return badges;
}

export async function listAdminHierarchy(): Promise<CsfAdminHierarchyRow[]> {
  const db = await csfServerClient();
  const { data } = await db.rpc('csf_admin_hierarchy');
  return (data ?? []) as CsfAdminHierarchyRow[];
}

export async function listChampionships(): Promise<CsfChampionship[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db.from('csf_championships').select('*').order('name');
  return (data ?? []) as CsfChampionship[];
}

export async function getChampionshipBySlug(slug: string): Promise<CsfChampionship | null> {
  const db = csfPublicClient();
  if (!db) return null;
  const { data } = await db.from('csf_championships').select('*').eq('slug', slug).maybeSingle();
  return (data as CsfChampionship) ?? null;
}

export async function getChampionshipById(id: string): Promise<CsfChampionship | null> {
  const db = csfPublicClient();
  if (!db) return null;
  const { data } = await db.from('csf_championships').select('*').eq('id', id).maybeSingle();
  return (data as CsfChampionship) ?? null;
}

export async function listSeasons(championshipId?: string): Promise<CsfSeason[]> {
  const db = csfPublicClient();
  if (!db) return [];
  let query = db.from('csf_seasons').select('*').order('label', { ascending: false });
  if (championshipId) query = query.eq('championship_id', championshipId);
  const { data } = await query;
  return (data ?? []) as CsfSeason[];
}

export async function getSeason(id: string): Promise<CsfSeason | null> {
  const db = csfPublicClient();
  if (!db) return null;
  const { data } = await db.from('csf_seasons').select('*').eq('id', id).maybeSingle();
  return (data as CsfSeason) ?? null;
}

export async function getSeasonStandings(seasonId: string): Promise<CsfStandingRow[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const [{ data }, { data: participations }] = await Promise.all([
    db.rpc('csf_season_standings', { p_season_id: seasonId }),
    db.from('csf_participations').select('id, club_name_snapshot').eq('season_id', seasonId),
  ]);
  const clubNames = new Map(
    (participations ?? []).map((row) => [row.id as string, (row.club_name_snapshot as string | null) ?? null]),
  );
  return ((data ?? []) as CsfStandingRow[]).map((row) => ({
    ...row,
    club_name: clubNames.get(row.participation_id) ?? null,
  }));
}

export async function listSeasonMatches(seasonId: string): Promise<CsfMatch[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_matches')
    .select('*')
    .eq('season_id', seasonId)
    .order('matchday', { ascending: true, nullsFirst: false })
    .order('bracket_slot', { ascending: true, nullsFirst: false });
  return (data ?? []) as CsfMatch[];
}

export async function getMatch(id: string): Promise<CsfMatch | null> {
  const db = csfPublicClient();
  if (!db) return null;
  const { data } = await db.from('csf_matches').select('*').eq('id', id).maybeSingle();
  return (data as CsfMatch) ?? null;
}

export async function getMatchResult(matchId: string) {
  const db = csfPublicClient();
  if (!db) return null;
  const { data } = await db
    .from('csf_match_results')
    .select('*')
    .eq('match_id', matchId)
    .eq('is_current', true)
    .maybeSingle();
  return data;
}

export async function getMemberByCode(code: string): Promise<CsfMember | null> {
  const db = csfPublicClient();
  if (!db) return null;
  const raw = decodeURIComponent(code).trim();
  const { data: byCode } = await db
    .from('csf_members')
    .select('*')
    .eq('community_code', raw.toUpperCase())
    .maybeSingle();
  if (byCode) return byCode as CsfMember;

  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (!normalized) return null;
  const { data: byNickname } = await db
    .from('csf_members')
    .select('*')
    .eq('nickname_normalized', normalized)
    .maybeSingle();
  return (byNickname as CsfMember) ?? null;
}

export async function listMembers(search?: string): Promise<CsfMember[]> {
  const db = csfPublicClient();
  if (!db) return [];
  let query = db.from('csf_members').select('*').eq('status', 'active').order('nickname').limit(200);
  if (search) query = query.ilike('nickname', `%${search}%`);
  const { data } = await query;
  return (data ?? []) as CsfMember[];
}

export async function listMemberParticipations(memberId: string): Promise<CsfParticipation[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_participations')
    .select('*')
    .eq('member_id', memberId)
    .order('joined_at', { ascending: false });
  return (data ?? []) as CsfParticipation[];
}

export async function getSeasonLabels(ids: string[]) {
  const db = csfPublicClient();
  if (!db || ids.length === 0) return [] as CsfSeason[];
  const { data } = await db.from('csf_seasons').select('*').in('id', ids);
  return (data ?? []) as CsfSeason[];
}

export async function listMemberAwards(memberId: string) {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_trophy_awards')
    .select('*, csf_trophies(*), csf_seasons(label, championship_id)')
    .eq('member_id', memberId)
    .order('awarded_at', { ascending: false });
  return data ?? [];
}

export async function listMemberEvents(memberId: string) {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_member_events')
    .select('*')
    .eq('member_id', memberId)
    .order('occurred_at', { ascending: false })
    .limit(60);
  return data ?? [];
}

export async function listRecords(): Promise<CsfRecord[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db.from('csf_records').select('*').order('code');
  return (data ?? []) as CsfRecord[];
}

export async function listHallOfFame() {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_hall_of_fame')
    .select('*, csf_members!csf_hall_of_fame_member_id_fkey(nickname, community_code, avatar_path)')
    .order('induction_year', { ascending: false });
  return data ?? [];
}

export async function listAnnouncements(limit = 20) {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_announcements')
    .select('*')
    .eq('status', 'published')
    .order('published_at', { ascending: false })
    .limit(limit);
  return data ?? [];
}

export async function getAnnouncement(slug: string) {
  const db = csfPublicClient();
  if (!db) return null;
  const { data } = await db
    .from('csf_announcements')
    .select('*')
    .eq('slug', slug)
    .eq('status', 'published')
    .maybeSingle();
  return data;
}

export async function listTrophyAwards(limit = 60): Promise<CsfTrophyAward[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_trophy_awards')
    .select('*')
    .order('awarded_at', { ascending: false })
    .limit(limit);
  return (data ?? []) as CsfTrophyAward[];
}

export async function getSeasonArchive(seasonId: string) {
  const db = csfPublicClient();
  if (!db) return null;
  const { data } = await db.from('csf_season_archives').select('*').eq('season_id', seasonId).maybeSingle();
  return data;
}

export async function listChampionshipSeasonsWithChampions(championshipId: string) {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_seasons')
    .select('*')
    .eq('championship_id', championshipId)
    .neq('status', 'draft')
    .order('label', { ascending: false });
  return (data ?? []) as CsfSeason[];
}

export async function getParticipationWithMember(participationId: string) {
  const db = csfPublicClient();
  if (!db) return null;
  const { data } = await db
    .from('csf_participations')
    .select('*, csf_members!csf_participations_member_id_fkey(nickname, community_code), csf_participation_assets(storage_path)')
    .eq('id', participationId)
    .maybeSingle();
  return data;
}

export async function listClubs(includeInactive = false): Promise<CsfClub[]> {
  const db = csfPublicClient();
  if (!db) return [];
  let query = db.from('csf_clubs').select('*').order('name');
  if (!includeInactive) query = query.eq('active', true);
  const { data } = await query;
  return (data ?? []) as CsfClub[];
}

export async function getSeasonRegistration(seasonId: string): Promise<CsfSeasonRegistrationSettings | null> {
  const db = csfPublicClient();
  if (!db) return null;
  const { data } = await db.from('csf_season_registration_settings').select('*').eq('season_id', seasonId).maybeSingle();
  return (data as CsfSeasonRegistrationSettings) ?? null;
}

export async function listSeasonClubs(seasonId: string): Promise<CsfClub[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_season_clubs')
    .select('csf_clubs(*)')
    .eq('season_id', seasonId)
    .eq('active', true);
  return (data ?? [])
    .map((row) => (row as unknown as { csf_clubs?: CsfClub | null }).csf_clubs)
    .filter((club): club is CsfClub => Boolean(club));
}

export async function listApplications(seasonId?: string): Promise<CsfSeasonApplication[]> {
  const db = csfPublicClient();
  if (!db) return [];
  let query = db
    .from('csf_season_applications')
    .select('*, csf_members!csf_season_applications_member_id_fkey(nickname, community_code), csf_clubs(name, logo_path), csf_seasons(label, championship_id)')
    .order('created_at', { ascending: false });
  if (seasonId) query = query.eq('season_id', seasonId);
  const { data } = await query;
  return (data ?? []) as CsfSeasonApplication[];
}

/**
 * Candidatures à traiter visibles par l'utilisateur courant (RLS : personnel et
 * ADM de championnat sur leur périmètre). Sert au badge de la barre de navigation.
 */
export async function countPendingApplications(memberId: string): Promise<number> {
  const db = await csfServerClient();
  const { count } = await db
    .from('csf_season_applications')
    .select('id', { count: 'exact', head: true })
    .in('status', ['pending', 'waitlisted'])
    .neq('member_id', memberId);
  return count ?? 0;
}

export async function listSeasonAvailableClubs(seasonId: string): Promise<CsfClub[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db.rpc('csf_season_available_clubs', { p_season_id: seasonId });
  return (data ?? []) as CsfClub[];
}

export async function listMemberApplications(
  memberId: string,
  client?: SupabaseClient | null,
): Promise<CsfSeasonApplication[]> {
  const db = client ?? csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_season_applications')
    .select('*, csf_clubs(name, logo_path), csf_seasons(label, championship_id)')
    .eq('member_id', memberId)
    .order('created_at', { ascending: false });
  return (data ?? []) as CsfSeasonApplication[];
}

export async function listSeasonPhases(seasonId: string): Promise<CsfSeasonPhase[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db.from('csf_season_phases').select('*').eq('season_id', seasonId).order('ordinal');
  return (data ?? []) as CsfSeasonPhase[];
}

export async function listPhaseGroups(phaseId: string): Promise<CsfPhaseGroup[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db.from('csf_phase_groups').select('*').eq('phase_id', phaseId).order('ordinal');
  return (data ?? []) as CsfPhaseGroup[];
}

export async function listPhaseEntries(phaseId: string): Promise<CsfPhaseEntry[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db.from('csf_phase_entries').select('*').eq('phase_id', phaseId).order('created_at');
  return (data ?? []) as CsfPhaseEntry[];
}

export async function listSeasonTies(seasonId: string): Promise<CsfTie[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_ties')
    .select('*, csf_season_phases!inner(season_id)')
    .eq('csf_season_phases.season_id', seasonId)
    .order('round_no')
    .order('bracket_slot');
  return (data ?? []) as CsfTie[];
}

export async function getPhaseStandings(phaseId: string): Promise<CsfPhaseStandingRow[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db.rpc('csf_phase_standings', { p_phase_id: phaseId });
  return (data ?? []) as CsfPhaseStandingRow[];
}

export async function getSeasonFinalRanking(seasonId: string): Promise<CsfFinalRankingRow[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_season_final_ranking')
    .select('*')
    .eq('season_id', seasonId)
    .order('position');
  return (data ?? []) as CsfFinalRankingRow[];
}

export async function listQualificationRules(): Promise<CsfQualificationRule[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db.from('csf_championship_qualification_rules').select('*').eq('active', true).order('priority');
  return (data ?? []) as CsfQualificationRule[];
}

export async function listMemberQualifications(memberId: string): Promise<CsfQualification[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_qualifications')
    .select('*')
    .eq('member_id', memberId)
    .order('created_at', { ascending: false });
  return (data ?? []) as CsfQualification[];
}

export async function listSeasonApplicationsForAdmin(seasonId?: string) {
  const db = csfPublicClient();
  if (!db) return [];
  let query = db
    .from('csf_season_applications')
    .select('*, csf_members!csf_season_applications_member_id_fkey(nickname, community_code), csf_clubs(name), csf_seasons(label, championship_id)')
    .order('created_at', { ascending: false });
  if (seasonId) query = query.eq('season_id', seasonId);
  const { data } = await query;
  return data ?? [];
}
