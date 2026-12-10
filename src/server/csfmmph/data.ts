import type {
  CsfChampionship, CsfMatch, CsfMember, CsfParticipation, CsfRecord,
  CsfSeason, CsfStandingRow, CsfTrophyAward,
} from '@/lib/csfmmph/types';
import { csfPublicClient } from './client';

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
  const { data } = await db.rpc('csf_season_standings', { p_season_id: seasonId });
  return (data ?? []) as CsfStandingRow[];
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
    .select('*, csf_members(nickname, community_code, avatar_path)')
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
    .select('*, csf_members(nickname, community_code), csf_participation_assets(storage_path)')
    .eq('id', participationId)
    .maybeSingle();
  return data;
}
