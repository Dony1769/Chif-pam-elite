'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ChampionshipTrophy } from '@/components/csfmmph/ChampionshipTrophy';
import { TrophyGlyph } from '@/components/csfmmph/TrophyGlyph';
import { CsfLogo } from '@/components/csfmmph/ui';
import {
  REGISTRY_SORTS,
  filterRegistry,
  sortRegistry,
  type RegistryPlayer,
  type RegistrySort,
} from '@/lib/csfmmph/palmares-registry';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';

function periodFor(player: RegistryPlayer['championships'][number]): string | null {
  if (player.seasons.length > 0) return `Saison ${player.seasons.join(' · ')}`;
  if (player.periods.length > 0) return player.periods.join(' · ');
  return null;
}

export function PalmaresRegistry({ players }: { players: RegistryPlayer[] }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<RegistrySort>('titles-desc');

  const visible = useMemo(() => sortRegistry(filterRegistry(players, query), sort), [players, query, sort]);

  return (
    <div className="csf-registry">
      <div className="csf-registry__tools">
        <label className="csf-registry__search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m16.5 16.5 4 4" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un player, un code…"
            aria-label="Rechercher un player ou un code"
          />
          {query ? (
            <button type="button" className="csf-registry__clear" onClick={() => setQuery('')} aria-label="Effacer la recherche">
              ×
            </button>
          ) : null}
        </label>

        <label className="csf-registry__sort">
          <span>Trier</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as RegistrySort)} aria-label="Trier le palmarès">
            {REGISTRY_SORTS.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <span className="csf-registry__count" aria-live="polite">
          {visible.length} player{visible.length > 1 ? 's' : ''}
        </span>
      </div>

      {visible.length === 0 ? (
        <p className="csf-registry__empty">
          {players.length === 0
            ? 'Le registre s’ouvrira à la première distinction.'
            : `Aucun player ne correspond à « ${query} ».`}
        </p>
      ) : (
        <div className="csf-registry__grid">
          {visible.map((player, index) => (
            <article key={player.key} className="csf-registry__card" style={{ ['--i' as string]: index }}>
              <header className="csf-registry__head">
                <CsfLogo path={player.avatarPath} name={player.name} bucket={CSF_BUCKETS.avatars} size="md" />
                <div className="csf-registry__who">
                  <h3>
                    {player.code ? <Link href={`/csfmmph/players/${player.code}`}>{player.name}</Link> : player.name}
                  </h3>
                  <span className="csf-registry__code">{player.code ?? 'Sans code'}</span>
                </div>
                <span className="csf-registry__score">
                  <b>{player.titles}</b>
                  <small>{player.titles > 1 ? 'titres' : 'titre'}</small>
                </span>
              </header>

              <ul className="csf-registry__lines">
                {player.championships.map((entry) => {
                  const period = periodFor(entry);
                  return (
                    <li key={entry.key} className="csf-registry__line">
                      <ChampionshipTrophy championship={entry.championship} size={30} />
                      <div className="csf-registry__line-body">
                        <span className="csf-registry__champ">{entry.championship.name}</span>
                        <span className="csf-registry__chips">
                          {entry.distinctions.map((distinction) => (
                            <span
                              key={distinction.name}
                              className={`csf-registry__chip${distinction.historic ? ' is-historic' : ''}`}
                              title={distinction.historic ? 'Titre antérieur à la plateforme' : undefined}
                            >
                              <TrophyGlyph name={distinction.name} size={12} />
                              {distinction.name}
                              <b>×{distinction.count}</b>
                            </span>
                          ))}
                        </span>
                      </div>
                      {period ? <span className="csf-registry__line-meta">{period}</span> : null}
                    </li>
                  );
                })}
              </ul>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
