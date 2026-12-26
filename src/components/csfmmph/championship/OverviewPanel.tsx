'use client';

import Link from 'next/link';
import { Empty } from '@/components/csfmmph/ui';
import { isChampionsLeague } from '@/lib/csfmmph/cycle';
import type { ChampionshipPageData } from '@/server/csfmmph/championship';
import { ChampionsGroups } from './ChampionsGroups';
import { LineupBoard } from './LineupBoard';
import { MatchList } from './MatchList';
import { FormDots, TeamIdentity, teamHref } from './parts';

export function OverviewPanel({
  data,
  canManage = false,
  slug,
  seasonId = null,
}: {
  data: ChampionshipPageData;
  canManage?: boolean;
  slug: string;
  seasonId?: string | null;
}) {
  const { standings, matches, summary, scorers, podium, archived, zoneLegend } = data;
  const played = matches.filter((match) => match.counted && match.homeScore !== null);
  const groupPhases = data.phases.filter((phase) => phase.groups.some((group) => group.name !== null));
  const hasKnockout = data.phases.some((phase) => phase.phaseType === 'knockout');
  const recent = [...played].sort((a, b) => matchOrder(b) - matchOrder(a)).slice(0, 5);
  const upcoming = matches
    .filter((match) => !match.counted && match.status !== 'cancelled')
    .sort((a, b) => (a.matchday ?? 0) - (b.matchday ?? 0))
    .slice(0, 5);
  const top = standings.slice(0, 5);
  const lineup = (
    <LineupBoard
      matches={matches}
      currentMatchday={data.lineupMatchday}
      unique={isChampionsLeague(data.championship)}
    />
  );

  return (
    <div className="csf-ch-overview">
      {groupPhases.length === 0 ? lineup : null}

      {groupPhases.length > 0 ? (
        <div className="csf-ch-stack">
          {groupPhases.map((phase) => (
            <ChampionsGroups
              key={phase.phaseId}
              phase={phase}
              competition={data.championship.short_name || data.championship.name}
              showQualification={hasKnockout}
            />
          ))}
        </div>
      ) : null}

      {groupPhases.length > 0 ? lineup : null}

      {groupPhases.length === 0 ? (
        <section className="csf-ch-block">
          <header className="csf-ch-block__head">
            <h2 className="csf-ch-block__title">Course au titre</h2>
            <span className="csf-ch-block__hint">
              {summary.currentMatchday ? `Journée ${summary.currentMatchday}` : 'Avant-saison'}
              {summary.totalMatchdays ? ` / ${summary.totalMatchdays}` : ''}
            </span>
          </header>
          {top.length === 0 ? (
            <Empty title="Classement en préparation.">Il apparaîtra dès que les participants seront confirmés.</Empty>
          ) : (
            <ol className="csf-ch-race">
              {top.map((row) => (
                <li
                  key={row.participation_id}
                  className={`csf-ch-race__row${row.zones[0] ? ` is-zone-${row.zones[0].type}` : ''}`}
                >
                  <span className="csf-ch-race__pos">{row.position}</span>
                  <TeamIdentity
                    team={{ name: row.display_name || row.nickname, clubName: row.club_name ?? null, logoPath: row.logo_path }}
                    href={teamHref(row.community_code)}
                    align="start"
                  />
                  <span className="csf-ch-race__form"><FormDots form={row.form} /></span>
                  <span className="csf-ch-race__pts">{row.points}<small>pts</small></span>
                </li>
              ))}
            </ol>
          )}
          {zoneLegend.length > 0 ? (
            <ul className="csf-ch-legend">
              {zoneLegend.map((zone) => (
                <li key={zone.label} className={`csf-ch-legend__item is-${zone.type}`}>
                  <span className="csf-ch-zone__dot" aria-hidden />
                  {zone.label}
                </li>
              ))}
            </ul>
          ) : null}
          <Link href={tabHref(data, 'standings')} className="csf-ch-block__more">Classement complet →</Link>
        </section>
      ) : null}

      <section className="csf-ch-block">
        <header className="csf-ch-block__head">
          <h2 className="csf-ch-block__title">Meilleurs buteurs</h2>
          <span className="csf-ch-block__hint">{summary.goals} but{summary.goals > 1 ? 's' : ''}</span>
        </header>
        {scorers.length === 0 ? (
          <p className="csf-ch-note">Aucun but enregistré pour l’instant.</p>
        ) : (
          <ol className="csf-ch-rank">
            {scorers.slice(0, 5).map((scorer, index) => (
              <li key={scorer.participationId} className="csf-ch-rank__row">
                <span className="csf-ch-rank__pos">{index + 1}</span>
                <TeamIdentity
                  team={{ name: scorer.name, clubName: scorer.clubName, logoPath: scorer.logoPath }}
                  href={teamHref(scorer.code)}
                  align="start"
                />
                <span className="csf-ch-rank__value">{scorer.goals}<small>buts</small></span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="csf-ch-block">
        <header className="csf-ch-block__head">
          <h2 className="csf-ch-block__title">Derniers résultats</h2>
          <Link href={tabHref(data, 'matches')} className="csf-ch-block__hint csf-ch-block__link">Tout voir</Link>
        </header>
        {recent.length === 0 ? (
          <p className="csf-ch-note">Les premiers résultats validés apparaîtront ici.</p>
        ) : (
          <MatchList matches={recent} canManage={canManage} seasonId={seasonId} slug={slug} />
        )}
      </section>

      <section className="csf-ch-block">
        <header className="csf-ch-block__head">
          <h2 className="csf-ch-block__title">Prochaines affiches</h2>
          <span className="csf-ch-block__hint">{summary.matchesScheduled} à jouer</span>
        </header>
        {upcoming.length === 0 ? (
          <p className="csf-ch-note">Le calendrier sera publié par la direction du championnat.</p>
        ) : (
          <MatchList matches={upcoming} canManage={canManage} seasonId={seasonId} slug={slug} />
        )}
      </section>

      <section className="csf-ch-block csf-ch-block--wide">
        <header className="csf-ch-block__head">
          <h2 className="csf-ch-block__title">Résumé de la saison</h2>
        </header>
        <div className="csf-ch-facts">
          <div className="csf-ch-fact"><b>{summary.participants}</b><span>Participants</span></div>
          <div className="csf-ch-fact"><b>{summary.matchesPlayed}</b><span>Matchs joués</span></div>
          <div className="csf-ch-fact"><b>{summary.goals}</b><span>Buts inscrits</span></div>
          <div className="csf-ch-fact"><b>{summary.goalsPerMatch}</b><span>Buts par match</span></div>
          <div className="csf-ch-fact"><b>{summary.drawRate}%</b><span>Matchs nuls</span></div>
          <div className="csf-ch-fact"><b>{summary.biggestWin ? summary.biggestWin.margin : '—'}</b><span>Plus large écart</span></div>
        </div>
        {summary.biggestWin ? (
          <p className="csf-ch-note">Plus large victoire : <strong>{summary.biggestWin.label}</strong></p>
        ) : null}
      </section>

      {archived && podium.length > 0 ? (
        <section className="csf-ch-block csf-ch-block--wide">
          <header className="csf-ch-block__head">
            <h2 className="csf-ch-block__title">Podium officiel</h2>
            <span className="csf-ch-block__hint">Saison clôturée</span>
          </header>
          <div className="csf-ch-podium">
            {podium.map((entry) => (
              <div key={entry.position} className={`csf-ch-podium__item is-${entry.position}`}>
                <span className="csf-ch-podium__rank">{entry.position === 1 ? 'Champion' : `${entry.position}ᵉ`}</span>
                <TeamIdentity
                  team={{ name: entry.name, clubName: null, logoPath: entry.logoPath }}
                  href={teamHref(entry.code)}
                  size="lg"
                  align="start"
                />
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function matchOrder(match: { matchday: number | null; scheduledAt: string | null }) {
  return (match.matchday ?? 0) * 1e6 + (match.scheduledAt ? new Date(match.scheduledAt).getTime() / 1e6 : 0);
}

export function tabHref(data: ChampionshipPageData, tab: string) {
  const params = new URLSearchParams();
  if (data.season) params.set('season', data.season.id);
  params.set('tab', tab);
  return `/csfmmph/championships/${data.championship.slug}?${params.toString()}`;
}
