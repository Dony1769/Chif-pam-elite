import type { Metadata } from 'next';
import Link from 'next/link';
import { Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { isBarrage, isChampionsLeague } from '@/lib/csfmmph/cycle';
import { competitionAccent } from '@/lib/csfmmph/identity';
import { CSF_BUCKETS, csfPublicUrl } from '@/lib/csfmmph/storage';
import { listChampionships, listMemberApplications, listSeasons } from '@/server/csfmmph/data';
import { getCsfSession } from '@/server/csfmmph/session';
import { csfServerClient } from '@/server/csfmmph/client';

export const metadata: Metadata = { title: 'Compétitions ouvertes' };

export default async function CompetitionsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  const session = await getCsfSession();
  const supabase = session ? await csfServerClient() : null;
  const [championships, seasons, applications] = await Promise.all([
    listChampionships(),
    listSeasons(),
    session && supabase ? listMemberApplications(session.member.id, supabase) : Promise.resolve([]),
  ]);

  const championshipById = new Map(championships.map((item) => [item.id, item]));
  const activeApplications = new Map(
    applications.filter((app) => app.status !== 'withdrawn').map((app) => [app.season_id, app]),
  );

  const open = seasons
    .filter((season) => season.status === 'registration')
    .map((season) => ({ season, championship: championshipById.get(season.championship_id) ?? null }))
    .filter((entry) => entry.championship
      && !isChampionsLeague(entry.championship)
      && !isBarrage(entry.championship))
    .sort((left, right) => (left.championship?.name ?? '').localeCompare(right.championship?.name ?? ''));

  const closedCups = [...new Map(
    seasons
      .filter((season) => season.status === 'registration')
      .map((season) => championshipById.get(season.championship_id))
      .filter((championship): championship is NonNullable<typeof championship> =>
        championship ? isChampionsLeague(championship) || isBarrage(championship) : false)
      .map((championship) => [championship.id, championship]),
  ).values()];

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-kicker">Compétitions</div>
        <h1 className="csf-h1">Inscriptions ouvertes</h1>
        <p className="csf-lead">
          Choisissez un championnat, puis remplissez le formulaire. Une seule candidature par compétition.
        </p>
      </section>
      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section" data-csf-tour="competitions-list">
        <SectionHead kicker="Championnats" title={`${open.length} inscription(s)`} />
        {open.length === 0 ? (
          <Empty title="Aucune inscription ouverte.">
            Les prochaines ouvertures seront annoncées sur cette page.
          </Empty>
        ) : (
          <ul className="csf-choice-list">
            {open.map(({ season, championship }) => {
              const application = activeApplications.get(season.id);
              const logo = csfPublicUrl(CSF_BUCKETS.championshipLogos, championship?.logo_path ?? null);
              return (
                <li key={season.id} data-accent={competitionAccent(championship ?? {})}>
                  <Link href={`/csfmmph/competitions/${season.id}`} className="csf-choice csf-choice--accent">
                    <span className="csf-choice__logo">
                      {logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logo} alt="" width={44} height={44} loading="lazy" />
                      ) : (
                        <span className="csf-logo csf-logo--ph">{(championship?.name ?? 'CSF').slice(0, 2).toUpperCase()}</span>
                      )}
                    </span>
                    <span className="csf-choice__body">
                      <span className="csf-choice__title">{championship?.name ?? 'Compétition'}</span>
                      <span className="csf-choice__meta">
                        Saison {season.label} · {season.participant_count} participant(s)
                        {season.start_date ? ` · début ${formatDate(season.start_date)}` : ''}
                      </span>
                    </span>
                    <span className="csf-choice__end">
                      {application ? (
                        <StatusBadge status={application.status} />
                      ) : (
                        <span className="csf-choice__cta">{session ? 'Candidater ›' : 'Se connecter ›'}</span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {closedCups.map((item) => (
          <p key={item.id} className="csf-choice-note">
            {isBarrage(item)
              ? `${item.name} : réservé au 5e de chaque ligue, aucune candidature.`
              : `${item.name} : pas de candidature. Les qualifiés sont désignés à la clôture de chaque saison, ou ajoutés par un ADM principal.`}
          </p>
        ))}
      </section>
    </>
  );
}
