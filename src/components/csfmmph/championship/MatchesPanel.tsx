'use client';

import { useMemo, useState } from 'react';
import { Empty } from '@/components/csfmmph/ui';
import type { ChampionshipPageData } from '@/server/csfmmph/championship';
import { filterMatches, matchdaysOf, splitRounds } from '@/lib/csfmmph/championship-view';
import { MatchLine, teamOptions } from './parts';

type Filter = 'all' | 'upcoming' | 'results';

export function MatchesPanel({ data }: { data: ChampionshipPageData }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [matchday, setMatchday] = useState<number | 'all'>('all');
  const [teamId, setTeamId] = useState<string>('all');

  const { matches, rounds } = data;

  const matchdays = useMemo(() => matchdaysOf(matches), [matches]);

  const visible = useMemo(
    () => filterMatches(matches, {
      scope: filter,
      matchday: matchday === 'all' ? null : matchday,
      teamId: teamId === 'all' ? null : teamId,
    }),
    [matches, filter, matchday, teamId],
  );

  const visibleRounds = useMemo(() => splitRounds(visible), [visible]);

  const options = useMemo(() => teamOptions(data.teams), [data.teams]);

  if (matches.length === 0) {
    return (
      <Empty title="Le calendrier n’est pas encore publié.">
        Les affiches de la saison apparaîtront ici dès que la direction aura généré le calendrier.
      </Empty>
    );
  }

  return (
    <div className="csf-ch-stack">
      <div className="csf-ch-filters">
        <div className="csf-ch-segmented" role="group" aria-label="Type de matchs">
          {([
            ['all', 'Tous'],
            ['upcoming', 'À venir'],
            ['results', 'Résultats'],
          ] as Array<[Filter, string]>).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`csf-ch-segmented__btn${filter === value ? ' is-active' : ''}`}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="csf-ch-select">
          <span className="csf-sr-only">Filtrer par équipe</span>
          <select value={teamId} onChange={(event) => setTeamId(event.target.value)}>
            <option value="all">Toutes les équipes</option>
            {options.map((team) => (
              <option key={team.participationId} value={team.participationId}>{team.name}</option>
            ))}
          </select>
        </label>
      </div>

      {matchdays.length > 0 ? (
        <div className="csf-ch-chips" role="group" aria-label="Filtrer par journée">
          <button
            type="button"
            className={`csf-ch-chip${matchday === 'all' ? ' is-active' : ''}`}
            aria-pressed={matchday === 'all'}
            onClick={() => setMatchday('all')}
          >
            Toutes
          </button>
          {matchdays.map((value) => (
            <button
              key={value}
              type="button"
              className={`csf-ch-chip${matchday === value ? ' is-active' : ''}`}
              aria-pressed={matchday === value}
              onClick={() => setMatchday(value)}
            >
              J{value}
            </button>
          ))}
        </div>
      ) : null}

      {visible.length === 0 ? (
        <p className="csf-ch-note">Aucun match ne correspond à ces filtres.</p>
      ) : (
        <div className="csf-ch-stack">
          {visibleRounds.map((round) => (
            <section key={round.label} className="csf-ch-round">
              <header className="csf-ch-round__head">
                <h3 className="csf-ch-round__title">{round.label}</h3>
                <span className="csf-ch-round__count">{round.matches.length} match{round.matches.length > 1 ? 's' : ''}</span>
              </header>
              <div className="csf-ch-list">
                {round.matches.map((match) => <MatchLine key={match.id} match={match} />)}
              </div>
            </section>
          ))}
        </div>
      )}
      <p className="csf-ch-note csf-ch-note--muted">
        {rounds.length} journée{rounds.length > 1 ? 's' : ''} au calendrier · {visible.length} match{visible.length > 1 ? 's' : ''} affiché{visible.length > 1 ? 's' : ''}
      </p>
    </div>
  );
}
