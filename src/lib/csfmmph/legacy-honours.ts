import { championshipHasFinal, type FinalIndex } from './finals';

/**
 * Titres gagnés avant la plateforme : ni saison ni participation, seulement un
 * membre, un championnat, une distinction et un nombre de titres.
 *
 * Les relations PostgREST sont aliasées (`trophy:`, `championship:`) pour que
 * les lignes arrivent directement au format `LegacyHonour`.
 */
export const LEGACY_HONOUR_SELECT =
  'id, member_id, championship_id, titles_count, period_label, note, ' +
  'trophy:csf_trophies(code, name, category), championship:csf_championships(name, slug, kind)';

export const LEGACY_HONOUR_SELECT_WITH_MEMBER =
  `${LEGACY_HONOUR_SELECT}, member:csf_members!csf_legacy_honours_member_id_fkey(nickname, community_code)`;

export type LegacyHonour = {
  id: string;
  member_id: string;
  championship_id: string;
  titles_count: number;
  period_label: string | null;
  note: string | null;
  trophy: { code: string | null; name: string | null; category: string | null } | null;
  championship: { name: string | null; slug: string | null; kind?: string | null } | null;
  member?: { nickname: string | null; community_code: string | null } | null;
};

/** Nombre de titres de champion, titres historiques compris. */
export function countLegacyTitles(honours: Pick<LegacyHonour, 'titles_count' | 'trophy'>[]): number {
  return honours.reduce(
    (total, honour) => (honour.trophy?.category === 'title' ? total + Number(honour.titles_count ?? 0) : total),
    0,
  );
}

/**
 * Titres et places de finaliste cumulés, titres historiques compris. Un titre
 * de ligue ne compte pas : sans phase éliminatoire, il n'y a pas de finale.
 */
export function countLegacyFinals(
  honours: Pick<LegacyHonour, 'titles_count' | 'trophy' | 'championship_id' | 'championship'>[],
  finals: FinalIndex,
): number {
  return honours.reduce((total, honour) => {
    const category = honour.trophy?.category;
    if (category !== 'title' && category !== 'runner_up') return total;
    if (!championshipHasFinal(honour.championship_id, honour.championship?.kind, finals)) return total;
    return total + Number(honour.titles_count ?? 0);
  }, 0);
}

export type LegacyHonourGroup = {
  key: string;
  memberId: string;
  championshipId: string;
  member: LegacyHonour['member'];
  championship: LegacyHonour['championship'];
  honours: LegacyHonour[];
};

/**
 * Une ligne de palmarès par championnat : plusieurs distinctions dans le même
 * championnat (Champion ×2, Meilleur buteur ×1) partagent une seule ligne.
 * L'ordre d'apparition est conservé.
 */
export function groupLegacyHonours(honours: LegacyHonour[], byMember = false): LegacyHonourGroup[] {
  const groups = new Map<string, LegacyHonourGroup>();
  for (const honour of honours) {
    const key = `${byMember ? honour.member_id : ''}|${honour.championship_id}`;
    const existing = groups.get(key);
    if (existing) {
      existing.honours.push(honour);
      continue;
    }
    groups.set(key, {
      key,
      memberId: honour.member_id,
      championshipId: honour.championship_id,
      member: honour.member ?? null,
      championship: honour.championship ?? null,
      honours: [honour],
    });
  }
  return [...groups.values()];
}
