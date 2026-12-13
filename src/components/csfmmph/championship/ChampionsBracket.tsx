'use client';

import Link from 'next/link';
import { CsfLogo } from '@/components/csfmmph/ui';
import { bracketRounds, type ChampionshipMatch } from '@/lib/csfmmph/championship-view';
import { formatMatchDate, matchStatusLabel } from './parts';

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

function TieCard({ match, index }: { match: ChampionshipMatch; index: number }) {
  const played = match.homeScore !== null && match.awayScore !== null;
  const homeWon = played && (match.homeScore ?? 0) > (match.awayScore ?? 0);
  const awayWon = played && (match.awayScore ?? 0) > (match.homeScore ?? 0);
  const date = match.scheduledAt ? formatMatchDate(match.scheduledAt) : null;

  return (
    <Link
      href={`/csfmmph/matches/${match.id}`}
      className={`csf-cl-tie${played ? ' is-played' : ''}`}
      style={{ ['--i' as string]: index }}
    >
      <span className="csf-cl-tie__meta">
        <span>{date ?? 'Date à définir'}</span>
        <span className={`csf-cl-tie__status is-${match.status}`}>{matchStatusLabel(match.status)}</span>
      </span>
      <BracketSide
        side={match.home}
        score={match.homeScore}
        penalties={match.homePenalties}
        winner={homeWon}
        played={played}
      />
      <BracketSide
        side={match.away}
        score={match.awayScore}
        penalties={match.awayPenalties}
        winner={awayWon}
        played={played}
      />
    </Link>
  );
}

export function ChampionsBracket({ matches }: { matches: ChampionshipMatch[] }) {
  const rounds = bracketRounds(matches);
  if (rounds.length === 0) return null;

  return (
    <section className="csf-cl-bracket" aria-label="Tableau final">
      <header className="csf-cl-bracket__head">
        <p className="csf-cl-kicker">Phase finale</p>
        <h2 className="csf-cl-title">Tableau des huitièmes</h2>
        <p className="csf-cl-sub">
          {rounds.length} tour{rounds.length > 1 ? 's' : ''} · 16 équipes · finale à 1 match
        </p>
      </header>
      <div className="csf-cl-bracket__scroll">
        <div className="csf-cl-bracket__grid" style={{ ['--rounds' as string]: rounds.length }}>
          {rounds.map((round, column) => (
            <div
              key={round.label}
              className="csf-cl-bracket__col"
              style={{ ['--c' as string]: column }}
            >
              <h3 className="csf-cl-bracket__round">{round.label}</h3>
              <div className="csf-cl-bracket__ties">
                {round.matches.map((match, index) => (
                  <TieCard key={match.id} match={match} index={index} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
