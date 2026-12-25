import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/csfmmph/PageHero';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { CsfLogo, Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { TrophyGlyph } from '@/components/csfmmph/TrophyGlyph';
import { honourValueLabel, type HonourItem } from '@/lib/csfmmph/honours';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import type { CsfChampionship, CsfFinalRankingRow } from '@/lib/csfmmph/types';
import { csfPublicClient } from '@/server/csfmmph/client';
import { getSeason, getSeasonFinalRanking } from '@/server/csfmmph/data';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const season = await getSeason(id);
  const title = season ? `Cérémonie ${season.label}` : 'Cérémonie';
  const description = season
    ? `Champion, podium et distinctions officielles de la saison ${season.label}.`
    : 'Cérémonie officielle de clôture de la CSFMMPH.';
  return {
    title,
    description,
    alternates: { canonical: `/csfmmph/seasons/${id}/ceremony` },
    openGraph: { type: 'website', title, description, url: `/csfmmph/seasons/${id}/ceremony` },
    twitter: { card: 'summary_large_image', title, description },
  };
}

type CeremonyParticipation = {
  id: string;
  display_name: string | null;
  logo_asset_id: string | null;
  csf_members: { nickname?: string; community_code?: string; avatar_path?: string | null } | null;
};

type CeremonyAward = {
  id: string;
  note: string | null;
  awarded_at: string;
  csf_trophies: { code?: string; name?: string; category?: string; description?: string | null } | null;
  csf_members: { nickname?: string; community_code?: string; avatar_path?: string | null } | null;
  csf_participations: { display_name?: string | null } | null;
  /** Distinction CSFMMPH de l'édition (Soulier d'Or, meilleure défense). */
  edition?: boolean;
};

type EditionCeremonyAward = {
  id: string;
  edition_no: string;
  value: number | null;
  details: Record<string, unknown> | null;
  created_at: string;
  csf_trophies: CeremonyAward['csf_trophies'];
  csf_members: CeremonyAward['csf_members'];
};

const AWARD_LABELS: Record<string, string> = {
  title: 'Champion',
  runner_up: 'Vice-champion',
  third_place: 'Troisième place',
  cup: 'Vainqueur de coupe',
  mvp: 'Meilleur joueur',
  top_scorer: 'Meilleur buteur',
  best_attack: 'Meilleure attaque',
  best_defense: 'Meilleure défense',
  revelation: 'Révélation de la saison',
  special: 'Distinction spéciale',
  golden_boot: 'Soulier d’Or CSFMMPH',
  best_defence_global: 'Meilleure défense CSFMMPH',
};

export default async function CeremonyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const season = await getSeason(id);
  if (!season) notFound();

  const db = csfPublicClient();
  if (!db) notFound();

  const [finalRanking, { data: participationRows }, { data: awardRows }, { data: editionAwardRows }] = await Promise.all([
    getSeasonFinalRanking(id),
    db.from('csf_participations')
      .select('id, display_name, logo_asset_id, csf_members!csf_participations_member_id_fkey(nickname, community_code, avatar_path)')
      .eq('season_id', id),
    db.from('csf_trophy_awards')
      .select('id, note, awarded_at, csf_trophies(name, category, description), csf_members!csf_participations_member_id_fkey(nickname, community_code, avatar_path), csf_participations(display_name)')
      .eq('season_id', id)
      .order('awarded_at', { ascending: true }),
    season.edition_no
      ? db.from('csf_edition_awards')
        .select('id, edition_no, value, details, created_at, csf_trophies(code, name, category, description), csf_members!csf_edition_awards_member_id_fkey(nickname, community_code, avatar_path)')
        .eq('edition_no', season.edition_no)
        .order('created_at', { ascending: true })
      : Promise.resolve({ data: [] }),
  ]);

  const [{ data: championship }, { data: archive }] = await Promise.all([
    db.from('csf_championships').select('id, name, slug').eq('id', season.championship_id).maybeSingle(),
    db.from('csf_season_archives').select('season_id, frozen_at, content_hash').eq('season_id', id).maybeSingle(),
  ]);

  const participations = (participationRows ?? []) as unknown as CeremonyParticipation[];
  const participationMap = new Map(participations.map((participation) => [participation.id, participation]));
  const assetIds = participations.map((participation) => participation.logo_asset_id).filter(Boolean) as string[];
  const empty = '00000000-0000-0000-0000-000000000000';
  const { data: assets } = await db
    .from('csf_participation_assets')
    .select('id, storage_path')
    .in('id', assetIds.length ? assetIds : [empty]);
  const assetMap = new Map((assets ?? []).map((asset) => [asset.id, asset.storage_path as string]));

  const side = (participationId: string) => {
    const participation = participationMap.get(participationId);
    return {
      participation,
      nickname: participation?.csf_members?.nickname ?? 'Player',
      code: participation?.csf_members?.community_code ?? '',
      displayName: participation?.display_name,
      logo: participation?.logo_asset_id ? assetMap.get(participation.logo_asset_id) ?? null : null,
    };
  };

  const finalRows = finalRanking as CsfFinalRankingRow[];
  const podium = finalRows.slice(0, 3).map((row) => ({ row, side: side(row.participation_id) }));
  const championRow = finalRows.find((row) => row.is_champion) ?? finalRows[0] ?? null;
  const champion = championRow ? side(championRow.participation_id) : null;
  const awards = (awardRows ?? []) as unknown as CeremonyAward[];
  const editionAwards = ((editionAwardRows ?? []) as unknown as EditionCeremonyAward[]).map((row): CeremonyAward => {
    const trophy = row.csf_trophies;
    const item: HonourItem = {
      code: trophy?.code ?? '',
      name: trophy?.name ?? 'Distinction CSFMMPH',
      category: trophy?.category ?? 'special',
      value: row.value,
      details: row.details ?? {},
      championship: null,
    };
    return {
      id: row.id,
      note: honourValueLabel(item),
      awarded_at: row.created_at,
      csf_trophies: trophy,
      csf_members: row.csf_members,
      csf_participations: null,
      edition: true,
    };
  });
  const allAwards = [...awards, ...editionAwards];
  const championshipInfo = championship as Pick<CsfChampionship, 'id' | 'name' | 'slug'> | null;
  const ceremonyUrl = csfAbsoluteUrl(`/csfmmph/seasons/${season.id}/ceremony`);

  return (
    <>
      <section className="csf-ceremony-hero" data-csf-tour="ceremony-podium">
        <div className="csf-ceremony-hero__lights" aria-hidden />
        <Breadcrumbs items={[
          { href: '/csfmmph/championships', label: 'Championnats' },
          ...(championshipInfo ? [{ href: `/csfmmph/championships/${championshipInfo.slug}`, label: championshipInfo.name }] : []),
          { href: `/csfmmph/seasons/${season.id}`, label: `Saison ${season.label}` },
          { label: 'Cérémonie' },
        ]} />
        <div className="csf-ceremony-hero__stage">
          <div className="csf-ceremony-hero__seal" aria-hidden>CSF</div>
          <div className="csf-kicker">Cérémonie officielle de clôture</div>
          <h1 className="csf-ceremony-hero__title">
            {championInfoTitle(championshipInfo?.name, season.label)}
          </h1>
          {champion ? (
            <Link href={`/csfmmph/players/${champion.code}`} className="csf-ceremony-champion">
              <CsfLogo path={champion.logo} name={champion.nickname} bucket={CSF_BUCKETS.participationLogos} size="xl" />
              <div>
                <div className="csf-ceremony-champion__label">Champion</div>
                <div className="csf-ceremony-champion__name">{champion.nickname}</div>
                <div className="csf-small csf-muted">{champion.code} · {championshipInfo?.name}</div>
              </div>
            </Link>
          ) : (
            <p className="csf-lead">Le champion sera révélé à la clôture officielle de la saison.</p>
          )}
          <div className="csf-row" style={{ marginTop: 18 }}>
            <ShareLinks url={ceremonyUrl} title={`Cérémonie ${season.label}`} text={`Revivez la cérémonie de clôture de la saison ${season.label}.`} label="Partager la cérémonie" />
            <Link href={`/csfmmph/seasons/${season.id}`} className="csf-btn csf-btn--ghost csf-btn--sm">Voir la saison</Link>
            {archive ? <span className="csf-badge csf-badge--gold">Archive scellée · {formatDate(archive.frozen_at)}</span> : null}
          </div>
        </div>
      </section>

      {podium.length > 0 ? (
        <section className="csf-section">
          <SectionHead kicker="Podium officiel" title="Les visages de la saison" />
          <div className="csf-podium">
            {[podium[1], podium[0], podium[2]].filter(Boolean).map((entry) => entry ? (
              <div key={entry.row.participation_id} className={`csf-podium__step csf-podium__step--${entry.row.position}`}>
                <div className="csf-podium__rank">#{entry.row.position}</div>
                <CsfLogo path={entry.side.logo} name={entry.side.nickname} bucket={CSF_BUCKETS.participationLogos} size="lg" />
                <Link href={`/csfmmph/players/${entry.side.code}`} className="csf-podium__name">{entry.side.displayName || entry.side.nickname}</Link>
                <div className="csf-small csf-muted">{entry.row.points} pts · {entry.row.wins}V {entry.row.draws}N {entry.row.losses}D</div>
              </div>
            ) : null)}
          </div>
        </section>
      ) : null}

      <section className="csf-section">
        <SectionHead kicker="Palmarès" title="Les distinctions de la saison" />
        {allAwards.length === 0 ? (
          <Empty title="Les distinctions seront publiées après la clôture.">
            La cérémonie affichera les trophées, les meilleurs joueurs et les distinctions officielles.
          </Empty>
        ) : (
          <div className="csf-award-grid">
            {allAwards.map((award) => {
              const category = award.csf_trophies?.category ?? 'special';
              const member = award.csf_members;
              return (
                <div key={award.id} className={`csf-award csf-award--${category}`}>
                  <div className="csf-award__eyebrow">
                    <TrophyGlyph
                      code={award.csf_trophies?.code}
                      name={award.csf_trophies?.name}
                      category={category}
                      size={14}
                    />
                    {award.edition ? 'Distinction CSFMMPH' : AWARD_LABELS[category] ?? 'Distinction'}
                  </div>
                  <div className="csf-award__member">
                    <CsfLogo path={member?.avatar_path ?? null} name={member?.nickname ?? 'Player'} bucket={CSF_BUCKETS.avatars} size="md" />
                    <div>
                      <Link href={`/csfmmph/players/${member?.community_code ?? ''}`} className="csf-award__name">
                        {member?.nickname ?? 'Player'}
                      </Link>
                      <div className="csf-small csf-muted">{member?.community_code}</div>
                    </div>
                  </div>
                  <div className="csf-award__trophy">{award.csf_trophies?.name ?? 'Trophée officiel'}</div>
                  {award.note ? <p className="csf-small csf-muted">{award.note}</p> : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {finalRows.length > 0 ? (
        <section className="csf-section">
          <SectionHead kicker="Classement final" title="La saison dans l’ordre" />
          <div className="csf-table-wrap">
            <table className="csf-table">
              <thead>
                <tr><th scope="col">#</th><th scope="col">Player</th><th scope="col" className="num">J</th><th scope="col" className="num">V</th><th scope="col" className="num">N</th><th scope="col" className="num">D</th><th scope="col" className="num">BP</th><th scope="col" className="num">BC</th><th scope="col" className="num">Pts</th></tr>
              </thead>
              <tbody>
                {finalRows.map((row) => {
                  const entry = side(row.participation_id);
                  return (
                    <tr key={row.participation_id}>
                      <td className="pos" data-label="Position">{row.position}</td>
                      <td className="csf-cell-team">
                        <Link className="csf-team" href={`/csfmmph/players/${entry.code}`}>
                          <CsfLogo path={entry.logo} name={entry.nickname} bucket={CSF_BUCKETS.participationLogos} size="sm" />
                          <span className="csf-team-name">{entry.displayName || entry.nickname}</span>
                        </Link>
                      </td>
                      <td className="num" data-label="Joués">{row.played}</td>
                      <td className="num" data-label="Victoires">{row.wins}</td>
                      <td className="num" data-label="Nuls">{row.draws}</td>
                      <td className="num" data-label="Défaites">{row.losses}</td>
                      <td className="num" data-label="Buts pour">{row.goals_for}</td>
                      <td className="num" data-label="Buts contre">{row.goals_against}</td>
                      <td className="num" data-label="Points"><strong>{row.points}</strong></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}

function championInfoTitle(championshipName: string | undefined, seasonLabel: string) {
  return championshipName ? `${championshipName} · ${seasonLabel}` : `Saison ${seasonLabel}`;
}
