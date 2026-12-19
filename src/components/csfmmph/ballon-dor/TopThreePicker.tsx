'use client';

import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { addPick, movePick, removePick } from '@/lib/csfmmph/ballon-dor';
import type { BallonDorNomineeView } from '@/server/csfmmph/ballon-dor';

/**
 * Choix des trois favoris. Un nommé ne peut apparaître qu'une fois, et le
 * votant ne se voit jamais proposé : voter pour soi est impossible, pas
 * seulement refusé.
 */
export function TopThreePicker({
  nominees,
  selfId,
  picks,
  onChange,
  compact = false,
}: {
  nominees: BallonDorNomineeView[];
  selfId: string;
  picks: string[];
  onChange: (next: string[]) => void;
  compact?: boolean;
}) {
  const [query, setQuery] = useState('');
  const eligible = useMemo(() => nominees.filter((nominee) => nominee.memberId !== selfId), [nominees, selfId]);
  const byId = useMemo(() => new Map(eligible.map((nominee) => [nominee.memberId, nominee])), [eligible]);

  const needle = query.trim().toLowerCase();
  const pool = eligible.filter((nominee) => {
    if (picks.includes(nominee.memberId)) return false;
    if (!needle) return true;
    return `${nominee.nickname} ${nominee.club}`.toLowerCase().includes(needle);
  });

  const add = (memberId: string) => onChange(addPick(picks, memberId, selfId));
  const remove = (memberId: string) => onChange(removePick(picks, memberId));
  const move = (index: number, delta: number) => onChange(movePick(picks, index, delta));

  return (
    <div className={`csf-top3${compact ? ' is-compact' : ''}`}>
      <ol className="csf-top3__slots">
        {[0, 1, 2].map((slot) => {
          const nominee = picks[slot] ? byId.get(picks[slot]) : null;
          return (
            <li key={slot} className={`csf-top3__slot${nominee ? ' is-filled' : ''}`}>
              <span className="csf-top3__rank">{slot + 1}</span>
              {nominee ? (
                <>
                  <span className="csf-top3__id">
                    <b>{nominee.nickname}</b>
                    <small>{nominee.club}</small>
                  </span>
                  <span className="csf-top3__tools">
                    <button type="button" onClick={() => move(slot, -1)} disabled={slot === 0} aria-label="Monter">↑</button>
                    <button type="button" onClick={() => move(slot, 1)} disabled={slot === 2} aria-label="Descendre">↓</button>
                    <button type="button" onClick={() => remove(nominee.memberId)} aria-label={`Retirer ${nominee.nickname}`}>
                      <X size={13} aria-hidden />
                    </button>
                  </span>
                </>
              ) : (
                <span className="csf-top3__id is-empty">Choisis ton {slot === 0 ? 'premier' : slot === 1 ? 'deuxième' : 'troisième'}</span>
              )}
            </li>
          );
        })}
      </ol>

      <label className="csf-top3__search">
        <Search size={15} aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Chercher un nommé"
          aria-label="Chercher un nommé"
        />
      </label>

      <div className="csf-top3__pool" role="listbox" aria-label="Nommés">
        {pool.map((nominee) => (
          <button
            key={nominee.memberId}
            type="button"
            role="option"
            aria-selected={false}
            className="csf-top3__chip"
            onClick={() => add(nominee.memberId)}
            disabled={picks.length >= 3}
          >
            <b>{nominee.nickname}</b>
            <small>{nominee.club}</small>
            <em>{nominee.rating.toFixed(2)}</em>
          </button>
        ))}
        {pool.length === 0 ? <p className="csf-top3__empty">Aucun nommé ne correspond.</p> : null}
      </div>
    </div>
  );
}
