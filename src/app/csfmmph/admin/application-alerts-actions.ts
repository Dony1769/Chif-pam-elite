'use server';

import { csfServerClient } from '@/server/csfmmph/client';
import { getCsfSession } from '@/server/csfmmph/session';

export type ApplicationAlertItem = {
  id: string;
  status: string;
  nickname: string;
  code: string;
  club: string | null;
  championshipId: string;
  championship: string;
  seasonId: string;
  seasonLabel: string;
  createdAt: string;
};

type AlertRow = {
  id: string;
  status: string;
  created_at: string;
  season_id: string;
  csf_members: { nickname?: string; community_code?: string } | null;
  csf_clubs: { name?: string } | null;
  csf_seasons: {
    label?: string;
    championship_id?: string;
    csf_championships: { name?: string } | null;
  } | null;
};

/** Candidatures à traiter, pour la superposition d'alertes des ADM. */
export async function pendingApplicationAlertsAction(): Promise<ApplicationAlertItem[]> {
  const session = await getCsfSession();
  if (!session || (!session.isStaff && session.championshipIds.length === 0)) return [];

  const supabase = await csfServerClient();
  const { data } = await supabase
    .from('csf_season_applications')
    .select('id, status, created_at, season_id, csf_members!csf_season_applications_member_id_fkey(nickname, community_code), csf_clubs(name), csf_seasons(label, championship_id, csf_championships(name))')
    .in('status', ['pending', 'waitlisted'])
    .neq('member_id', session.member.id)
    .order('created_at', { ascending: false })
    .limit(12);

  return ((data ?? []) as unknown as AlertRow[]).map((row) => ({
    id: row.id,
    status: row.status,
    nickname: row.csf_members?.nickname ?? 'Player',
    code: row.csf_members?.community_code ?? '',
    club: row.csf_clubs?.name ?? null,
    championshipId: row.csf_seasons?.championship_id ?? '',
    championship: row.csf_seasons?.csf_championships?.name ?? 'Compétition',
    seasonId: row.season_id,
    seasonLabel: row.csf_seasons?.label ?? '',
    createdAt: row.created_at,
  }));
}
