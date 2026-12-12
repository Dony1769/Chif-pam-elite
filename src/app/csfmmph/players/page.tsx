import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { PlayerCard } from '@/components/csfmmph/premium/cards';
import { Empty, SectionHead, formatDate } from '@/components/csfmmph/ui';
import { csfPublicClient } from '@/server/csfmmph/client';
import { listAdminBadges, listMembers } from '@/server/csfmmph/data';
import { getCsfSession } from '@/server/csfmmph/session';
import { SearchForm } from '@/components/csfmmph/SearchForm';

export const metadata: Metadata = { title: 'Players' };

type Aggregate = { played: number; wins: number; goals: number; leagues: number };

export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const session = await getCsfSession();
  const [members, badges] = await Promise.all([listMembers(q?.trim() || undefined), listAdminBadges()]);

  // Bilan agrégé de tous les players affichés : deux requêtes, pas de N+1.
  const aggregates = new Map<string, Aggregate>();
  const db = csfPublicClient();
  if (db && members.length > 0) {
    const { data: participations } = await db
      .from('csf_participations')
      .select('id, member_id')
      .in('member_id', members.map((member) => member.id));
    const byParticipation = new Map((participations ?? []).map((row) => [row.id as string, row.member_id as string]));
    const participationIds = Array.from(byParticipation.keys());
    if (participationIds.length > 0) {
      const { data: stats } = await db
        .from('csf_participation_stats')
        .select('participation_id, played, wins, goals_for')
        .in('participation_id', participationIds);
      for (const row of stats ?? []) {
        const memberId = byParticipation.get(row.participation_id as string);
        if (!memberId) continue;
        const current = aggregates.get(memberId) ?? { played: 0, wins: 0, goals: 0, leagues: 0 };
        current.played += Number(row.played ?? 0);
        current.wins += Number(row.wins ?? 0);
        current.goals += Number(row.goals_for ?? 0);
        aggregates.set(memberId, current);
      }
    }
    for (const memberId of byParticipation.values()) {
      const current = aggregates.get(memberId) ?? { played: 0, wins: 0, goals: 0, leagues: 0 };
      current.leagues += 1;
      aggregates.set(memberId, current);
    }
  }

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
          <div className="csf-grid">
            {members.map((member) => {
              const aggregate = aggregates.get(member.id);
              const played = aggregate?.played ?? 0;
              const winRate = played > 0 ? Math.round(((aggregate?.wins ?? 0) / played) * 100) : null;
              return (
                <PlayerCard
                  key={member.id}
                  href={`/csfmmph/players/${member.community_code}`}
                  nickname={member.nickname}
                  code={member.community_code}
                  logoPath={member.avatar_path}
                  rating={winRate}
                  adminRole={badges[member.id] ?? null}
                  stats={[
                    { label: 'Ligues', value: aggregate?.leagues ?? 0 },
                    { label: 'Matchs', value: played },
                    { label: 'Victoires', value: aggregate?.wins ?? 0 },
                    { label: 'Buts', value: aggregate?.goals ?? 0 },
                  ]}
                  footer={
                    <span className="csf-pcard__bio">
                      {member.bio ? member.bio.slice(0, 90) : `Membre depuis ${formatDate(member.joined_at)}`}
                    </span>
                  }
                />
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
