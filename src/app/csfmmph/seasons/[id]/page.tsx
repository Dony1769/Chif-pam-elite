import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/csfmmph/PageHero';
import { CsfLogo, Empty, MatchMeta, MatchRow, SectionHead, StandingsTable, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import type { CsfChampionship } from '@/lib/csfmmph/types';
import { csfPublicClient } from '@/server/csfmmph/client';
import { getSeason, getSeasonStandings } from '@/server/csfmmph/data';
import { listSeasonMatches } from '@/server/csfmmph/home';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const season = await getSeason(id);
  return { title: season ? `Saison ${season.label}` : 'Saison' };
}

export default async function SeasonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const season = await getSeason(id);
  if (!season) notFound();

  const [standings, matches] = await Promise.all([getSeasonStandings(id), listSeasonMatches(id)]);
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

  const grouped = new Map<string, typeof matches>();
  for (const match of matches) {
    const key = match.roundLabel || (match.matchday ? `Journée ${match.matchday}` : 'Matchs');
    grouped.set(key, [...(grouped.get(key) ?? []), match]);
  }

  return (
    <>
      <section className="csf-hero csf-hero--compact csf-season-hero">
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
              <span className="csf-small csf-muted">{formatDate(season.start_date)} → {formatDate(season.end_date)}</span>
            </div>
          </div>
          <div className="csf-stats" style={{ minWidth: 280 }}>
            <div className="csf-stat"><b>{season.participant_count}</b><span>Participants</span></div>
            <div className="csf-stat"><b>{season.match_count}</b><span>Matchs</span></div>
            <div className="csf-stat"><b>{standings.filter((row) => row.played > 0).length}</b><span>Actifs</span></div>
          </div>
        </div>
      </section>

      <nav className="csf-jump-nav" aria-label="Sections de la saison">
        <a href="#classement">Classement</a>
        <a href="#buteurs">Buteurs</a>
        <a href="#calendrier">Calendrier</a>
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
              <div className="csf-stat"><b>{formatDate(season.closed_at)}</b><span>Clôture</span></div>
            </div>
          </div>
        </section>
      ) : null}

      <section className="csf-section">
        <SectionHead kicker="Classement" title="Classement de la saison" id="classement" />
        <StandingsTable rows={standings} />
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
                        <span className="csf-team-name">{row.display_name || row.nickname}</span>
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
                  {group.map((match) => (
                    <div key={match.id}>
                      <MatchRow match={match} />
                      <div className="csf-spread" style={{ marginTop: 6 }}>
                        <MatchMeta match={match} />
                        <StatusBadge status={match.status} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
