'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, RotateCcw } from 'lucide-react';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import { castBallotAction } from '@/app/csfmmph/ballon-dor-actions';
import type { BallonDorCandidate } from '@/server/csfmmph/ballon-dor';

/**
 * Bulletin : on classe les dix nommés. Le premier reçoit 10 points, le
 * dixième 1 point ; chaque point est ensuite pondéré par le rôle de l'électeur.
 */
export function Ballot({ editionId, candidates, ownBallot }: {
  editionId: string;
  candidates: BallonDorCandidate[];
  ownBallot: string[] | null;
}) {
  const byId = useMemo(() => new Map(candidates.map((candidate) => [candidate.memberId, candidate])), [candidates]);
  const [ranking, setRanking] = useState<string[]>(() => (ownBallot ?? []).filter((id) => byId.has(id)));

  const remaining = candidates.filter((candidate) => !ranking.includes(candidate.memberId));
  const complete = ranking.length === 10;

  const move = (index: number, delta: number) => {
    setRanking((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  return (
    <div className="csf-ballot">
      <ol className="csf-ballot__list">
        {ranking.map((id, index) => {
          const candidate = byId.get(id);
          if (!candidate) return null;
          return (
            <li key={id} className="csf-ballot__row">
              <span className="csf-ballot__rank">{index + 1}</span>
              <span className="csf-ballot__id">
                <b>{candidate.nickname}</b>
                <small>{candidate.communityCode} · note {candidate.seedRating.toFixed(2)}</small>
              </span>
              <span className="csf-ballot__points">{11 - (index + 1)} pts</span>
              <span className="csf-ballot__tools">
                <button type="button" onClick={() => move(index, -1)} aria-label="Monter" disabled={index === 0}>
                  <ArrowUp size={14} aria-hidden />
                </button>
                <button type="button" onClick={() => move(index, 1)} aria-label="Descendre" disabled={index === ranking.length - 1}>
                  <ArrowDown size={14} aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => setRanking((current) => current.filter((value) => value !== id))}
                  aria-label={`Retirer ${candidate.nickname}`}
                >
                  ×
                </button>
              </span>
            </li>
          );
        })}
        {ranking.length === 0 ? (
          <li className="csf-ballot__empty">Cliquez un nommé pour l’ajouter en bas du classement.</li>
        ) : null}
      </ol>

      {remaining.length > 0 ? (
        <div className="csf-ballot__pool">
          <div className="csf-kicker">Nommés à classer</div>
          <div className="csf-ballot__chips">
            {remaining.map((candidate) => (
              <button
                key={candidate.memberId}
                type="button"
                className="csf-ballot__chip"
                onClick={() => setRanking((current) => [...current, candidate.memberId])}
              >
                {candidate.nickname}
                <em>{candidate.seedRating.toFixed(2)}</em>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <ActionForm action={castBallotAction} className="csf-ballot__form">
        <input type="hidden" name="editionId" value={editionId} />
        <input type="hidden" name="ranking" value={ranking.join(',')} />
        <div className="csf-ballot__actions">
          <button
            type="button"
            className="csf-btn csf-btn--ghost csf-btn--sm"
            onClick={() => setRanking([])}
            disabled={ranking.length === 0}
          >
            <RotateCcw size={14} aria-hidden /> Recommencer
          </button>
          <button type="submit" className="csf-btn csf-btn--primary" disabled={!complete}>
            <Check size={15} aria-hidden /> {complete ? 'Valider mon bulletin' : `Encore ${10 - ranking.length}`}
          </button>
        </div>
        <p className="csf-ch-note csf-ch-note--muted">
          Un bulletin peut être modifié tant que le vote est ouvert. Voter pour soi-même est refusé.
        </p>
      </ActionForm>
    </div>
  );
}
