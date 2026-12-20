import { moveDirection } from '@/lib/csfmmph/rating-moves';

export type RatingMoveBadgeProps = {
  move: number | null;
  tracked: boolean;
};

/**
 * Flèche de mouvement : le chiffre passe sous la flèche quand on monte, au-dessus
 * quand on descend — le nombre reste ainsi du côté de la place d'où l'on vient.
 */
export function RatingMoveBadge({ move, tracked }: RatingMoveBadgeProps) {
  if (!tracked) {
    return <span className="csf-move is-flat" aria-label="Pas encore de mouvement mesuré">–</span>;
  }

  const direction = moveDirection(move);
  if (direction === 'flat') {
    return <span className="csf-move is-flat" aria-label="Place inchangée">–</span>;
  }

  const up = direction === 'up' || direction === 'new';
  const label = direction === 'new'
    ? 'Entrée au classement'
    : `${Math.abs(move ?? 0)} place(s) ${up ? 'gagnée(s)' : 'perdue(s)'}`;

  const arrow = <span className="csf-move__arrow" aria-hidden>{up ? '▲' : '▼'}</span>;
  const delta = direction === 'new'
    ? null
    : <span className="csf-move__delta" aria-hidden>{Math.abs(move ?? 0)}</span>;

  return (
    <span className={`csf-move ${up ? 'is-up' : 'is-down'}`} title={label} aria-label={label}>
      {up ? <>{arrow}{delta}</> : <>{delta}{arrow}</>}
    </span>
  );
}
