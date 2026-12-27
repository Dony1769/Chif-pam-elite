'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import {
  addPick,
  BALLOT_POINTS,
  movePick,
  nextPickRank,
  nomineeStatLines,
  pickRankOf,
  removePick,
} from '@/lib/csfmmph/ballon-dor';
import { honourChips, honoursScore } from '@/lib/csfmmph/honours';
import { TrophyGlyph } from '@/components/csfmmph/TrophyGlyph';
import type { BallonDorNomineeView } from '@/server/csfmmph/ballon-dor';

const ORDINAL = ['', '1er', '2e', '3e'];

/**
 * Choix des trois favoris. Un nommé ne peut apparaître qu'une fois, et le
 * votant ne se voit jamais proposé : voter pour soi est impossible, pas
 * seulement refusé.
 *
 * La liste est un accordéon : toucher un nommé ouvre sa saison sous la ligne,
 * une seule à la fois. Le classement en cours reste épinglé au-dessus.
 */
export function TopThreePicker({
  nominees,
  selfId,
  picks,
  onChange,
  compact = false,
  tone = 'tu',
}: {
  nominees: BallonDorNomineeView[];
  selfId: string;
  picks: string[];
  onChange: (next: string[]) => void;
  compact?: boolean;
  tone?: 'tu' | 'vous';
}) {
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const eligible = useMemo(() => nominees.filter((nominee) => nominee.memberId !== selfId), [nominees, selfId]);
  const byId = useMemo(() => new Map(eligible.map((nominee) => [nominee.memberId, nominee])), [eligible]);

  const needle = query.trim().toLowerCase();
  const pool = eligible.filter((nominee) => {
    if (!needle) return true;
    return `${nominee.nickname} ${nominee.club}`.toLowerCase().includes(needle);
  });

  const next = nextPickRank(picks);
  const add = (memberId: string) => onChange(addPick(picks, memberId, selfId));
  const remove = (memberId: string) => onChange(removePick(picks, memberId));
  const move = (index: number, delta: number) => onChange(movePick(picks, index, delta));
  const toggle = (memberId: string, node: HTMLButtonElement) => {
    const opening = openId !== memberId;
    setOpenId(opening ? memberId : null);
    if (!opening) return;
    window.requestAnimationFrame(() => {
      node.closest('.csf-top3__row')?.scrollIntoView({ block: 'nearest' });
    });
  };

  const emptyLabel = (slot: number) => {
    const place = slot === 0 ? 'premier' : slot === 1 ? 'deuxième' : 'troisième';
    return tone === 'tu' ? `Choisis ton ${place}` : `Choisissez votre ${place}`;
  };

  return (
    <div className={`csf-top3${compact ? ' is-compact' : ''}`}>
      <section className="csf-top3__board" aria-label={tone === 'tu' ? 'Ton classement' : 'Votre classement'}>
        <p className="csf-top3__board-kicker">
          {tone === 'tu' ? 'Ton classement' : 'Votre classement'}
          <span>{picks.length}/3</span>
        </p>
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
                    <em className="csf-top3__pts">+{BALLOT_POINTS[slot]} pts</em>
                    <span className="csf-top3__tools">
                      <button type="button" onClick={() => move(slot, -1)} disabled={slot === 0} aria-label="Monter">↑</button>
                      <button type="button" onClick={() => move(slot, 1)} disabled={slot === 2} aria-label="Descendre">↓</button>
                      <button type="button" onClick={() => remove(nominee.memberId)} aria-label={`Retirer ${nominee.nickname}`}>
                        <X size={13} aria-hidden />
                      </button>
                    </span>
                  </>
                ) : (
                  <span className="csf-top3__id is-empty">{emptyLabel(slot)}</span>
                )}
              </li>
            );
          })}
        </ol>
      </section>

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

      <p className="csf-top3__hint">
        {tone === 'tu'
          ? 'Touche un nommé pour voir sa saison, puis place-le dans ton classement.'
          : 'Touchez un nommé pour voir sa saison, puis placez-le dans votre classement.'}
      </p>

      <div className="csf-top3__pool" role="list" aria-label="Nommés">
        {pool.map((nominee) => {
          const rank = pickRankOf(picks, nominee.memberId);
          const open = openId === nominee.memberId;
          return (
            <div
              key={nominee.memberId}
              role="listitem"
              className={`csf-top3__row${open ? ' is-open' : ''}${rank ? ' is-picked' : ''}`}
            >
              <button
                type="button"
                className="csf-top3__rowhead"
                aria-expanded={open}
                aria-controls={`csf-nominee-${nominee.memberId}`}
                onClick={(event) => toggle(nominee.memberId, event.currentTarget)}
              >
                <span className="csf-top3__badge" aria-hidden>{rank ? ORDINAL[rank] : nominee.rank}</span>
                <span className="csf-top3__id">
                  <b>{nominee.nickname}</b>
                  <small>{nominee.club}</small>
                </span>
                <em className="csf-top3__note">{nominee.rating.toFixed(2)}</em>
                {nominee.honours ? (
                  <span className="csf-top3__badges" aria-hidden>
                    {honourChips(nominee.honours).slice(0, 3).map((chip) => (
                      <span key={chip.code} className={`csf-top3__badge-honour is-${chip.tone}`} title={chip.label}>
                        <TrophyGlyph code={chip.code} name={chip.label} size={11} />
                        {chip.count > 1 ? <b>{chip.count}</b> : null}
                      </span>
                    ))}
                  </span>
                ) : null}
                <ChevronDown size={15} className="csf-top3__chevron" aria-hidden />
              </button>

              {open ? (
                <div className="csf-top3__detail" id={`csf-nominee-${nominee.memberId}`}>
                  <dl className="csf-top3__stats">
                    {nomineeStatLines({
                      rating: nominee.rating,
                      matches: nominee.matches,
                      stats: nominee.stats,
                    }).map((line) => (
                      <div key={line.key} className="csf-top3__stat">
                        <dt>{line.label}</dt>
                        <dd>
                          {line.value}
                          {line.detail ? <small>{line.detail}</small> : null}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  {nominee.honours && honourChips(nominee.honours).length > 0 ? (
                    <div className="csf-top3__honours">
                      <p className="csf-top3__honours-kicker">Palmarès de la saison</p>
                      <ul className="csf-top3__honours-list">
                        {honourChips(nominee.honours).map((chip) => (
                          <li key={chip.code} className={`csf-top3__honour is-${chip.tone}`} title={chip.label}>
                            <TrophyGlyph code={chip.code} name={chip.label} size={14} />
                            <span>{chip.label}</span>
                            <b>×{chip.count}</b>
                          </li>
                        ))}
                      </ul>
                      <p className="csf-top3__bonus">
                        Palmarès <b>{honoursScore(nominee.honours).toFixed(0)} / 100</b>
                        <span>
                          15 % de la valeur de nomination · Pendant le site : {nominee.honours.careerTitles}{' '}
                          titre{nominee.honours.careerTitles > 1 ? 's' : ''} ·{' '}
                          {nominee.honours.careerHonours} distinction{nominee.honours.careerHonours > 1 ? 's' : ''}
                          {nominee.honours.legacyHonours > 0 ? (
                            <>
                              {' '}· Avant le site : {nominee.honours.legacyTitles} titre
                              {nominee.honours.legacyTitles > 1 ? 's' : ''} ·{' '}
                              {nominee.honours.legacyHonours} distinction
                              {nominee.honours.legacyHonours > 1 ? 's' : ''}
                            </>
                          ) : null}
                        </span>
                      </p>
                    </div>
                  ) : null}

                  {rank ? (
                    <button
                      type="button"
                      className="csf-btn csf-btn--ghost csf-btn--sm"
                      onClick={() => remove(nominee.memberId)}
                    >
                      <X size={13} aria-hidden /> Retirer du classement
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="csf-btn csf-btn--primary csf-btn--sm"
                      onClick={() => add(nominee.memberId)}
                      disabled={next === null}
                    >
                      {next === null ? 'Classement complet' : `Placer en ${ORDINAL[next]}`}
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
        {pool.length === 0 ? <p className="csf-top3__empty">Aucun nommé ne correspond.</p> : null}
      </div>
    </div>
  );
}
