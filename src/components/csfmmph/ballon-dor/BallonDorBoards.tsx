'use client';

import { useState } from 'react';
import { FINAL_SCORE_FORMULA, PLAYER_VALUE_WEIGHTS } from '@/lib/csfmmph/ballon-dor';
import type { BallonDorBoardRow } from '@/lib/csfmmph/ballon-dor-boards';
import type { RatingRow } from '@/lib/csfmmph/rating-list';
import { LiveTopRatings } from '../LiveTopRatings';

type Tab = 'board' | 'ratings';

export type BallonDorBoardsProps = {
  contenders: BallonDorBoardRow[];
  official: BallonDorBoardRow[];
  ratings: RatingRow[];
  initialTab?: Tab;
};

const VALUE_FORMULA = `${PLAYER_VALUE_WEIGHTS.rating} % note · ${PLAYER_VALUE_WEIGHTS.performance} % performance · ${PLAYER_VALUE_WEIGHTS.honours} % palmarès`;

function BoardPanel({ rows, official }: { rows: BallonDorBoardRow[]; official: boolean }) {
  if (rows.length === 0) {
    return <p className="csf-bd-tabs__empty">Le classement apparaîtra dès les premiers résultats validés.</p>;
  }
  return (
    <>
      <div className="csf-bd-tabs__head">
        <div className="csf-kicker">{official ? 'Classement officiel' : 'Course au Ballon d’Or'}</div>
        <span className="csf-bd-tabs__hint">{official ? 'Score final' : 'Valeur de nomination'}</span>
      </div>
      <ol className="csf-bd-list">
        {rows.map((row) => (
          <li key={row.id} className={`csf-bd-list__row${row.rank === 1 ? ' is-first' : ''}`}>
            <span className="csf-bd-list__rank">{row.rank}</span>
            <span className="csf-bd-list__id">
              <b>{row.name}</b>
              <small>
                {row.club ?? 'Sans club'} · {row.matches} match(s) · note {row.rating.toFixed(2)}
                {row.votePoints !== undefined ? ` · vote ${row.votePoints.toFixed(1)}` : ''}
                {' '}· perf. {row.performance.toFixed(0)} · palmarès {row.honours.toFixed(0)}
              </small>
            </span>
            <span className="csf-bd-list__meta">{row.code}</span>
            <span className="csf-bd-list__note">{row.score.toFixed(2)}</span>
          </li>
        ))}
      </ol>
      <p className="csf-note">
        {official
          ? <>Score final : {FINAL_SCORE_FORMULA}. Le palmarès reprend les distinctions de la saison, pas les titres antérieurs au site.</>
          : <>Valeur de nomination : {VALUE_FORMULA}. Le palmarès ne compte que les distinctions gagnées pendant le site ; les titres antérieurs restent séparés. Il fait entrer les trophées dans la course, sans modifier la note des matchs.</>}
      </p>
    </>
  );
}

/**
 * Deux lectures du même scrutin : le classement qui fait entrer les titres,
 * et le classement brut des notes. Le premier bascule sur le score officiel
 * dès qu’un dépouillement existe.
 */
export function BallonDorBoards({ contenders, official, ratings, initialTab = 'board' }: BallonDorBoardsProps) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const hasOfficial = official.length > 0;
  const select = (next: Tab) => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === 'ratings') url.searchParams.set('tab', 'notes');
    else url.searchParams.delete('tab');
    window.history.replaceState(null, '', url);
  };

  return (
    <div className="csf-bd-tabs">
      <div className="csf-bd-tabs__nav" role="tablist" aria-label="Classements du Ballon d’Or">
        <button
          type="button"
          id="csf-bd-tab-board"
          role="tab"
          aria-selected={tab === 'board'}
          aria-controls="csf-bd-panel-board"
          className={`csf-bd-tabs__tab${tab === 'board' ? ' is-active' : ''}`}
          onClick={() => select('board')}
        >
          <span>{hasOfficial ? 'Scrutin' : 'Course'}</span>
          <b>{hasOfficial ? 'Classement officiel' : 'Classement Ballon d’Or'}</b>
        </button>
        <button
          type="button"
          id="csf-bd-tab-ratings"
          role="tab"
          aria-selected={tab === 'ratings'}
          aria-controls="csf-bd-panel-ratings"
          className={`csf-bd-tabs__tab${tab === 'ratings' ? ' is-active' : ''}`}
          onClick={() => select('ratings')}
        >
          <span>Performance</span>
          <b>Meilleures notes</b>
        </button>
      </div>

      {tab === 'board' ? (
        <div
          id="csf-bd-panel-board"
          role="tabpanel"
          aria-labelledby="csf-bd-tab-board"
          className="csf-bd-tabs__panel"
        >
          <BoardPanel rows={hasOfficial ? official : contenders} official={hasOfficial} />
        </div>
      ) : (
        <div
          id="csf-bd-panel-ratings"
          role="tabpanel"
          aria-labelledby="csf-bd-tab-ratings"
          className="csf-bd-tabs__panel"
        >
          <div className="csf-bd-tabs__head">
            <div className="csf-kicker">Performance pure</div>
            <span className="csf-bd-tabs__hint">Note moyenne</span>
          </div>
          <LiveTopRatings initial={ratings} variant="ballon" limit={20} />
          <p className="csf-note">
            La note ne regarde que les matchs : résultat, buts, tirs, possession et passes.
            Un titre ne la modifie jamais ; il pèse dans l’onglet « Classement Ballon d’Or ».
          </p>
        </div>
      )}
    </div>
  );
}
