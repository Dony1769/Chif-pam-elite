/**
 * Titres gagnés avant la plateforme : ni saison ni participation, seulement un
 * membre, un championnat, une distinction et un nombre de titres.
 *
 * Les relations PostgREST sont aliasées (`trophy:`, `championship:`) pour que
 * les lignes arrivent directement au format `LegacyHonour`.
 */
export const LEGACY_HONOUR_SELECT =
  'id, member_id, championship_id, titles_count, period_label, note, ' +
  'trophy:csf_trophies(code, name, category), championship:csf_championships(name, slug)';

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
  championship: { name: string | null; slug: string | null } | null;
  member?: { nickname: string | null; community_code: string | null } | null;
};

/** Nombre de titres de champion, titres historiques compris. */
export function countLegacyTitles(honours: Pick<LegacyHonour, 'titles_count' | 'trophy'>[]): number {
  return honours.reduce(
    (total, honour) => (honour.trophy?.category === 'title' ? total + Number(honour.titles_count ?? 0) : total),
    0,
  );
}

/** Titres et places de finaliste cumulés, titres historiques compris. */
export function countLegacyFinals(honours: Pick<LegacyHonour, 'titles_count' | 'trophy'>[]): number {
  return honours.reduce((total, honour) => {
    const category = honour.trophy?.category;
    return category === 'title' || category === 'runner_up' ? total + Number(honour.titles_count ?? 0) : total;
  }, 0);
}
