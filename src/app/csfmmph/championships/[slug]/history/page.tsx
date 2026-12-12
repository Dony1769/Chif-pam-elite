import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChampionshipTabs } from '@/components/csfmmph/ChampionshipTabs';
import { PageHero } from '@/components/csfmmph/PageHero';
import { CsfLogo, Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import type { CsfSeason } from '@/lib/csfmmph/types';
import { csfPublicClient } from '@/server/csfmmph/client';
import { getChampionshipBySlug, listSeasons } from '@/server/csfmmph/data';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const championship = await getChampionshipBySlug(slug);
  return { title: championship ? `Histoire — ${championship.name}` : 'Histoire' };
}

export default async function ChampionshipHistoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const championship = await getChampionshipBySlug(slug);
  if (!championship) notFound();

  const seasons = (await listSeasons(championship.id)).filter((season) => season.closed_at || season.status === 'archived');
  const db = csfPublicClient();

  let entries: { season: CsfSeason; nickname: string; code: string; logo: string | null }[] = [];
  if (db && seasons.length > 0) {
    const ids = seasons.map((s) => s.champion_participation_id).filter(Boolean) as string[];
    const { data: parts } = await db
      .from('csf_participations')
      .select('id, logo_asset_id, csf_members!csf_participations_member_id_fkey(nickname, community_code)')
      .in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
    const assetIds = (parts ?? []).map((p) => p.logo_asset_id).filter(Boolean) as string[];
    const { data: assets } = await db
      .from('csf_participation_assets')
      .select('id, storage_path')
      .in('id', assetIds.length ? assetIds : ['00000000-0000-0000-0000-000000000000']);
    const assetMap = new Map((assets ?? []).map((a) => [a.id, a.storage_path as string]));
    const partMap = new Map((parts ?? []).map((p) => [p.id, p]));

    entries = seasons.map((season) => {
      const participation = season.champion_participation_id ? partMap.get(season.champion_participation_id) : null;
      const member = participation?.csf_members as { nickname?: string; community_code?: string } | null;
      return {
        season,
        nickname: member?.nickname ?? 'Champion',
        code: member?.community_code ?? '',
        logo: participation?.logo_asset_id ? assetMap.get(participation.logo_asset_id) ?? null : null,
      };
    });
  }

  return (
    <>
      <PageHero
        eyebrow="Patrimoine sportif"
        title={`Histoire — ${championship.name}`}
        description="Toutes les éditions terminées, leurs champions, leurs classements et leurs archives."
        breadcrumbs={[
          { href: '/csfmmph/championships', label: 'Championnats' },
          { href: `/csfmmph/championships/${championship.slug}`, label: championship.name },
          { label: 'Histoire' },
        ]}
        actions={<Link href={`/csfmmph/championships/${championship.slug}`} className="csf-btn csf-btn--ghost">Retour au championnat</Link>}
        variant="archive"
      />

      <ChampionshipTabs slug={championship.slug} />

      <section className="csf-section" data-csf-tour="championship-history">
        <SectionHead kicker="Archives" title={`${entries.length} édition(s) terminée(s)`} />
        {entries.length === 0 ? (
          <Empty title="Les archives s’ouvriront à la première clôture.">Aucune saison terminée pour le moment. Les archives apparaîtront après la clôture officielle.</Empty>
        ) : (
          <div className="csf-grid">
            {entries.map(({ season, nickname, code, logo }) => (
              <Link key={season.id} href={`/csfmmph/championships/${slug}?season=${season.id}`} className="csf-card csf-card--gold csf-card--link">
                <div className="csf-crown">Saison {season.label}</div>
                <div className="csf-hero-champion">
                  <CsfLogo path={logo} name={nickname} size="lg" />
                  <div>
                    <div className="csf-h3">{nickname}</div>
                    <div className="csf-small csf-muted">Champion · {code}</div>
                  </div>
                </div>
                <div className="csf-card-foot">
                  <span className="csf-small csf-muted">
                    {season.participant_count} participants · {season.match_count} matchs · {formatDate(season.end_date)}
                  </span>
                  <span className="csf-gold">Archive ›</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
