import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/csfmmph/PageHero';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { CsfLogo, Empty, SectionHead, StandingsTable, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { MatchScoreCard } from '@/components/csfmmph/premium/cards';
import { competitionAccent } from '@/lib/csfmmph/identity';
import { isChampionsLeague } from '@/lib/csfmmph/cycle';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
import type { CsfChampionship, CsfPhaseStandingRow, CsfSeasonApplication } from '@/lib/csfmmph/types';
import { csfPublicClient } from '@/server/csfmmph/client';
import {
  getPhaseStandings, getSeason, getSeasonFinalRanking, getSeasonRegistration, getSeasonStandings,
  listAdminBadges, listMemberApplications, listSeasonPhases,
} from '@/server/csfmmph/data';
import { listSeasonMatches } from '@/server/csfmmph/home';
import { canManageChampionship, getCsfSession } from '@/server/csfmmph/session';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const season = await getSeason(id);
  const title = season ? `Saison ${season.label}` : 'Saison';
  const description = season
    ? `Calendrier, classement, résultats et statistiques de la saison ${season.label}.`
    : 'Saison officielle de la CSFMMPH.';
  return {
    title,
    description,
    alternates: { canonical: `/csfmmph/seasons/${id}` },
    openGraph: { type: 'website', title, description, url: `/csfmmph/seasons/${id}` },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function SeasonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const season = await getSeason(id);
  if (!season) notFound();

  const session = await getCsfSession();
  const canManage = Boolean(session && canManageChampionship(session, season.championship_id));
  const manageHref = (row: { participation_id: string }) =>
    `/csfmmph/admin/championships/${season.championship_id}?season=${season.id}#participant-${row.participation_id}`;
  const [standings, matches, phases, registration, applications, finalRanking, badges] = await Promise.all([
    getSeasonStandings(id),
    listSeasonMatches(id),
    listSeasonPhases(id),
    getSeasonRegistration(id),
    session ? listMemberApplications(session.member.id) : Promise.resolve([] as CsfSeasonApplication[]),
    getSeasonFinalRanking(id),
    listAdminBadges(),
  ]);
  const phaseTables = await Promise.all(phases.map(async (phase) => ({
    phase,
    rows: await getPhaseStandings(phase.id),
  })));
  const currentApplication = applications.find((application) => application.season_id === id && application.status !== 'withdrawn');
  const standingsByParticipation = new Map(standings.map((row) => [row.participation_id, row]));
  const db = csfPublicClient();

  let championship: Pick<CsfChampionship, 'id' | 'name' | 'slug'> | null = null;
  let champion: { nickname: string; code: string; logo: string | null } | null = null;
  let topScorer: { nickname: string; goals: number } | null = null;

  if (db) {
    const { data: champ } = await db
      .from('csf_championships')
      .select('id, name, slug')
      .eq('id', season.championship_id)
      .maybeSingle();
    championship = champ ?? null;

    if (season.champion_participation_id) {
      const { data: participation } = await db
        .from('csf_participations')
        .select('id, logo_asset_id, csf_members(nickname, community_code)')
        .eq('id', season.champion_participation_id)
        .maybeSingle();
      const member = participation?.csf_members as { nickname?: string; community_code?: string } | null;
      let logo: string | null = null;
      if (participation?.logo_asset_id) {
        const { data: asset } = await db
          .from('csf_participation_assets')
          .select('storage_path')
          .eq('id', participation.logo_asset_id)
          .maybeSingle();
        logo = asset?.storage_path ?? null;
      }
      if (member?.nickname) champion = { nickname: member.nickname, code: member.community_code ?? '', logo };
    }

  }

  const scorers = [...standings]
    .filter((row) => row.played > 0)
    .sort((a, b) => b.goals_for - a.goals_for || a.played - b.played)
    .slice(0, 10);
  const bestScorer = scorers[0];
  if (bestScorer) topScorer = { nickname: bestScorer.nickname, goals: bestScorer.goals_for };

  const distinctPhases = phaseTables.length > 1
    || phaseTables.some(({ rows }) => rows.some((row) => Boolean(row.group_name)));

  const grouped = new Map<string, typeof matches>();
  for (const match of matches) {
    const key = match.roundLabel || (match.matchday ? `Journée ${match.matchday}` : 'Matchs');
    grouped.set(key, [...(grouped.get(key) ?? []), match]);
  }

  return (
    <div className="csf-page-enter" data-accent={competitionAccent(championship ?? {})}>
      <section className="csf-cinema csf-comp-hero">
        <div className="csf-cinema__inner">
        <Breadcrumbs items={[
          { href: '/csfmmph/championships', label: 'Championnats' },
          ...(championship ? [{ href: `/csfmmph/championships/${championship.slug}`, label: championship.name }] : []),
          { label: `Saison ${season.label}` },
        ]} />
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">
              {championship ? (
                <Link href={`/csfmmph/championships/${championship.slug}`}>{championship.name}</Link>
              ) : 'Championnat'}
            </div>
            <h1 className="csf-h1">Saison <span className="csf-figure">{season.label}</span></h1>
            <div className="csf-row">
              <StatusBadge status={season.status} />
              {season.start_date || season.end_date ? (
                <span className="csf-small csf-muted">{formatDate(season.start_date)} → {formatDate(season.end_date)}</span>
              ) : (
                <span className="csf-small csf-muted">Dates à confirmer</span>
              )}
            </div>
            <div className="csf-row" style={{ marginTop: 12 }}>
              <ShareLinks
                url={csfAbsoluteUrl(`/csfmmph/seasons/${season.id}`)}
                title={`Saison ${season.label}${championship ? ` — ${championship.name}` : ''}`}
                text={`Suivez la saison ${season.label} sur CSFMMPH.`}
              />
              {season.status === 'archived' || season.status === 'completed' ? (
                <Link href={`/csfmmph/seasons/${season.id}/ceremony`} className="csf-btn csf-btn--gold csf-btn--sm">
                  Cérémonie de clôture
                </Link>
              ) : null}
              {canManage ? (
                <Link
                  href={`/csfmmph/admin/championships/${season.championship_id}?season=${season.id}`}
                  className="csf-btn csf-btn--ghost csf-btn--sm"
                >
                  Clubs et logos
                </Link>
              ) : null}
            </div>
          </div>
        </div>
        </div>
        <div className="csf-cinema__kpis">
          <div className="csf-kpi"><b className="csf-kpi__value">{season.participant_count}</b><span className="csf-kpi__label">Participants</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value">{season.match_count}</b><span className="csf-kpi__label">Matchs</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value">{standings.filter((row) => row.played > 0).length}</b><span className="csf-kpi__label">Actifs</span></div>
        </div>
      </section>

      <nav className="csf-jump-nav" aria-label="Sections de la saison">
        {phases.length > 0 ? <a href="#phases">Phases</a> : null}
        <a href="#classement">Classement</a>
        <a href="#buteurs">Buteurs</a>
        <a href="#calendrier">Calendrier</a>
        {finalRanking.length > 0 ? <a href="#final">Classement final</a> : null}
      </nav>

      {champion ? (
        <section className="csf-card csf-card--gold">
          <div className="csf-crown">Champion officiel · Saison {season.label}</div>
          <div className="csf-spread">
            <Link href={`/csfmmph/players/${champion.code}`} className="csf-hero-champion">
              <CsfLogo path={champion.logo} name={champion.nickname} size="xl" />
              <div>
                <div className="csf-h1">{champion.nickname}</div>
                <div className="csf-small csf-muted">{champion.code} · {championship?.name}</div>
              </div>
            </Link>
            <div className="csf-stats" style={{ minWidth: 240 }}>
              {topScorer ? (
                <div className="csf-stat"><b>{topScorer.goals}</b><span>Meilleur buteur · {topScorer.nickname}</span></div>
              ) : null}
              {season.closed_at ? <div className="csf-stat"><b>{formatDate(season.closed_at)}</b><span>Clôture</span></div> : null}
            </div>
          </div>
        </section>
      ) : null}

      {season.status === 'registration' && registration ? (
        <section className="csf-section">
          <SectionHead kicker="Candidatures" title="Rejoindre cette compétition" />
          <div className="csf-card">
            <p className="csf-small csf-muted">
              Places : {season.participant_count} / {registration.max_participants ?? 'illimité'}
              {registration.registration_closes_at ? ` · Clôture : ${formatDate(registration.registration_closes_at)}` : ''}
            </p>
            {championship && isChampionsLeague(championship) ? (
              <p className="csf-card-text">
                La {championship.name} réunit les qualifiés de la saison. Les candidatures sont fermées.
              </p>
            ) : currentApplication ? (
              <div className="csf-alert">Candidature : <StatusBadge status={currentApplication.status} /></div>
            ) : (
              <Link href={`/csfmmph/competitions/${season.id}`} className="csf-btn csf-btn--gold">
                {session ? 'Déposer ma candidature' : 'Se connecter pour candidater'}
              </Link>
            )}
          </div>
        </section>
      ) : null}

      {distinctPhases ? (
        <section className="csf-section">
          <SectionHead kicker="Architecture sportive" title="Phases de la compétition" id="phases" />
          {phaseTables.map(({ phase, rows }) => {
            const typedRows = rows as CsfPhaseStandingRow[];
            const groups = [...new Set(typedRows.map((row) => row.group_name).filter(Boolean))] as string[];
            return (
              <div key={phase.id} className="csf-card" style={{ marginBottom: 16 }}>
                <div className="csf-card-head">
                  <div>
                    <div className="csf-kicker">Phase {phase.ordinal} · {phase.phase_type}</div>
                    <h3 className="csf-card-title">{phase.name}</h3>
                  </div>
                  <StatusBadge status={phase.status} />
                </div>
                {typedRows.length === 0 ? (
                  <p className="csf-small csf-muted">Aucun classement disponible pour cette phase.</p>
                ) : groups.length > 0 ? groups.map((group) => (
                  <div key={group} style={{ marginTop: 12 }}>
                    <h4 className="csf-h3">{group}</h4>
                    <StandingsTable
                      rows={typedRows.filter((row) => row.group_name === group)}
                      manageHref={canManage ? manageHref : undefined}
                      manageLabel="Club / logo"
                    />
                  </div>
                )) : (
                  <StandingsTable
                    rows={typedRows}
                    badges={badges}
                    manageHref={canManage ? manageHref : undefined}
                    manageLabel="Club / logo"
                  />
                )}
              </div>
            );
          })}
        </section>
      ) : null}

      <section className="csf-section">
        <SectionHead kicker="Classement" title="Classement de la saison" id="classement" />
        <StandingsTable rows={standings} badges={badges} manageHref={canManage ? manageHref : undefined} manageLabel="Club / logo" />
      </section>

      <section className="csf-section">
        <SectionHead kicker="Buteurs" title="Classement des buteurs" id="buteurs" />
        {scorers.length === 0 ? (
          <Empty title="Aucun but enregistré.">Le classement des buteurs apparaîtra avec les premiers résultats validés.</Empty>
        ) : (
          <div className="csf-table-wrap">
            <table className="csf-table csf-table--ranked">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Player</th>
                  <th scope="col" className="num">Buts</th>
                  <th scope="col" className="num">Matchs</th>
                  <th scope="col" className="num">Moyenne</th>
                </tr>
              </thead>
              <tbody>
                {scorers.map((row, index) => (
                  <tr key={row.participation_id}>
                    <td className="pos" data-label="Position">{index + 1}</td>
                    <td className="csf-cell-team">
                      <Link className="csf-team" href={`/csfmmph/players/${row.community_code}`}>
                        <CsfLogo path={row.logo_path} name={row.nickname} size="sm" />
                        <span className="csf-std__names">
                          <span className="csf-team-name">{row.display_name || row.nickname}</span>
                          {row.club_name ? <span className="csf-std__club">{row.club_name}</span> : null}
                        </span>
                      </Link>
                    </td>
                    <td className="num" data-label="Buts"><strong>{row.goals_for}</strong></td>
                    <td className="num" data-label="Matchs">{row.played}</td>
                    <td className="num" data-label="Moyenne">{(row.goals_for / Math.max(row.played, 1)).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="csf-section">
        <SectionHead kicker="Calendrier" title="Matchs et résultats" id="calendrier" />
        {matches.length === 0 ? (
          <Empty title="Le calendrier n’a pas encore été généré.">Les affiches apparaîtront dès que la direction aura publié le calendrier.</Empty>
        ) : (
          <div className="csf-section">
            {Array.from(grouped.entries()).map(([label, group]) => (
              <div key={label} className="csf-card">
                <div className="csf-card-head">
                  <h3 className="csf-card-title">{label}</h3>
                  <span className="csf-small csf-muted">{group.length} match(s)</span>
                </div>
                <div className="csf-section">
                  {group.map((match) => <MatchScoreCard key={match.id} match={match} />)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {finalRanking.length > 0 ? (
        <section className="csf-section">
          <SectionHead kicker="Officiel" title="Classement final" id="final" />
          <div className="csf-table-wrap">
            <table className="csf-table">
              <thead>
                <tr><th>#</th><th>Player</th><th className="num">J</th><th className="num">V</th><th className="num">N</th><th className="num">D</th><th className="num">BP</th><th className="num">BC</th><th className="num">Pts</th></tr>
              </thead>
              <tbody>
                {finalRanking.map((row) => {
                  const standing = standingsByParticipation.get(row.participation_id);
                  return (
                  <tr key={row.participation_id}>
                    <td>{row.position}</td>
                    <td>
                      {standing ? (
                        <Link className="csf-team" href={`/csfmmph/players/${standing.community_code}`}>
                          <CsfLogo path={standing.logo_path} name={standing.nickname} size="sm" />
                          <span className="csf-std__names">
                            <span className="csf-team-name">{standing.display_name || standing.nickname}</span>
                            {standing.club_name ? <span className="csf-std__club">{standing.club_name}</span> : null}
                          </span>
                        </Link>
                      ) : (row.phase_reached ?? 'Participant')}
                      {row.group_name ? <span className="csf-small csf-muted"> · {row.group_name}</span> : null}
                    </td>
                    <td className="num">{row.played}</td>
                    <td className="num">{row.wins}</td>
                    <td className="num">{row.draws}</td>
                    <td className="num">{row.losses}</td>
                    <td className="num">{row.goals_for}</td>
                    <td className="num">{row.goals_against}</td>
                    <td className="num">{row.points}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
