'use client';

import { Empty } from '@/components/csfmmph/ui';
import type { ChampionshipPageData } from '@/server/csfmmph/championship';
import { FormDots, TeamIdentity, teamHref } from './parts';

export function StatsPanel({ data }: { data: ChampionshipPageData }) {
  const { summary, scorers, defences, standings } = data;
  const played = standings.filter((row) => row.played > 0);
  const maxGoals = Math.max(1, ...played.map((row) => row.goals_for));
  const maxConceded = Math.max(1, ...played.map((row) => row.goals_against));

  if (summary.matchesPlayed === 0) {
    return (
      <Empty title="Les statistiques arrivent avec les premiers résultats.">
        Buts, séries et forme sont calculés uniquement à partir des résultats validés.
      </Empty>
    );
  }

  return (
    <div className="csf-ch-stack">
      <div className="csf-ch-facts">
        <div className="csf-ch-fact"><b>{summary.goals}</b><span>Buts inscrits</span></div>
        <div className="csf-ch-fact"><b>{summary.goalsPerMatch}</b><span>Buts par match</span></div>
        <div className="csf-ch-fact"><b>{summary.matchesPlayed}</b><span>Matchs joués</span></div>
        <div className="csf-ch-fact"><b>{summary.drawRate}%</b><span>Matchs nuls</span></div>
        <div className="csf-ch-fact"><b>{summary.biggestWin ? summary.biggestWin.margin : '—'}</b><span>Plus large écart</span></div>
        <div className="csf-ch-fact"><b>{played.length}</b><span>Équipes actives</span></div>
      </div>

      <div className="csf-ch-cols">
        <section className="csf-ch-block">
          <header className="csf-ch-block__head">
            <h2 className="csf-ch-block__title">Meilleurs buteurs</h2>
            <span className="csf-ch-block__hint">Buts marqués</span>
          </header>
          {scorers.length === 0 ? (
            <p className="csf-ch-note">Aucun but enregistré.</p>
          ) : (
            <ol className="csf-ch-rank">
              {scorers.map((scorer, index) => (
                <li key={scorer.participationId} className="csf-ch-rank__row">
                  <span className="csf-ch-rank__pos">{index + 1}</span>
                  <TeamIdentity
                    team={{ name: scorer.name, clubName: scorer.clubName, logoPath: scorer.logoPath }}
                    href={teamHref(scorer.code)}
                  />
                  <span className="csf-ch-rank__value">
                    {scorer.goals}
                    <small>{scorer.goalsPerMatch}/m</small>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="csf-ch-block">
          <header className="csf-ch-block__head">
            <h2 className="csf-ch-block__title">Meilleures défenses</h2>
            <span className="csf-ch-block__hint">Buts encaissés</span>
          </header>
          {defences.length === 0 ? (
            <p className="csf-ch-note">Aucune défense classée.</p>
          ) : (
            <ol className="csf-ch-rank">
              {defences.map((row, index) => (
                <li key={row.participationId} className="csf-ch-rank__row">
                  <span className="csf-ch-rank__pos">{index + 1}</span>
                  <TeamIdentity
                    team={{ name: row.name, clubName: row.clubName, logoPath: row.logoPath }}
                    href={teamHref(row.code)}
                  />
                  <span className="csf-ch-rank__value">
                    {row.conceded}
                    <small>{row.played} m</small>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section className="csf-ch-block">
        <header className="csf-ch-block__head">
          <h2 className="csf-ch-block__title">Profil offensif et défensif</h2>
          <span className="csf-ch-block__hint">Buts pour / contre</span>
        </header>
        <div className="csf-ch-bars">
          {played.map((row) => (
            <div key={row.participation_id} className="csf-ch-bar">
              <TeamIdentity
                team={{ name: row.display_name || row.nickname, clubName: row.club_name ?? null, logoPath: row.logo_path }}
                href={teamHref(row.community_code)}
              />
              <span className="csf-ch-bar__track" title={`${row.goals_for} buts marqués`}>
                <span className="csf-ch-bar__fill is-attack" style={{ width: `${Math.round((row.goals_for / maxGoals) * 100)}%` }} />
                <span className="csf-ch-bar__value">{row.goals_for}</span>
              </span>
              <span className="csf-ch-bar__track" title={`${row.goals_against} buts encaissés`}>
                <span className="csf-ch-bar__fill is-defence" style={{ width: `${Math.round((row.goals_against / maxConceded) * 100)}%` }} />
                <span className="csf-ch-bar__value">{row.goals_against}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="csf-ch-block">
        <header className="csf-ch-block__head">
          <h2 className="csf-ch-block__title">Forme récente</h2>
          <span className="csf-ch-block__hint">5 derniers matchs</span>
        </header>
        <div className="csf-ch-formtable">
          {standings.map((row) => (
            <div key={row.participation_id} className="csf-ch-formtable__row">
              <span className="csf-ch-formtable__pos">{row.position}</span>
              <TeamIdentity
                team={{ name: row.display_name || row.nickname, clubName: row.club_name ?? null, logoPath: row.logo_path }}
                href={teamHref(row.community_code)}
              />
              <FormDots form={row.form} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
