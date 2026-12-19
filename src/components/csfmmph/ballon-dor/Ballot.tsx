'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { ActionForm } from '@/components/csfmmph/ActionForm';
import { TopThreePicker } from './TopThreePicker';
import { castBallotAction } from '@/app/csfmmph/ballon-dor-actions';
import type { BallonDorNomineeView } from '@/server/csfmmph/ballon-dor';

/**
 * Bulletin de la page publique : trois favoris, comme la superposition.
 * Les points (5, 3, 1) et la pondération par rôle sont appliqués en base.
 */
export function Ballot({ editionId, candidates, ownBallot, selfId }: {
  editionId: string;
  candidates: BallonDorNomineeView[];
  ownBallot: string[] | null;
  selfId: string;
}) {
  const [picks, setPicks] = useState<string[]>(() => (ownBallot ?? []).slice(0, 3));
  const complete = picks.length === 3;

  return (
    <div className="csf-ballot">
      <TopThreePicker nominees={candidates} selfId={selfId} picks={picks} onChange={setPicks} />

      <ActionForm action={castBallotAction} className="csf-ballot__form">
        <input type="hidden" name="editionId" value={editionId} />
        <input type="hidden" name="ranking" value={picks.join(',')} />
        <div className="csf-ballot__actions">
          <button type="submit" className="csf-btn csf-btn--primary" disabled={!complete}>
            <Check size={15} aria-hidden /> {complete ? 'Valider mon top 3' : `Encore ${3 - picks.length}`}
          </button>
        </div>
        <p className="csf-ch-note csf-ch-note--muted">
          Un bulletin par personne, modifiable tant que le vote est ouvert. Voter pour soi-même est impossible.
          Le vote est facultatif : s’abstenir n’a aucune conséquence.
        </p>
      </ActionForm>
    </div>
  );
}
