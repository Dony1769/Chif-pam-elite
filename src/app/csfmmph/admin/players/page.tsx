import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfMember } from '@/server/csfmmph/session';
import { SearchForm } from '@/components/csfmmph/SearchForm';

export const metadata: Metadata = { title: 'Players · Administration', robots: { index: false, follow: false } };

export default async function AdminPlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await requireCsfMember();
  if (!session.isStaff && session.championshipIds.length === 0) redirect('/csfmmph/dashboard?error=droits');
  const { q } = await searchParams;
  const search = (q ?? '').trim().replace(/[(),]/g, '');
  const supabase = await csfServerClient();
  let query = supabase.from('csf_members').select('*').order('nickname').limit(100);
  if (search) query = query.or(`nickname.ilike.%${search}%,community_code.ilike.%${search}%`);
  const { data: members } = await query;

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Communauté</div>
            <h1 className="csf-h1">Players</h1>
            <p className="csf-small csf-muted">Retrouvez un membre et ouvrez son histoire sportive publique.</p>
          </div>
          <Link href="/csfmmph/admin" className="csf-btn csf-btn--ghost">Vue d’ensemble</Link>
        </div>
      </section>

      <section className="csf-section" data-csf-tour="admin-player-search">
        <SectionHead kicker="Recherche" title="Trouver un player" />
        <SearchForm className="csf-card csf-form">
          <div className="csf-form-row">
            <div className="csf-field">
              <label className="csf-label" htmlFor="q">Pseudonyme ou code communauté</label>
              <input className="csf-input" id="q" name="q" defaultValue={search} placeholder="HUIKLOM ou CSF-000003" />
            </div>
          </div>
          <button className="csf-btn csf-btn--gold" type="submit">Rechercher</button>
        </SearchForm>
      </section>

      <section className="csf-section" data-csf-tour="admin-player-list">
        <SectionHead kicker="Membres" title={`${members?.length ?? 0} player(s)`} />
        {!members || members.length === 0 ? (
          <Empty>Aucun player ne correspond à la recherche.</Empty>
        ) : (
          <div className="csf-admin-list">
            {members.map((member) => (
              <Link key={member.id} href={`/csfmmph/players/${member.community_code}`} className="csf-admin-list__row">
                <span>
                  <b>{member.nickname}</b>
                  <small>{member.community_code} · Inscrit le {formatDate(member.joined_at)}</small>
                </span>
                <StatusBadge status={member.status} />
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
