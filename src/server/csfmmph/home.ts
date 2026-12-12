import type { SupabaseClient } from '@supabase/supabase-js';
import type { CsfMember, CsfRecord, CsfSeason } from '@/lib/csfmmph/types';
import { csfPublicClient } from './client';

export type MatchCard = {
  id: string;
  seasonId: string;
  seasonLabel: string;
  championshipName: string;
  championshipSlug: string;
  roundLabel: string | null;
  matchday: number | null;
  status: string;
  scheduledAt: string | null;
  home: { name: string; club: string | null; logo: string | null } | null;
  away: { name: string; club: string | null; logo: string | null } | null;
  homeScore: number | null;
  awayScore: number | null;
};

type MatchRow = {
  id: string;
  season_id: string;
  round_label: string | null;
  matchday: number | null;
  status: string;
  scheduled_at: string | null;
  home_participation_id: string | null;
  away_participation_id: string | null;
  csf_seasons?: {
    label?: string;
    csf_championships?: { name?: string; slug?: string } | null;
  } | null;
};

async function hydrateMatches(db: SupabaseClient, rows: MatchRow[]): Promise<MatchCard[]> {
  if (rows.length === 0) return [];
  const participationIds = Array.from(new Set(
    rows.flatMap((row) => [row.home_participation_id, row.away_participation_id]).filter(Boolean) as string[],
  ));
  const matchIds = rows.map((row) => row.id);
  const empty = '00000000-0000-0000-0000-000000000000';

  const [{ data: participations }, { data: results }] = await Promise.all([
    db.from('csf_participations')
      .select('id, member_id, logo_asset_id, club_name_snapshot, csf_members!csf_participations_member_id_fkey(nickname)')
      .in('id', participationIds.length ? participationIds : [empty]),
    db.from('csf_match_results')
      .select('match_id, home_score, away_score')
      .in('match_id', matchIds.length ? matchIds : [empty])
      .eq('is_current', true),
  ]);

  const assetIds = (participations ?? [])
    .map((p) => p.logo_asset_id)
    .filter(Boolean) as string[];
  const { data: assets } = await db
    .from('csf_participation_assets')
    .select('id, storage_path')
    .in('id', assetIds.length ? assetIds : [empty]);

  const assetMap = new Map((assets ?? []).map((a) => [a.id, a.storage_path as string]));
  const partMap = new Map((participations ?? []).map((p) => [p.id, p]));
  const resultMap = new Map((results ?? []).map((r) => [r.match_id, r]));

  const side = (id: string | null) => {
    if (!id) return null;
    const participation = partMap.get(id);
    if (!participation) return null;
    const member = participation.csf_members as { nickname?: string } | null;
    return {
      name: member?.nickname ?? 'Player',
      club: (participation.club_name_snapshot as string | null) ?? null,
      logo: participation.logo_asset_id ? assetMap.get(participation.logo_asset_id) ?? null : null,
    };
  };

  return rows.map((row) => ({
    id: row.id,
    seasonId: row.season_id,
    seasonLabel: row.csf_seasons?.label ?? '',
    championshipName: row.csf_seasons?.csf_championships?.name ?? '',
    championshipSlug: row.csf_seasons?.csf_championships?.slug ?? '',
    roundLabel: row.round_label,
    matchday: row.matchday,
    status: row.status,
    scheduledAt: row.scheduled_at,
    home: side(row.home_participation_id),
    away: side(row.away_participation_id),
    homeScore: resultMap.get(row.id)?.home_score ?? null,
    awayScore: resultMap.get(row.id)?.away_score ?? null,
  }));
}

export async function listUpcomingMatches(limit = 6): Promise<MatchCard[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_matches')
    .select('*, csf_seasons(label, csf_championships(name, slug))')
    .in('status', ['scheduled', 'pending', 'postponed'])
    .order('scheduled_at', { ascending: true, nullsFirst: false })
    .limit(limit);
  return hydrateMatches(db, (data ?? []) as MatchRow[]);
}

export async function listRecentResults(limit = 6): Promise<MatchCard[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_matches')
    .select('*, csf_seasons(label, csf_championships(name, slug))')
    .in('status', ['validated', 'forfeit'])
    .order('updated_at', { ascending: false })
    .limit(limit);
  return hydrateMatches(db, (data ?? []) as MatchRow[]);
}

export async function listSeasonMatches(seasonId: string): Promise<MatchCard[]> {
  const db = csfPublicClient();
  if (!db) return [];
  const { data } = await db
    .from('csf_matches')
    .select('*, csf_seasons(label, csf_championships(name, slug))')
    .eq('season_id', seasonId)
    .order('matchday', { ascending: true, nullsFirst: false })
    .order('bracket_slot', { ascending: true, nullsFirst: false });
  return hydrateMatches(db, (data ?? []) as MatchRow[]);
}

export async function getPlatformStats() {
  const db = csfPublicClient();
  if (!db) return { members: 0, championships: 0, matches: 0, seasons: 0 };
  const [members, championships, matches, seasons] = await Promise.all([
    db.from('csf_members').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    db.from('csf_championships').select('*', { count: 'exact', head: true }),
    db.from('csf_matches').select('*', { count: 'exact', head: true }).in('status', ['validated', 'forfeit']),
    db.from('csf_seasons').select('*', { count: 'exact', head: true }).in('status', ['completed', 'archived']),
  ]);
  return {
    members: members.count ?? 0,
    championships: championships.count ?? 0,
    matches: matches.count ?? 0,
    seasons: seasons.count ?? 0,
  };
}

export async function listLatestChampions(limit = 4) {
  const db = csfPublicClient();
  if (!db) return [] as { season: CsfSeason; member: CsfMember | null; logo: string | null; championshipName: string }[];
  const { data: seasons } = await db
    .from('csf_seasons')
    .select('*')
    .not('champion_participation_id', 'is', null)
    .order('closed_at', { ascending: false })
    .limit(limit);
  const rows = (seasons ?? []) as CsfSeason[];
  if (rows.length === 0) return [];

  const participationIds = rows.map((s) => s.champion_participation_id).filter(Boolean) as string[];
  const championshipIds = Array.from(new Set(rows.map((s) => s.championship_id)));
  const empty = '00000000-0000-0000-0000-000000000000';

  const [{ data: parts }, { data: championships }] = await Promise.all([
    db.from('csf_participations')
      .select('id, member_id, logo_asset_id, csf_members!csf_participations_member_id_fkey(*)')
      .in('id', participationIds.length ? participationIds : [empty]),
    db.from('csf_championships').select('id, name').in('id', championshipIds.length ? championshipIds : [empty]),
  ]);

  const assetIds = (parts ?? []).map((p) => p.logo_asset_id).filter(Boolean) as string[];
  const { data: assets } = await db
    .from('csf_participation_assets')
    .select('id, storage_path')
    .in('id', assetIds.length ? assetIds : [empty]);

  const assetMap = new Map((assets ?? []).map((a) => [a.id, a.storage_path as string]));
  const partMap = new Map((parts ?? []).map((p) => [p.id, p]));
  const champMap = new Map((championships ?? []).map((c) => [c.id, c.name as string]));

  return rows.map((season) => {
    const participation = season.champion_participation_id ? partMap.get(season.champion_participation_id) : null;
    return {
      season,
      member: (participation?.csf_members as unknown as CsfMember) ?? null,
      logo: participation?.logo_asset_id ? assetMap.get(participation.logo_asset_id) ?? null : null,
      championshipName: champMap.get(season.championship_id) ?? '',
    };
  });
}

export async function listRecordHolders(limit = 4) {
  const db = csfPublicClient();
  if (!db) return [] as { record: CsfRecord; member: CsfMember | null }[];
  const { data: records } = await db
    .from('csf_records')
    .select('*')
    .in('code', ['most_titles', 'most_wins', 'most_goals', 'best_win_rate'])
    .order('value', { ascending: false })
    .limit(limit);
  const rows = (records ?? []) as CsfRecord[];
  const memberIds = rows.map((r) => r.holder_member_id).filter(Boolean) as string[];
  const empty = '00000000-0000-0000-0000-000000000000';
  const { data: members } = await db
    .from('csf_members')
    .select('*')
    .in('id', memberIds.length ? memberIds : [empty]);
  const map = new Map((members ?? []).map((m) => [m.id, m as CsfMember]));
  return rows.map((record) => ({
    record,
    member: record.holder_member_id ? map.get(record.holder_member_id) ?? null : null,
  }));
}
