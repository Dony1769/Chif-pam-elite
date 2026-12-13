import Link from 'next/link';
import { CsfLogo } from '@/components/csfmmph/ui';
import type { ChampionshipMatch, ChampionshipTeam, MatchOutcome } from '@/lib/csfmmph/championship-view';

export function TeamIdentity({
  team,
  href,
  size = 'sm',
  align = 'start',
}: {
  team: { name: string; code?: string; clubName: string | null; logoPath: string | null } | null;
  href?: string;
  size?: 'sm' | 'md' | 'lg';
  align?: 'start' | 'end';
}) {
  if (!team) {
    return (
      <span className={`csf-ch-team csf-ch-team--${align} csf-ch-team--pending`}>
        <span className="csf-ch-team__logo csf-ch-team__logo--ph" aria-hidden>?</span>
        <span className="csf-ch-team__names">
          <span className="csf-ch-team__name">À déterminer</span>
        </span>
      </span>
    );
  }

  const body = (
    <>
      <CsfLogo path={team.logoPath} name={team.name} size={size} />
      <span className="csf-ch-team__names">
        <span className="csf-ch-team__name">{team.name}</span>
        {team.clubName ? <span className="csf-ch-team__club">{team.clubName}</span> : null}
      </span>
    </>
  );

  const className = `csf-ch-team csf-ch-team--${align}`;
  if (!href) return <span className={className}>{body}</span>;
  return <Link href={href} className={className}>{body}</Link>;
}

export function FormDots({ form, label = 'Forme récente' }: { form: MatchOutcome[]; label?: string }) {
  if (form.length === 0) {
    return <span className="csf-ch-form csf-ch-form--empty" aria-label="Aucun match joué">—</span>;
  }
  return (
    <span className="csf-ch-form" aria-label={`${label} : ${form.map(outcomeLabel).join(', ')}`}>
      {form.map((outcome, index) => (
        <span key={`${outcome}-${index}`} className={`csf-ch-form__dot is-${outcome.toLowerCase()}`} title={outcomeLabel(outcome)}>
          {outcomeLetter(outcome)}
        </span>
      ))}
    </span>
  );
}

function outcomeLabel(outcome: MatchOutcome) {
  return outcome === 'W' ? 'Victoire' : outcome === 'D' ? 'Nul' : 'Défaite';
}

// V/N/D comme les colonnes du classement, plutôt que W/D/L.
function outcomeLetter(outcome: MatchOutcome) {
  return outcome === 'W' ? 'V' : outcome === 'D' ? 'N' : 'D';
}

export function MatchLine({ match, href, onEdit }: { match: ChampionshipMatch; href?: string; onEdit?: () => void }) {
  const played = match.homeScore !== null && match.awayScore !== null;
  const homeWon = played && (match.homeScore ?? 0) > (match.awayScore ?? 0);
  const awayWon = played && (match.awayScore ?? 0) > (match.homeScore ?? 0);
  const date = match.scheduledAt ? formatMatchDate(match.scheduledAt) : null;

  const body = (
    <>
      <span className="csf-ch-match__meta">
        <span className="csf-ch-match__round">
          {match.roundLabel ?? (match.matchday ? `J${match.matchday}` : match.groupName ?? 'Match')}
        </span>
        {date ? <span className="csf-ch-match__date">{date}</span> : null}
        <span className={`csf-ch-match__status is-${match.status}`}>{matchStatusLabel(match.status)}</span>
        {onEdit ? (
          <button
            type="button"
            className="csf-ch-match__edit"
            onClick={(event) => { event.stopPropagation(); onEdit(); }}
          >
            Modifier
          </button>
        ) : null}
      </span>
      <span className={`csf-ch-match__side${homeWon ? ' is-winner' : ''}`}>
        <TeamIdentity team={match.home} align="start" />
        <span className="csf-ch-match__score">{played ? match.homeScore : '–'}</span>
      </span>
      <span className={`csf-ch-match__side csf-ch-match__side--away${awayWon ? ' is-winner' : ''}`}>
        <span className="csf-ch-match__score">{played ? match.awayScore : '–'}</span>
        <TeamIdentity team={match.away} align="end" />
      </span>
    </>
  );

  const stateClass = `${played ? ' is-played' : ''}${match.status === 'validated' ? ' is-validated' : ''}`;

  if (onEdit) {
    return (
      <div
        className={`csf-ch-match is-editable${stateClass}`}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('a, button')) return;
          onEdit();
        }}
      >
        {body}
      </div>
    );
  }

  return (
    <Link href={href ?? `/csfmmph/matches/${match.id}`} className={`csf-ch-match${stateClass}`}>
      {body}
    </Link>
  );
}

export function formatMatchDate(value: string): string {
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' }).format(new Date(value));
}

export function matchStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    scheduled: 'En attente',
    pending: 'En attente',
    live: 'Ouvert',
    submitted: 'À valider',
    validated: 'Terminé',
    disputed: 'Contesté',
    postponed: 'En attente',
    forfeit: 'Terminé · forfait',
    cancelled: 'Annulé',
  };
  return labels[status] ?? status;
}

export function ZoneTag({ zones }: { zones: Array<{ type: string; label: string }> }) {
  if (zones.length === 0) return null;
  return (
    <span className="csf-ch-zones">
      {zones.map((zone) => (
        <span key={zone.label} className={`csf-ch-zone is-${zone.type}`} title={zone.label}>
          <span className="csf-ch-zone__dot" aria-hidden />
          <span className="csf-ch-zone__label">{zone.label}</span>
        </span>
      ))}
    </span>
  );
}

export function teamHref(code: string | undefined) {
  return code ? `/csfmmph/players/${code}` : undefined;
}

export function teamOptions(teams: ChampionshipTeam[]) {
  return [...teams].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
