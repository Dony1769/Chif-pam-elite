'use client';

import { useMemo } from 'react';
import { Empty } from '@/components/csfmmph/ui';
import type { ChampionshipPageData } from '@/server/csfmmph/championship';
import { bracketRounds } from '@/lib/csfmmph/championship-view';
import { ChampionsBracket } from './ChampionsBracket';
import { MatchList } from './MatchList';
import { StandingsShare } from './StandingsShare';

/**
 * Phase finale : le tableau et les affiches du tour, séparés des matchs de
 * groupe. Les cartes du tableau comme les lignes de match ouvrent la saisie
 * quand la direction gère le championnat.
 */
export function KnockoutPanel({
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
  const knockout = useMemo(
    () => data.matches.filter((match) => match.stage === 'knockout' || match.stage === 'playoff'),
    [data.matches],
  );
  const rounds = useMemo(() => bracketRounds(knockout), [knockout]);

  if (knockout.length === 0) {
    return (
      <Empty title="La phase finale n’est pas encore ouverte.">
        Elle sera générée automatiquement dès que tous les matchs de la phase de groupes seront validés.
      </Empty>
    );
  }

  return (
    <div className="csf-ch-stack">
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
        matches={knockout}
        competition={data.championship.short_name || data.championship.name}
        canManage={canManage}
        seasonId={seasonId}
        slug={slug}
      />

      {rounds.map((round) => (
        <section key={round.label} className="csf-ch-round">
          <header className="csf-ch-round__head">
            <h3 className="csf-ch-round__title">{round.label}</h3>
            <span className="csf-ch-round__count">
              {round.matches.length} match{round.matches.length > 1 ? 's' : ''}
            </span>
          </header>
          <MatchList
            matches={round.matches}
            canManage={canManage}
            seasonId={seasonId}
            slug={slug}
          />
        </section>
      ))}
    </div>
  );
}
