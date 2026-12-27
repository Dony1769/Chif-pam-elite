import { cache } from 'react';
import {
  buildPlayerCardData,
  type PlayerCardAward,
  type PlayerCardData,
  type PlayerCardStats,
} from '@/lib/csfmmph/player-card';
import { LEGACY_HONOUR_SELECT, type LegacyHonour } from '@/lib/csfmmph/legacy-honours';
import { CSF_BUCKETS, csfPublicUrl } from '@/lib/csfmmph/storage';
import { csfPublicClient } from './client';
import { inlineImageUrls } from './card-logos';
import { getMemberByCode } from './data';

type ParticipationRow = {
  id: string;
  season_id: string;
  club_name_snapshot: string | null;
  club_logo_path_snapshot: string | null;
  joined_at: string | null;
};

type StatRow = {
  participation_id: string;
  played: number | null;
  wins: number | null;
  draws: number | null;
  losses: number | null;
  goals_for: number | null;
  goals_against: number | null;
};

type AwardRow = {
  id: string;
  season_id: string;
  participation_id: string | null;
  trophy: { code: string | null; name: string | null; category: string | null } | null;
  season: {
    label: string | null;
    championship: { name: string | null; slug: string | null } | null;
  } | null;
};

type EditionAwardRow = {
  id: string;
  edition_no: string | null;
  value: number | null;
  details: Record<string, unknown> | null;
  trophy: { code: string | null; name: string | null; category: string | null } | null;
};

function number(value: unknown) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function statDetail(code: string, stat: StatRow | null, details?: Record<string, unknown> | null) {
  if (code === 'top_scorer' || code === 'best_attack') {
    const goals = number(stat?.goals_for);
    return goals > 0 ? `${goals} but${goals > 1 ? 's' : ''}` : null;
  }
  if (code === 'best_defense') {
    const against = number(stat?.goals_against);
    return against > 0 ? `${against} but${against > 1 ? 's' : ''} encaissé${against > 1 ? 's' : ''}` : null;
  }
  if (code === 'golden_boot') {
    const goals = number(details?.goals);
    return goals > 0 ? `${goals} but${goals > 1 ? 's' : ''}` : null;
  }
  if (code === 'best_defence_global') {
    const perMatch = number(details?.perMatch);
    return perMatch > 0 ? `${perMatch.toFixed(2).replace('.', ',')} but/match` : null;
  }
  return null;
}

/** Charge les données nécessaires à la carte de légende, sans session. */
export const loadPlayerCard = cache(async function loadPlayerCard(code: string): Promise<PlayerCardData | null> {
  const member = await getMemberByCode(code);
  if (!member) return null;
  const db = csfPublicClient();
  if (!db) return null;

  const { data: participations } = await db
    .from('csf_participations')
    .select('id, season_id, club_name_snapshot, club_logo_path_snapshot, joined_at')
    .eq('member_id', member.id)
    .order('joined_at', { ascending: false });
  const rows = (participations ?? []) as ParticipationRow[];
  const participationIds = rows.map((row) => row.id);
  const [{ data: liveStats }, { data: finalStats }, { data: awards }, { data: editionAwards }, { data: legacyRows }] = await Promise.all([
    participationIds.length
      ? db.from('csf_participation_stats').select('*').in('participation_id', participationIds)
      : Promise.resolve({ data: [] as StatRow[] }),
    participationIds.length
      ? db.from('csf_season_stats').select('participation_id, played, wins, draws, losses, goals_for, goals_against').in('participation_id', participationIds)
      : Promise.resolve({ data: [] as StatRow[] }),
    db
      .from('csf_trophy_awards')
      .select('id, season_id, participation_id, trophy:csf_trophies(code, name, category), season:csf_seasons(label, championship:csf_championships(name, slug))')
      .eq('member_id', member.id)
      .order('awarded_at', { ascending: false }),
    db
      .from('csf_edition_awards')
      .select('id, edition_no, value, details, trophy:csf_trophies(code, name, category)')
      .eq('member_id', member.id)
      .order('created_at', { ascending: false }),
    db.from('csf_legacy_honours').select(LEGACY_HONOUR_SELECT).eq('member_id', member.id).order('created_at', { ascending: true }),
  ]);

  const statsByParticipation = new Map<string, StatRow>();
  for (const row of [...(finalStats ?? []), ...(liveStats ?? [])] as StatRow[]) {
    if (!statsByParticipation.has(row.participation_id)) statsByParticipation.set(row.participation_id, row);
  }

  const bestParticipation = [...rows].sort((left, right) => {
    const leftPlayed = number(statsByParticipation.get(left.id)?.played);
    const rightPlayed = number(statsByParticipation.get(right.id)?.played);
    return rightPlayed - leftPlayed || (right.joined_at ?? '').localeCompare(left.joined_at ?? '');
  })[0] ?? null;

  const totals = [...statsByParticipation.values()].reduce<PlayerCardStats>(
    (acc, row) => ({
      played: acc.played + number(row.played),
      wins: acc.wins + number(row.wins),
      draws: acc.draws + number(row.draws),
      losses: acc.losses + number(row.losses),
      goals: acc.goals + number(row.goals_for),
      goalsAgainst: acc.goalsAgainst + number(row.goals_against),
    }),
    { played: 0, wins: 0, draws: 0, losses: 0, goals: 0, goalsAgainst: 0 },
  );

  const cardAwards: PlayerCardAward[] = [];
  for (const award of (awards ?? []) as unknown as AwardRow[]) {
    const trophy = award.trophy;
    if (!trophy?.code) continue;
    const championship = award.season?.championship?.name ?? null;
    const season = award.season?.label ?? null;
    cardAwards.push({
      code: trophy.code,
      name: trophy.name ?? trophy.code,
      category: trophy.category ?? 'special',
      championship,
      season,
      detail: statDetail(trophy.code, award.participation_id ? statsByParticipation.get(award.participation_id) ?? null : null),
    });
  }

  for (const award of (editionAwards ?? []) as unknown as EditionAwardRow[]) {
    const trophy = award.trophy;
    if (!trophy?.code) continue;
    cardAwards.push({
      code: trophy.code,
      name: trophy.name ?? trophy.code,
      category: trophy.category ?? 'special',
      championship: 'CSFMMPH',
      season: award.edition_no ? `Édition ${award.edition_no}` : null,
      detail: statDetail(trophy.code, null, award.details),
    });
  }

  for (const honour of (legacyRows ?? []) as unknown as LegacyHonour[]) {
    const trophy = honour.trophy;
    if (!trophy?.code) continue;
    cardAwards.push({
      code: trophy.code,
      name: trophy.name ?? trophy.code,
      category: trophy.category ?? 'special',
      championship: honour.championship?.name ?? null,
      season: honour.period_label,
      detail: honour.note,
      historic: true,
      count: Math.max(1, number(honour.titles_count)),
    });
  }

  const avatarUrl = csfPublicUrl(CSF_BUCKETS.avatars, member.avatar_path);
  const clubLogoUrl = csfPublicUrl(CSF_BUCKETS.clubLogos, bestParticipation?.club_logo_path_snapshot ?? null);
  const images = await inlineImageUrls([avatarUrl, clubLogoUrl].filter((url): url is string => Boolean(url)));

  return buildPlayerCardData({
    identity: {
      nickname: member.nickname,
      code: member.community_code,
      joinedAt: member.joined_at,
      club: bestParticipation?.club_name_snapshot ?? null,
      avatarUrl: avatarUrl ? images.get(avatarUrl) ?? null : null,
      clubLogoUrl: clubLogoUrl ? images.get(clubLogoUrl) ?? null : null,
    },
    stats: totals,
    awards: cardAwards,
  });
});

export type { PlayerCardData };
