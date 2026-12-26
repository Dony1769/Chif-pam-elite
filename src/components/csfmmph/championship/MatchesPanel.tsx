'use client';

import { useMemo, useState } from 'react';
import { Empty } from '@/components/csfmmph/ui';
import type { ChampionshipPageData } from '@/server/csfmmph/championship';
import { filterMatches, splitRounds } from '@/lib/csfmmph/championship-view';
import { ChampionsBracket } from './ChampionsBracket';
import { MatchList } from './MatchList';
import { MatchdayShare } from './MatchdayShare';
import { StandingsShare } from './StandingsShare';
import { teamOptions } from './parts';

type Filter = 'all' | 'upcoming' | 'results';

export function MatchesPanel({
  data,
  matchday,
  canManage,
  slug,
  seasonId,
  champions = false,
}: {
  data: ChampionshipPageData;
  matchday: number | 'all';
  canManage: boolean;
  slug: string;
  seasonId: string | null;
  champions?: boolean;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [teamId, setTeamId] = useState<string>('all');

  const { matches, rounds } = data;

  const visible = useMemo(
    () => filterMatches(matches, {
      scope: filter,
      matchday: matchday === 'all' ? null : matchday,
      teamId: teamId === 'all' ? null : teamId,
    }),
    [matches, filter, matchday, teamId],
  );

  const knockoutMatches = useMemo(
    () => (champions ? matches.filter((match) => match.stage === 'knockout' || match.stage === 'playoff') : []),
    [champions, matches],
  );
  const bracketShown = knockoutMatches.length > 0;

  const visibleRounds = useMemo(
    () => splitRounds(bracketShown
      ? visible.filter((match) => match.stage !== 'knockout' && match.stage !== 'playoff')
      : visible),
    [bracketShown, visible],
  );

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

      {bracketShown ? (
        <>
          {canManage && seasonId ? (
            <div className="csf-ch-share-row">
              <StandingsShare
                slug={slug}
                seasonId={seasonId}
                seasonLabel={data.season?.label ?? null}
                championship={data.championship.name}
                view="bracket"
              />
            </div>
          ) : null}
          <ChampionsBracket
            matches={knockoutMatches}
            competition={data.championship.short_name || data.championship.name}
          />
        </>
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
              <MatchList
                matches={round.matches}
                canManage={canManage}
                seasonId={seasonId}
                slug={slug}
              />
              {canManage && seasonId && round.matchday !== null ? (
                <MatchdayShare
                  slug={slug}
                  seasonId={seasonId}
                  matchday={round.matchday}
                  label={round.label}
                  championship={data.championship.name}
                />
              ) : null}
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
