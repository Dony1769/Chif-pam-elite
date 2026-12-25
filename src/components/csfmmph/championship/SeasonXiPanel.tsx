'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import type { ChampionshipPageData } from '@/server/csfmmph/championship';
import { isChampionsLeague } from '@/lib/csfmmph/cycle';
import { buildXi, lineupCandidates, type LineupCandidate } from '@/lib/csfmmph/lineup';
import { coverageLabel, formatRating, preferredRole } from '@/lib/csfmmph/ratings';
import { Lineup } from './Lineup';

const ROLE_LABEL: Record<string, string> = {
  GK: 'Gardien',
  DEF: 'Défenseur',
  MID: 'Milieu',
  ATT: 'Attaquant',
};

function CandidateRow({ candidate, index }: { candidate: LineupCandidate; index: number }) {
  return (
    <li className="csf-ch-xi-row">
      <span className="csf-ch-xi-row__rank">{index + 1}</span>
      <span className="csf-ch-xi-row__id">
        <b>{candidate.name}</b>
        <small>
          {candidate.clubName ? `${candidate.clubName} · ` : ''}
          {ROLE_LABEL[preferredRole(candidate.summary)]} · {candidate.summary.matches} match(s)
        </small>
      </span>
      <span className="csf-ch-xi-row__meta">
        <em>{coverageLabel(candidate.summary)}</em>
        <span className="csf-ch-xi-row__note">{formatRating(candidate.summary.average)}</span>
      </span>
    </li>
  );
}

/**
 * Onze de la saison : toute la saison compte. Chaque player glisse à son poste
 * suivant si un concurrent y marque davantage. Une ligue à dix peut doubler son
 * meilleur player pour compléter le onze ; la Ligue des Champions, à 24 players,
 * n'autorise aucun doublon. Le classement des notes sert aussi de liste de
 * candidats au Ballon d'Or.
 */
export function SeasonXiPanel({ data }: { data: ChampionshipPageData }) {
  const candidates = useMemo(() => lineupCandidates(data.matches), [data.matches]);
  const unique = isChampionsLeague(data.championship);
  const slots = useMemo(
    () => buildXi(candidates, { maxPerPlayer: unique ? 1 : 2 }),
    [candidates, unique],
  );
  const filled = slots.filter((slot) => slot.player).length;
  const top = candidates.slice(0, 10);

  if (candidates.length === 0) {
    return (
      <p className="csf-ch-note">
        L’onze de la saison apparaît dès les premiers résultats validés. Les notes viennent du
        résultat et, quand ils sont relevés, des tirs, de la possession, des passes, des fautes
        et des hors-jeu.
      </p>
    );
  }

  return (
    <div className="csf-ch-xi">
      <header className="csf-ch-xi__head">
        <div>
          <div className="csf-ch-block__kicker">4-3-3 · {filled}/11</div>
          <h2 className="csf-ch-block__title">Onze de la saison</h2>
        </div>
        <Link href="/csfmmph/onze-de-la-saison" className="csf-btn csf-btn--ghost csf-btn--sm">
          Les 5 ligues réunies
        </Link>
      </header>

      <Lineup slots={slots} />

      <section className="csf-ch-xi__ranking">
        <header className="csf-ch-xi__ranking-head">
          <h3 className="csf-ch-block__title">Les 10 meilleures notes</h3>
          <span className="csf-ch-block__hint">couverture · note moyenne</span>
        </header>
        <ol className="csf-ch-xi-list">
          {top.map((candidate, index) => (
            <CandidateRow key={candidate.participationId} candidate={candidate} index={index} />
          ))}
        </ol>
      </section>

      <p className="csf-ch-note csf-ch-note--muted">
        {unique
          ? 'Effectif complet : aucun player n’occupe deux postes.'
          : 'Une ligue à dix peut doubler son meilleur player pour compléter le onze.'}{' '}
        Une note par match, du résultat et des cinq relevés avancés. La couverture indique la part
        des matchs notés qui disposent de statistiques : sans relevé, la note repart du résultat seul.
      </p>
    </div>
  );
}
