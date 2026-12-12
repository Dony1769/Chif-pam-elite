'use client';

import Link from 'next/link';
import { CsfLogo } from '@/components/csfmmph/ui';
import type { LineupSlot } from '@/lib/csfmmph/championship-view';
import { teamHref } from './parts';

const LINES: Array<LineupSlot['role']> = ['ATT', 'MID', 'DEF', 'GK'];

export function Lineup({ slots }: { slots: LineupSlot[] }) {
  return (
    <div className="csf-ch-pitch">
      {LINES.map((role) => {
        const line = slots.filter((slot) => slot.role === role);
        if (line.length === 0) return null;
        return (
          <div key={role} className="csf-ch-pitch__line">
            {line.map((slot) => (
              <Slot key={slot.id} slot={slot} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function Slot({ slot }: { slot: LineupSlot }) {
  const player = slot.player;
  const href = player ? teamHref(player.code) : undefined;

  const body = (
    <>
      <span className="csf-ch-slot__badge">
        {player ? <CsfLogo path={player.logoPath} name={player.name} size="md" /> : null}
        {player ? <span className="csf-ch-slot__note">{player.rating.toFixed(1)}</span> : null}
      </span>
      <span className="csf-ch-slot__name">{player ? player.name : slot.label}</span>
      <span className="csf-ch-slot__role">{player ? slot.label : 'Poste libre'}</span>
    </>
  );

  if (!player) {
    return <span className="csf-ch-slot is-empty">{body}</span>;
  }

  const title = `${player.name} · note ${player.rating.toFixed(1)} · ${player.goals} but(s) marqué(s) · ${player.conceded} encaissé(s)`;

  if (!href) {
    return <span className="csf-ch-slot" title={title}>{body}</span>;
  }

  return (
    <Link href={href} className="csf-ch-slot" title={title}>
      {body}
    </Link>
  );
}
