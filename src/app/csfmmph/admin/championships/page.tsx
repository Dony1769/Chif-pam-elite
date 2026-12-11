import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Empty, SectionHead, StatusBadge } from '@/components/csfmmph/ui';
import type { CsfChampionship, CsfSeason } from '@/lib/csfmmph/types';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfMember } from '@/server/csfmmph/session';

export const metadata: Metadata = { title: 'Championnats · Administration', robots: { index: false, follow: false } };

export default async function AdminChampionshipsPage() {
  const session = await requireCsfMember();
  if (!session.isStaff && session.championshipIds.length === 0) redirect('/csfmmph/dashboard?error=droits');
  const supabase = await csfServerClient();
  const [{ data: championships }, { data: seasons }] = await Promise.all([
    supabase.from('csf_championships').select('*').order('name'),
    supabase.from('csf_seasons').select('*').order('created_at', { ascending: false }),
  ]);
  const list = ((championships ?? []) as CsfChampionship[]).filter(
    (championship) => session.isPrincipal || session.championshipIds.includes(championship.id),
  );
  const seasonList = (seasons ?? []) as CsfSeason[];

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration · Compétitions</div>
            <h1 className="csf-h1">Championnats</h1>
            <p className="csf-small csf-muted">Ouvrez une compétition pour gérer ses saisons, ses participants et ses matchs.</p>
          </div>
          {session.isPrincipal ? (
            <Link href="/csfmmph/admin/championships/new" className="csf-btn csf-btn--gold">Nouveau championnat</Link>
          ) : null}
        </div>
      </section>

      <section className="csf-section" data-csf-tour="admin-championship-list">
        <SectionHead kicker="Périmètre" title={`${list.length} championnat(s)`} />
        {list.length === 0 ? (
          <Empty>Aucun championnat ne vous est attribué.</Empty>
        ) : (
          <div className="csf-admin-championships">
            {list.map((championship) => {
              const championshipSeasons = seasonList.filter((season) => season.championship_id === championship.id);
              return (
                <Link key={championship.id} href={`/csfmmph/admin/championships/${championship.id}`} className="csf-admin-championship">
                  <div className="csf-admin-championship__head">
                    <b>{championship.name}</b>
                    <StatusBadge status={championship.status} />
                  </div>
                  {championship.rules?.is_main === true || championship.rules?.is_main === 'true' || championship.rules?.is_champions_league === true || championship.rules?.is_champions_league === 'true' ? (
                    <div className="csf-row">
                      {championship.rules?.is_main === true || championship.rules?.is_main === 'true' ? <span className="csf-cycle-pill">Principal</span> : null}
                      {championship.rules?.is_champions_league === true || championship.rules?.is_champions_league === 'true' ? <span className="csf-cycle-pill">Ligue des Champions</span> : null}
                    </div>
                  ) : null}
                  <p className="csf-card-text">{championship.description || 'Compétition officielle CSFMMPH.'}</p>
                  <div className="csf-admin-championship__meta">
                    <span>{championshipSeasons.length} saison(s)</span>
                    <span>{championshipSeasons.filter((season) => season.status === 'running').length} en cours</span>
                  </div>
                  <span className="csf-text-link">Gérer <span aria-hidden>→</span></span>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
