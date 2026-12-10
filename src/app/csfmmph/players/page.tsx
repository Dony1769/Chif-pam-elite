import type { Metadata } from 'next';
import Link from 'next/link';
import { CsfLogo, Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import { listMembers } from '@/server/csfmmph/data';

export const metadata: Metadata = { title: 'Players' };

export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const members = await listMembers(q?.trim() || undefined);

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-kicker">Communauté</div>
        <h1 className="csf-h1">Les players de la CSFMMPH.</h1>
        <p className="csf-lead">
          Chaque player possède une identité permanente, un identifiant communautaire et une
          histoire sportive qui se construit saison après saison.
        </p>
        <form className="csf-row" method="get">
          <input
            className="csf-input"
            style={{ maxWidth: 320 }}
            type="search"
            name="q"
            defaultValue={q ?? ''}
            placeholder="Rechercher un pseudonyme"
            aria-label="Rechercher un player"
          />
          <button className="csf-btn csf-btn--gold csf-btn--sm" type="submit">Rechercher</button>
        </form>
      </section>

      <section className="csf-section">
        <SectionHead kicker="Annuaire" title={`${members.length} player(s)`} />
        {members.length === 0 ? (
          <Empty>Aucun player trouvé.</Empty>
        ) : (
          <div className="csf-grid">
            {members.map((member) => (
              <Link key={member.id} href={`/csfmmph/players/${member.community_code}`} className="csf-card csf-card--link">
                <div className="csf-team">
                  <CsfLogo path={member.avatar_path} name={member.nickname} bucket={CSF_BUCKETS.avatars} size="lg" />
                  <div>
                    <h3 className="csf-card-title">{member.nickname}</h3>
                    <div className="csf-small csf-muted">{member.community_code}</div>
                  </div>
                </div>
                {member.bio ? <p className="csf-card-text">{member.bio.slice(0, 120)}</p> : null}
                <div className="csf-card-foot">
                  <span className="csf-small csf-muted">Membre depuis {formatDate(member.joined_at)}</span>
                  <span className="csf-gold">Profil ›</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
