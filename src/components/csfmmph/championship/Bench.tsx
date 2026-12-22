import Link from 'next/link';
import { CsfLogo } from '@/components/csfmmph/ui';
import type { LineupSlot } from '@/lib/csfmmph/championship-view';
import { formatRating } from '@/lib/csfmmph/ratings';
import { teamHref } from './parts';

const ROLE_CODE: Record<LineupSlot['role'], string> = {
  GK: 'GB',
  DEF: 'DC',
  MID: 'MC',
  ATT: 'AC',
};

/** Les remplaçants du onze : les meilleures notes restantes, un gardien au plus. */
export function Bench({ slots }: { slots: LineupSlot[] }) {
  const filled = slots.filter((slot) => slot.player).length;

  return (
    <div className="csf-bench">
      <div className="csf-bench__head">
        <span className="csf-bench__title">Le banc</span>
        <span className="csf-bench__hint">
          {filled}/{slots.length} · 6 de moyenne minimum
        </span>
      </div>
      <div className="csf-bench__rail">
        {slots.map((slot) => <BenchCard key={slot.id} slot={slot} />)}
      </div>
    </div>
  );
}

function BenchCard({ slot }: { slot: LineupSlot }) {
  const player = slot.player;
  const href = player ? teamHref(player.code) : undefined;

  const body = (
    <>
      <span className="csf-bench__top">
        <span className="csf-bench__role">{ROLE_CODE[slot.role]} · {slot.label}</span>
        {player ? <span className="csf-bench__note">{formatRating(player.rating)}</span> : null}
      </span>
      <span className="csf-bench__body">
        {player ? <CsfLogo path={player.logoPath} name={player.name} size="sm" /> : null}
        <span className="csf-bench__text">
          <span className="csf-bench__name">{player ? player.name : 'Place libre'}</span>
          <span className="csf-bench__club">
            {player ? player.clubName ?? 'Sans club' : 'Aucun joueur éligible'}
          </span>
        </span>
      </span>
    </>
  );

  if (!player) {
    return <span className="csf-bench__card is-empty">{body}</span>;
  }

  const title = `${player.name} · ${slot.label} · note ${formatRating(player.rating)}`;
  if (!href) {
    return <span className="csf-bench__card" title={title}>{body}</span>;
  }

  return <Link href={href} className="csf-bench__card" title={title}>{body}</Link>;
}
