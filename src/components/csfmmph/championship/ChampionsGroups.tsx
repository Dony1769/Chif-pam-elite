'use client';

import type { BestThirdRow, PhaseTableGroup, PhaseTableView } from '@/lib/csfmmph/championship-view';
import { knockoutRoundName } from '@/lib/csfmmph/specials';
import type { CsfPhaseStandingRow } from '@/lib/csfmmph/types';
import { TeamIdentity, teamHref } from './parts';

function statusOf(row: CsfPhaseStandingRow, group: PhaseTableGroup, bestThirds: BestThirdRow[]) {
  if (group.qualifiedIds.includes(row.participation_id)) return 'qualified';
  const third = bestThirds.find((entry) => entry.participation_id === row.participation_id);
  if (third) return third.qualified ? 'rescued' : 'out';
  return 'out';
}

function GroupCard({ group, index, bestThirds }: {
  group: PhaseTableGroup;
  index: number;
  bestThirds: BestThirdRow[];
}) {
  return (
    <article className="csf-cl-group" style={{ ['--i' as string]: index }}>
      <header className="csf-cl-group__head">
        <span className="csf-cl-group__star" aria-hidden>★</span>
        <h3 className="csf-cl-group__title">{group.name ?? 'Groupe'}</h3>
      </header>
      <table className="csf-cl-table">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Player</th>
            <th scope="col" className="num">J</th>
            <th scope="col" className="num">Diff</th>
            <th scope="col" className="num">Pts</th>
          </tr>
        </thead>
        <tbody>
          {group.rows.length === 0 ? (
            <tr className="csf-cl-pending">
              <td colSpan={5}>En attente des joueurs</td>
            </tr>
          ) : null}
          {group.rows.map((row) => {
            const status = statusOf(row, group, bestThirds);
            return (
              <tr key={row.participation_id} className={`is-${status}`}>
                <td className="num">
                  <span className="csf-cl-pos" aria-hidden>{row.position}</span>
                </td>
                <td>
                  <TeamIdentity
                    team={{
                      name: row.display_name || row.nickname,
                      code: row.community_code,
                      clubName: row.club_name ?? null,
                      logoPath: row.logo_path,
                    }}
                    href={teamHref(row.community_code)}
                  />
                </td>
                <td className="num">{row.played}</td>
                <td className="num">{row.goal_diff > 0 ? `+${row.goal_diff}` : row.goal_diff}</td>
                <td className="num csf-cl-pts">{row.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </article>
  );
}

export function ChampionsGroups({
  phase,
  competition = 'Phase de groupes',
  showQualification = true,
}: {
  phase: PhaseTableView;
  competition?: string;
  showQualification?: boolean;
}) {
  const total = phase.groups.length * phase.qualifiersPerGroup + phase.bestThirds;
  const nextRound = knockoutRoundName(total);
  return (
    <section className="csf-cl">
      <header className="csf-cl-head">
        <div>
          <p className="csf-cl-kicker">{competition}</p>
          <h2 className="csf-cl-title">{phase.phaseName}</h2>
          <p className="csf-cl-sub">
            {phase.groups.length} groupes · {phase.qualifiersPerGroup} qualifiés directs par groupe
            {phase.bestThirds > 0 ? ` · ${phase.bestThirds} meilleurs troisièmes` : ''}
            {showQualification ? ` · ${total} billets pour les ${nextRound.toLowerCase()}` : ''}
          </p>
        </div>
        {showQualification ? (
          <ul className="csf-cl-legend">
            <li className="is-qualified"><span aria-hidden />Qualifié direct</li>
            {phase.bestThirds > 0 ? <li className="is-rescued"><span aria-hidden />Repêché</li> : null}
            <li className="is-out"><span aria-hidden />Éliminé</li>
          </ul>
        ) : null}
      </header>

      <div className="csf-cl-grid">
        {phase.groups.map((group, index) => (
          <GroupCard key={group.name ?? index} group={group} index={index} bestThirds={phase.bestThirdsTable} />
        ))}
      </div>

      {phase.bestThirds > 0 && phase.bestThirdsTable.length > 0 ? (
        <div className="csf-cl-thirds">
          <header className="csf-cl-thirds__head">
            <h3 className="csf-cl-thirds__title">Meilleurs troisièmes</h3>
            <span className="csf-cl-thirds__hint">
              {Math.min(phase.bestThirds, phase.bestThirdsTable.length)} repêchés sur {phase.bestThirdsTable.length}
            </span>
          </header>
          <div className="csf-ch-table-wrap">
            <table className="csf-cl-table csf-cl-table--thirds">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Groupe</th>
                  <th scope="col">Player</th>
                  <th scope="col" className="num">J</th>
                  <th scope="col" className="num">V</th>
                  <th scope="col" className="num">Diff</th>
                  <th scope="col" className="num">BP</th>
                  <th scope="col" className="num">Pts</th>
                  <th scope="col">Statut</th>
                </tr>
              </thead>
              <tbody>
                {phase.bestThirdsTable.map((row, index) => (
                  <tr key={row.participation_id} className={row.qualified ? 'is-rescued' : 'is-out'}>
                    <td className="num">{index + 1}</td>
                    <td>{row.group_name ?? '—'}</td>
                    <td>
                      <TeamIdentity
                        team={{
                          name: row.display_name || row.nickname,
                          code: row.community_code,
                          clubName: row.club_name ?? null,
                          logoPath: row.logo_path,
                        }}
                        href={teamHref(row.community_code)}
                      />
                    </td>
                    <td className="num">{row.played}</td>
                    <td className="num">{row.wins}</td>
                    <td className="num">{row.goal_diff > 0 ? `+${row.goal_diff}` : row.goal_diff}</td>
                    <td className="num">{row.goals_for}</td>
                    <td className="num csf-cl-pts">{row.points}</td>
                    <td>
                      <span className={`csf-cl-badge${row.qualified ? ' is-in' : ''}`}>
                        {row.qualified ? 'Qualifié' : 'Éliminé'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </section>
  );
}
