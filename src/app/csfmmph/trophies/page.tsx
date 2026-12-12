import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { TrophyCard } from '@/components/csfmmph/premium/cards';
import { LegacyHonourList } from '@/components/csfmmph/LegacyHonourList';
import { LEGACY_HONOUR_SELECT_WITH_MEMBER, type LegacyHonour } from '@/lib/csfmmph/legacy-honours';
import { csfPublicClient } from '@/server/csfmmph/client';

export const metadata: Metadata = { title: 'Palmarès' };

export default async function TrophiesPage() {
  const db = csfPublicClient();
  const [{ data: awards }, { data: honours }] = await Promise.all([
    db
      ? db
        .from('csf_trophy_awards')
        .select('*, csf_trophies(name, category, description), csf_seasons(label), csf_members!csf_trophy_awards_member_id_fkey(nickname, community_code)')
        .order('awarded_at', { ascending: false })
        .limit(80)
      : Promise.resolve({ data: [] as unknown[] }),
    db
      ? db
        .from('csf_legacy_honours')
        .select(LEGACY_HONOUR_SELECT_WITH_MEMBER)
        .order('created_at', { ascending: false })
        .limit(60)
      : Promise.resolve({ data: [] as unknown[] }),
  ]);
  const legacyRows = (honours ?? []) as unknown as LegacyHonour[];
  const showSeasonGallery = (awards?.length ?? 0) > 0 || legacyRows.length === 0;

  return (
    <>
      <PageHero
        eyebrow="Distinctions"
        title="Le palmarès de la communauté."
        description="Les distinctions de saison sont attribuées à la clôture officielle ; les titres antérieurs à la plateforme complètent le palmarès."
        breadcrumbs={[{ label: 'Palmarès' }]}
        actions={<Link href="/csfmmph/hall-of-fame" className="csf-btn csf-btn--ghost">Hall of Fame</Link>}
        variant="archive"
      />

      {showSeasonGallery ? (
        <section className="csf-section" data-csf-tour="trophies-gallery">
          <SectionHead kicker="Galerie" title={`${awards?.length ?? 0} distinction(s) de saison`} />
          {!awards || awards.length === 0 ? (
            <Empty title="La vitrine attend ses premiers trophées.">Les distinctions apparaîtront après la clôture des premières saisons.</Empty>
          ) : (
            <div className="csf-grid">
              {awards.map((award) => {
                const trophy = award.csf_trophies as { name?: string; category?: string; description?: string } | null;
                const season = award.csf_seasons as { label?: string } | null;
                const member = award.csf_members as { nickname?: string; community_code?: string } | null;
                return (
                  <TrophyCard
                    key={award.id}
                    label={trophy?.category ?? 'Distinction'}
                    title={trophy?.name ?? 'Trophée'}
                    meta={`${member?.nickname ? `${member.nickname} · ` : ''}Saison ${season?.label ?? '—'} · ${formatDate(award.awarded_at)}`}
                    href={member?.community_code ? `/csfmmph/players/${member.community_code}` : undefined}
                  />
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {legacyRows.length > 0 ? (
        <section className="csf-section" data-csf-tour="legacy-trophies">
          <SectionHead kicker="Avant la plateforme" title="Titres historiques" />
          <p className="csf-small csf-muted" style={{ marginTop: 0 }}>
            Obtenus avant l’ouverture de la plateforme, vérifiés et saisis par la direction.
          </p>
          <LegacyHonourList rows={legacyRows} showMember />
        </section>
      ) : null}
    </>
  );
}
