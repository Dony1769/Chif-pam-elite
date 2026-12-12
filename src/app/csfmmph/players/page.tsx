import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { AdminStar } from '@/components/csfmmph/AdminStar';
import { CsfLogo, Empty, SectionHead } from '@/components/csfmmph/ui';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import { listAdminBadges, listMembers } from '@/server/csfmmph/data';
import { getCsfSession } from '@/server/csfmmph/session';
import { SearchForm } from '@/components/csfmmph/SearchForm';

export const metadata: Metadata = { title: 'Players' };

export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const session = await getCsfSession();
  const [members, badges] = await Promise.all([listMembers(q?.trim() || undefined), listAdminBadges()]);

  return (
    <>
      <PageHero
        eyebrow="Communauté"
        title="Les players de la CSFMMPH."
        description="Chaque player possède une identité permanente, un identifiant communautaire et une histoire sportive qui se construit saison après saison."
        breadcrumbs={[{ label: 'Players' }]}
        actions={<Link href={session ? '/csfmmph/dashboard' : '/csfmmph/register'} className="csf-btn csf-btn--gold">{session ? 'Mon espace' : 'Créer mon profil'}</Link>}
      >
        <SearchForm className="csf-row csf-search">
          <input
            className="csf-input"
            type="search"
            name="q"
            defaultValue={q ?? ''}
            placeholder="Rechercher un pseudonyme"
            aria-label="Rechercher un player"
          />
          <button className="csf-btn csf-btn--ghost csf-btn--sm" type="submit">Rechercher</button>
        </SearchForm>
      </PageHero>

      <section className="csf-section" data-csf-tour="players-list">
        <SectionHead kicker="Annuaire" title={`${members.length} player(s)`} />
        {members.length === 0 ? (
          <Empty title="Aucun player trouvé." action={<Link href="/csfmmph/players" className="csf-text-link">Réinitialiser la recherche <span aria-hidden>→</span></Link>}>Essayez un autre pseudonyme ou un autre identifiant communautaire.</Empty>
        ) : (
          <div className="csf-directory">
            {members.map((member) => (
              <Link
                key={member.id}
                href={`/csfmmph/players/${member.community_code}`}
                className="csf-directory__row"
              >
                <span className="csf-directory__avatar">
                  <CsfLogo path={member.avatar_path} name={member.nickname} size="sm" bucket={CSF_BUCKETS.avatars} />
                </span>
                <span className="csf-directory__id">
                  <b>{member.nickname}</b>
                  <small>{member.community_code}</small>
                </span>
                <AdminStar role={badges[member.id]} size="sm" />
                <span className="csf-directory__go" aria-hidden>→</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
