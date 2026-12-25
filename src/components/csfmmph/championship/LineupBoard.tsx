'use client';

import { ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { finishedMatchdays, type ChampionshipMatch } from '@/lib/csfmmph/championship-view';
import { buildXiFromMatches } from '@/lib/csfmmph/lineup';
import { Lineup } from './Lineup';

/**
 * Onze type avec sélecteur de journée : par défaut la journée en cours, et
 * chaque journée terminée reste consultable — la composition ne repart de
 * zéro qu'une fois la suivante lancée.
 */
export function LineupBoard({
  matches,
  currentMatchday,
  unique = false,
}: {
  matches: ChampionshipMatch[];
  currentMatchday: number | null;
  /** Ligue des Champions : aucun doublon. Une ligue à dix peut doubler un player. */
  unique?: boolean;
}) {
  const finished = useMemo(() => finishedMatchdays(matches), [matches]);
  const options = useMemo(() => {
    const days = new Set(finished);
    if (currentMatchday !== null) days.add(currentMatchday);
    return [...days].sort((left, right) => right - left);
  }, [finished, currentMatchday]);

  const [selected, setSelected] = useState<number | null>(currentMatchday);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const active = selected ?? currentMatchday;
  const lineup = useMemo(
    () => buildXiFromMatches(matches, active, { maxPerPlayer: unique ? 1 : 2 }),
    [matches, active, unique],
  );

  const filled = lineup.filter((slot) => slot.player).length;
  const onCurrent = active === currentMatchday;

  return (
    <section className="csf-ch-block csf-ch-block--wide">
      <header className="csf-ch-block__head">
        <h2 className="csf-ch-block__title">Onze type</h2>
        <div className="csf-ch-lineup-picker" ref={boxRef}>
          <span className="csf-ch-block__hint">4-3-3 · {filled}/11 ·</span>
          <button
            type="button"
            className="csf-ch-lineup-picker__btn"
            aria-expanded={open}
            aria-haspopup="true"
            onClick={() => setOpen((value) => !value)}
            data-csf-tour="lineup-matchday"
          >
            Note de la journée {active ?? '—'}
            {onCurrent ? <span className="csf-ch-lineup-picker__tag">en cours</span> : null}
            <ChevronDown size={14} strokeWidth={2.4} className={open ? 'is-open' : undefined} aria-hidden />
          </button>

          {open ? (
            <div className="csf-ch-lineup-picker__list" role="group" aria-label="Choisir la journée du onze type">
              {options.length === 0 ? (
                <p className="csf-ch-lineup-picker__empty">Aucune journée terminée pour l’instant.</p>
              ) : (
                options.map((day) => (
                  <button
                    key={day}
                    type="button"
                    className={`csf-ch-lineup-picker__item${day === active ? ' is-active' : ''}`}
                    onClick={() => {
                      setSelected(day);
                      setOpen(false);
                    }}
                  >
                    <span>Journée {day}</span>
                    {day === currentMatchday ? <em>en cours</em> : null}
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>
      </header>

      {filled === 0 ? (
        <p className="csf-ch-note">La composition se dessine dès les premiers résultats validés.</p>
      ) : null}

      <Lineup slots={lineup} />

      <p className="csf-ch-note csf-ch-note--muted">
        Chaque player occupe le poste où il a sa meilleure note ; si un concurrent y marque
        davantage, il glisse à son poste suivant. Une ligue à dix peut doubler son meilleur
        player pour compléter le onze ; la Ligue des Champions, à 24 players, n’autorise aucun
        doublon. Le onze repart de zéro à chaque journée : seules les performances de la
        journée choisie comptent.
      </p>
    </section>
  );
}
