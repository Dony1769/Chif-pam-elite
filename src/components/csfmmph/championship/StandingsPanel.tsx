'use client';

import { Empty } from '@/components/csfmmph/ui';
import type { ChampionshipPageData } from '@/server/csfmmph/championship';
import type { CsfPhaseStandingRow } from '@/lib/csfmmph/types';
import { ChampionsGroups } from './ChampionsGroups';
import { FormDots, TeamIdentity, ZoneTag, teamHref } from './parts';
import { StandingsShare } from './StandingsShare';

export function StandingsPanel({ data, canManage, manageHref, champions = false }: {
  data: ChampionshipPageData;
  canManage: boolean;
  manageHref: ((participationId: string) => string) | null;
  champions?: boolean;
}) {
  const { standings, phases, finalRanking, zoneLegend } = data;
  const groupPhases = phases.filter((phase) => phase.groups.some((group) => group.name !== null));
  const hasGroups = groupPhases.length > 0;

  if (champions && groupPhases.length > 0) {
    return (
      <div className="csf-ch-stack">
        {canManage && data.season ? (
          <div className="csf-ch-share-row">
            <StandingsShare
              slug={data.championship.slug}
              seasonId={data.season.id}
              seasonLabel={data.season.label}
              championship={data.championship.name}
              view="groups"
            />
          </div>
        ) : null}
        {groupPhases.map((phase) => <ChampionsGroups key={phase.phaseId} phase={phase} />)}
      </div>
    );
  }

  if (standings.length === 0) {
    return <Empty title="Aucun classement pour cette saison.">Le classement se construit à partir des résultats validés.</Empty>;
  }

  return (
    <div className="csf-ch-stack">
      {zoneLegend.length > 0 ? (
        <ul className="csf-ch-legend csf-ch-legend--inline">
          {zoneLegend.map((zone) => (
            <li key={zone.label} className={`csf-ch-legend__item is-${zone.type}`}>
              <span className="csf-ch-zone__dot" aria-hidden />
              {zone.label}
            </li>
          ))}
        </ul>
      ) : null}

      {canManage && data.season ? (
        <div className="csf-ch-share-row">
          <StandingsShare
            slug={data.championship.slug}
            seasonId={data.season.id}
            seasonLabel={data.season.label}
            championship={data.championship.name}
          />
        </div>
      ) : null}

      <StandingsTable rows={standings} canManage={canManage} manageHref={manageHref} />

      {hasGroups ? (
        <section className="csf-ch-block">
          <header className="csf-ch-block__head">
            <h2 className="csf-ch-block__title">Phases et groupes</h2>
            <span className="csf-ch-block__hint">{phases.length} phase{phases.length > 1 ? 's' : ''}</span>
          </header>
          {phases.map((phase) => (
            <div key={phase.phaseId} className="csf-ch-phase">
              <h3 className="csf-ch-phase__title">
                <span>Phase {phase.ordinal}</span> {phase.phaseName}
              </h3>
              {phase.groups.map((group) => (
                <div key={`${phase.phaseId}-${group.name ?? 'global'}`} className="csf-ch-phase__group">
                  {group.name ? <h4 className="csf-ch-phase__group-name">{group.name}</h4> : null}
                  <StandingsTable rows={group.rows as never} compact />
                </div>
              ))}
            </div>
          ))}
        </section>
      ) : null}

      {finalRanking.length > 0 ? (
        <section className="csf-ch-block">
          <header className="csf-ch-block__head">
            <h2 className="csf-ch-block__title">Classement final officiel</h2>
            <span className="csf-ch-block__hint">Figé à la clôture</span>
          </header>
          <div className="csf-ch-table-wrap">
            <table className="csf-ch-table csf-ch-table--final">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Player</th>
                  <th scope="col" className="num">J</th>
                  <th scope="col" className="num">V</th>
                  <th scope="col" className="num">N</th>
                  <th scope="col" className="num">D</th>
                  <th scope="col" className="num">BP</th>
                  <th scope="col" className="num">BC</th>
                  <th scope="col" className="num">Pts</th>
                </tr>
              </thead>
              <tbody>
                {finalRanking.map((row) => (
                  <tr key={row.participation_id} className={row.position <= 3 ? `is-top is-top-${row.position}` : undefined}>
                    <td className="csf-ch-table__pos">{row.position}</td>
                    <td>
                      <TeamIdentity
                        team={row.team ? { name: row.team.name, clubName: row.team.clubName, logoPath: row.team.logoPath } : null}
                        href={row.team ? teamHref(row.team.code) : undefined}
                      />
                    </td>
                    <td className="num">{row.played}</td>
                    <td className="num">{row.wins}</td>
                    <td className="num">{row.draws}</td>
                    <td className="num">{row.losses}</td>
                    <td className="num">{row.goals_for}</td>
                    <td className="num">{row.goals_against}</td>
                    <td className="num csf-ch-table__pts">{row.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}

type Row = CsfPhaseStandingRow | (ChampionshipPageData['standings'][number]);

function StandingsTable({
  rows,
  canManage = false,
  manageHref = null,
  compact = false,
}: {
  rows: Row[];
  canManage?: boolean;
  manageHref?: ((participationId: string) => string) | null;
  compact?: boolean;
}) {
  return (
    <div className="csf-ch-table-wrap">
      <table className={`csf-ch-table${compact ? ' csf-ch-table--compact' : ''}`}>
        <thead>
          <tr>
            <th scope="col" className="csf-ch-table__pos">#</th>
            <th scope="col">Player</th>
            <th scope="col" className="num">J</th>
            <th scope="col" className="num csf-ch-col-opt">V</th>
            <th scope="col" className="num csf-ch-col-opt">N</th>
            <th scope="col" className="num csf-ch-col-opt">D</th>
            <th scope="col" className="num csf-ch-col-opt">BP</th>
            <th scope="col" className="num csf-ch-col-opt">BC</th>
            <th scope="col" className="num">Diff</th>
            <th scope="col" className="num csf-ch-table__pts">Pts</th>
            <th scope="col" className="csf-ch-col-form">Forme</th>
            {canManage && manageHref ? <th scope="col" className="csf-ch-col-opt">Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const zones = 'zones' in row ? row.zones : [];
            const form = 'form' in row ? row.form : [];
            const zoneType = zones[0]?.type;
            const champion = zones.some((zone) => zone.type === 'champion');
            return (
              <tr
                key={row.participation_id}
                className={`${zoneType ? `is-zone is-zone-${zoneType}` : ''}${champion ? ' is-champion-row' : ''}`.trim() || undefined}
              >
                <td className="csf-ch-table__pos">
                  <span className="csf-ch-table__rank">{row.position}</span>
                </td>
                <td className="csf-ch-table__team">
                  {champion ? (
                    <svg className="csf-ch-crown" viewBox="0 0 24 24" role="img" aria-label="Champion" focusable="false">
                      <path d="M3 8.2 7.4 12 12 4.6 16.6 12 21 8.2V18a1.4 1.4 0 0 1-1.4 1.4H4.4A1.4 1.4 0 0 1 3 18V8.2Z" fill="currentColor" />
                    </svg>
                  ) : null}
                  <TeamIdentity
                    team={{ name: row.display_name || row.nickname, clubName: row.club_name ?? null, logoPath: row.logo_path }}
                    href={teamHref(row.community_code)}
                  />
                  <ZoneTag zones={zones} />
                </td>
                <td className="num">{row.played}</td>
                <td className="num csf-ch-col-opt">{row.wins}</td>
                <td className="num csf-ch-col-opt">{row.draws}</td>
                <td className="num csf-ch-col-opt">{row.losses}</td>
                <td className="num csf-ch-col-opt">{row.goals_for}</td>
                <td className="num csf-ch-col-opt">{row.goals_against}</td>
                <td className="num">{row.goal_diff > 0 ? `+${row.goal_diff}` : row.goal_diff}</td>
                <td className="num csf-ch-table__pts">{row.points}</td>
                <td className="csf-ch-col-form"><FormDots form={form} /></td>
                {canManage && manageHref ? (
                  <td className="csf-ch-col-opt">
                    <a className="csf-btn csf-btn--ghost csf-btn--sm" href={manageHref(row.participation_id)}>Club / logo</a>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
