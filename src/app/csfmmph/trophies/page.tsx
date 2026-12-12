import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { TrophyCard } from '@/components/csfmmph/premium/cards';
import { legacyHonourMeta, legacyHonourTitle, type LegacyHonour } from '@/lib/csfmmph/legacy-honours';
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
        .select('*, csf_trophies(code, name, category), csf_championships(name, slug), csf_members!csf_legacy_honours_member_id_fkey(nickname, community_code)')
        .order('created_at', { ascending: false })
        .limit(60)
      : Promise.resolve({ data: [] as unknown[] }),
  ]);
  const legacyRows = (honours ?? []) as unknown as (LegacyHonour & {
    csf_members: { nickname?: string; community_code?: string } | null;
  })[];

  return (
    <>
      <PageHero
        eyebrow="Distinctions"
        title="Le palmarès de la communauté."
        description="Chaque trophée est attribué à la clôture officielle d’une saison, avec une trace historique permanente."
        breadcrumbs={[{ label: 'Palmarès' }]}
        actions={<Link href="/csfmmph/hall-of-fame" className="csf-btn csf-btn--ghost">Hall of Fame</Link>}
        variant="archive"
      />

      <section className="csf-section" data-csf-tour="trophies-gallery">
        <SectionHead kicker="Galerie" title={`${awards?.length ?? 0} distinction(s)`} />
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

      {legacyRows.length > 0 ? (
        <section className="csf-section" data-csf-tour="legacy-trophies">
          <SectionHead kicker="Avant la plateforme" title="Titres historiques" />
          <p className="csf-small csf-muted" style={{ marginTop: 0 }}>
            Distinctions obtenues avant l’ouverture de la plateforme, vérifiées et saisies par la direction.
          </p>
          <div className="csf-grid">
            {legacyRows.map((honour) => {
              const member = honour.csf_members;
              const meta = [member?.nickname, legacyHonourMeta(honour)].filter(Boolean).join(' · ');
              return (
                <TrophyCard
                  key={honour.id}
                  label={honour.championship?.name ?? 'CSFMMPH'}
                  title={legacyHonourTitle(honour)}
                  meta={meta || undefined}
                  href={member?.community_code ? `/csfmmph/players/${member.community_code}` : undefined}
                />
              );
            })}
          </div>
        </section>
      ) : null}
    </>
  );
}
