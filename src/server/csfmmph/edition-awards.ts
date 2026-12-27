import { cache } from 'react';
import { emptyHonours, type HonourItem, type HonoursSummary } from '@/lib/csfmmph/honours';
import { csfAdminClient, csfPublicClient } from './client';

export type EditionAwardsSpotlightState =
  | { kind: 'none' }
  | {
      kind: 'awards';
      editionNo: string;
      label: string;
      member: { nickname: string; code: string; avatarPath: string | null };
      awards: HonourItem[];
      titles: number;
      honours: number;
    };

function mapItems(value: unknown): HonourItem[] {
  if (!Array.isArray(value)) return [];
  return value.map((raw) => {
    const row = raw as Record<string, unknown>;
    return {
      code: String(row.code ?? ''),
      name: String(row.name ?? 'Distinction'),
      category: String(row.category ?? 'special'),
      value: row.value === null || row.value === undefined ? null : Number(row.value),
      details: (row.details as Record<string, unknown>) ?? {},
      championship: (row.championship as string | null) ?? null,
    };
  });
}

function mapSummary(row: Record<string, unknown>): HonoursSummary {
  return {
    memberId: String(row.memberId ?? ''),
    editionNo: (row.editionNo as string | null) ?? null,
    goldenBoots: Number(row.goldenBoots ?? 0),
    bestDefences: Number(row.bestDefences ?? 0),
    leagueTopScorers: Number(row.leagueTopScorers ?? 0),
    leagueBestDefences: Number(row.leagueBestDefences ?? 0),
    titles: Number(row.titles ?? 0),
    cups: Number(row.cups ?? 0),
    runnerUps: Number(row.runnerUps ?? 0),
    thirdPlaces: Number(row.thirdPlaces ?? 0),
    mvp: Number(row.mvp ?? 0),
    revelation: Number(row.revelation ?? 0),
    ballonDor: Number(row.ballonDor ?? 0),
    careerTitles: Number(row.careerTitles ?? 0),
    careerHonours: Number(row.careerHonours ?? 0),
    legacyTitles: Number(row.legacyTitles ?? 0),
    legacyHonours: Number(row.legacyHonours ?? 0),
    items: mapItems(row.items),
  };
}

/**
 * Cérémonie d'une édition close : le serveur décide ce que ce membre doit voir,
 * une seule fois. La RPC est réservée à la clé de service.
 */
export const loadEditionAwardsSpotlight = cache(async function loadEditionAwardsSpotlight(
  memberId: string | null,
): Promise<EditionAwardsSpotlightState> {
  if (!memberId) return { kind: 'none' };
  const db = csfAdminClient();
  if (!db) return { kind: 'none' };

  const { data, error } = await db.rpc('csf_edition_awards_spotlight', { p_member: memberId });
  if (error || !data) return { kind: 'none' };

  const payload = data as Record<string, unknown>;
  if (String(payload.kind ?? 'none') !== 'awards') return { kind: 'none' };

  const member = (payload.member ?? {}) as Record<string, unknown>;
  return {
    kind: 'awards',
    editionNo: String(payload.editionNo ?? ''),
    label: String(payload.label ?? payload.editionNo ?? 'Cérémonie'),
    member: {
      nickname: String(member.nickname ?? 'Player'),
      code: String(member.code ?? ''),
      avatarPath: (member.avatarPath as string | null) ?? null,
    },
    awards: mapItems(payload.awards),
    titles: Number(payload.titles ?? 0),
    honours: Number(payload.honours ?? 0),
  };
});

/**
 * Palmarès d'édition des nommés. Une requête pour tout le bulletin, jamais le
 * rechargement des championnats.
 */
export async function loadMemberHonours(
  memberIds: string[],
  editionNo: string | null,
): Promise<Map<string, HonoursSummary>> {
  const map = new Map<string, HonoursSummary>();
  if (memberIds.length === 0) return map;

  const db = csfPublicClient();
  if (!db) return map;

  const { data, error } = await db.rpc('csf_member_honours', {
    p_member_ids: memberIds,
    p_edition_no: editionNo,
  });
  if (error || !data) return map;

  for (const item of data as Array<Record<string, unknown>>) {
    const summary = mapSummary(item);
    map.set(summary.memberId, summary);
  }
  return map;
}

export function honoursFor(map: Map<string, HonoursSummary>, memberId: string): HonoursSummary {
  return map.get(memberId) ?? emptyHonours(memberId);
}

/**
 * Graver les distinctions de l'édition après une clôture automatique. Le service
 * role est nécessaire : un ADM de championnat qui valide le dernier résultat n'a
 * pas les droits de la cérémonie, et une erreur ici ne doit jamais annuler la
 * clôture.
 */
export async function awardEditionHonoursForSeason(seasonId: string): Promise<void> {
  const admin = csfAdminClient();
  if (!admin) return;
  const { data } = await admin
    .from('csf_seasons')
    .select('edition_no')
    .eq('id', seasonId)
    .maybeSingle();
  const editionNo = (data as { edition_no?: string | null } | null)?.edition_no;
  if (!editionNo) return;
  await admin.rpc('csf_award_edition_honours', { p_edition_no: editionNo });
}

/** Édition CSFMMPH d'une saison, pour rattacher un scrutin à son palmarès. */
export async function loadEditionNoForSeason(seasonId: string | null): Promise<string | null> {
  if (!seasonId) return null;
  const db = csfPublicClient();
  if (!db) return null;
  const { data } = await db.from('csf_seasons').select('edition_no').eq('id', seasonId).maybeSingle();
  return (data as { edition_no?: string | null } | null)?.edition_no ?? null;
}
