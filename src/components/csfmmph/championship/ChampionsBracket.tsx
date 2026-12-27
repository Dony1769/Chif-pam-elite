'use client';

import Link from 'next/link';
import { useState } from 'react';
import { CsfLogo } from '@/components/csfmmph/ui';
import {
  bracketRounds,
  bracketTies,
  type BracketTie,
  type ChampionshipMatch,
} from '@/lib/csfmmph/championship-view';
import { knockoutRoundName } from '@/lib/csfmmph/specials';
import { formatMatchDate, matchStatusLabel } from './parts';
import { ResultDialog } from './ResultDialog';

function BracketSide({ side, score, penalties, winner, played }: {
  side: ChampionshipMatch['home'];
  score: number | null;
  penalties: number | null;
  winner: boolean;
  played: boolean;
}) {
  return (
    <span className={`csf-cl-tie__side${winner ? ' is-winner' : ''}`}>
      {side ? (
        <>
          <CsfLogo path={side.logoPath} name={side.name} size="sm" />
          <span className="csf-cl-tie__name">{side.name}</span>
        </>
      ) : (
        <span className="csf-cl-tie__name csf-cl-tie__name--pending">À déterminer</span>
      )}
      <span className={`csf-cl-tie__score${played ? ' is-played' : ''}`}>
        {played ? score : '–'}
        {penalties !== null ? <small>{penalties}</small> : null}
      </span>
    </span>
  );
}

function legTag(leg: ChampionshipMatch, total: number): string | null {
  if (leg.leg >= 3) return 'Appui';
  if (total < 2) return null;
  return leg.leg === 2 ? 'Retour' : 'Aller';
}

function TieCard({
  tie,
  index,
  onEdit,
}: {
  tie: BracketTie;
  index: number;
  onEdit?: (match: ChampionshipMatch) => void;
}) {
  const target = tie.legs.find((leg) => leg.homeScore === null || leg.awayScore === null)
    ?? tie.legs[tie.legs.length - 1];
  const twoLegged = tie.legs.some((leg) => leg.leg === 2);
  const meta = twoLegged
    ? (tie.hasAppui ? 'Aller-retour · appui' : 'Aller-retour')
    : (target.scheduledAt ? formatMatchDate(target.scheduledAt) : 'Date à définir');
  const edit = onEdit && target.home && target.away ? onEdit : undefined;
  const className = `csf-cl-tie${tie.played ? ' is-played' : ''}${tie.hasAppui ? ' is-appui' : ''}${edit ? ' csf-cl-tie--edit' : ''}`;
  const style = { ['--i' as string]: index };

  const body = (
    <>
      <span className="csf-cl-tie__meta">
        <span>{meta}</span>
        <span className={`csf-cl-tie__status is-${target.status}`}>{matchStatusLabel(target.status)}</span>
      </span>
      {tie.legs.map((leg) => {
        const tag = legTag(leg, tie.legs.length);
        const played = leg.homeScore !== null && leg.awayScore !== null;
        return (
          <span key={leg.id} className={`csf-cl-tie__leg${leg.leg >= 3 ? ' is-appui' : ''}`}>
            {tag ? (
              <span className="csf-cl-tie__leg-tag">
                {tag}
                {leg.scheduledAt ? <em>{formatMatchDate(leg.scheduledAt)}</em> : null}
              </span>
            ) : null}
            <BracketSide
              side={leg.home}
              score={leg.homeScore}
              penalties={leg.homePenalties}
              winner={tie.winnerId !== null && tie.winnerId === leg.home?.participationId}
              played={played}
            />
            <BracketSide
              side={leg.away}
              score={leg.awayScore}
              penalties={leg.awayPenalties}
              winner={tie.winnerId !== null && tie.winnerId === leg.away?.participationId}
              played={played}
            />
          </span>
        );
      })}
      {tie.aggregate ? (
        <span className="csf-cl-tie__agg">
          <span>Cumul</span>
          <span className="csf-cl-tie__agg-score">
            <b className={tie.winnerId === tie.home?.participationId ? 'is-winner' : ''}>{tie.aggregate.home}</b>
            <span aria-hidden>–</span>
            <b className={tie.winnerId === tie.away?.participationId ? 'is-winner' : ''}>{tie.aggregate.away}</b>
          </span>
        </span>
      ) : null}
    </>
  );

  if (edit) {
    return (
      <button
        type="button"
        className={className}
        style={style}
        onClick={() => edit(target)}
      >
        {body}
      </button>
    );
  }

  return (
    <Link href={`/csfmmph/matches/${target.id}`} className={className} style={style}>
      {body}
    </Link>
  );
}

export function ChampionsBracket({
  matches,
  competition = 'Phase finale',
  canManage = false,
  seasonId = null,
  slug = null,
}: {
  matches: ChampionshipMatch[];
  competition?: string;
  canManage?: boolean;
  seasonId?: string | null;
  slug?: string | null;
}) {
  const [editing, setEditing] = useState<ChampionshipMatch | null>(null);
  const rounds = bracketRounds(matches);
  if (rounds.length === 0) return null;
  const columns = rounds.map((round) => ({ ...round, ties: bracketTies(round.matches) }));
  const twoLegged = columns.some((column) => column.ties.some((tie) => tie.legs.length > 1));
  const teamCount = (columns[0]?.ties.length ?? 0) * 2;
  const roundTitle = teamCount >= 2 ? `Tableau des ${knockoutRoundName(teamCount).toLowerCase()}` : 'Tableau final';
  const editable = canManage && Boolean(seasonId) && Boolean(slug);

  return (
    <>
      <section className="csf-cl-bracket" aria-label="Tableau final">
        <header className="csf-cl-bracket__head">
          <p className="csf-cl-kicker">{competition}</p>
          <h2 className="csf-cl-title">{roundTitle}</h2>
          <p className="csf-cl-sub">
            {columns.length} tour{columns.length > 1 ? 's' : ''} · {teamCount || '—'} équipes ·{' '}
            {twoLegged ? 'aller-retour, finale à 1 match' : 'finale à 1 match'}
          </p>
        </header>
        <div className="csf-cl-bracket__scroll">
          <div className="csf-cl-bracket__grid" style={{ ['--rounds' as string]: columns.length }}>
            {columns.map((column, index) => (
              <div
                key={column.label}
                className="csf-cl-bracket__col"
                style={{ ['--c' as string]: index }}
              >
                <h3 className="csf-cl-bracket__round">{column.label}</h3>
                <div className="csf-cl-bracket__ties">
                  {column.ties.map((tie, position) => (
                    <TieCard
                      key={tie.key}
                      tie={tie}
                      index={position}
                      onEdit={editable ? setEditing : undefined}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {editing && seasonId && slug ? (
        <ResultDialog
          match={editing}
          seasonId={seasonId}
          slug={slug}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}
