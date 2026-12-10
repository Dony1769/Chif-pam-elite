import Link from 'next/link';
import type { CsfStandingRow } from '@/lib/csfmmph/types';
import { CSF_BUCKETS, csfPublicUrl } from '@/lib/csfmmph/storage';
import type { MatchCard } from '@/server/csfmmph/home';

export function CsfLogo({
  path,
  name,
  size = 'md',
  bucket = CSF_BUCKETS.participationLogos,
}: {
  path: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  bucket?: string;
}) {
  const src = csfPublicUrl(bucket, path);
  const className = size === 'sm' ? 'csf-logo' : size === 'md' ? 'csf-logo' : `csf-logo csf-logo--${size}`;
  if (!src) {
    return (
      <span className={`${className} csf-logo--ph`} aria-hidden="true">
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={className} src={src} alt="" loading="lazy" />;
}

const STATUS_LABELS: Record<string, string> = {
  upcoming: 'À venir',
  registration_open: 'Inscriptions',
  running: 'En cours',
  suspended: 'Suspendu',
  completed: 'Terminé',
  archived: 'Archivé',
  draft: 'Préparation',
  registration: 'Inscriptions',
  scheduled: 'Programmé',
  pending: 'En attente',
  live: 'En direct',
  submitted: 'Résultat soumis',
  validated: 'Validé',
  disputed: 'Contesté',
  postponed: 'Reporté',
  forfeit: 'Forfait',
  cancelled: 'Annulé',
  active: 'Actif',
  withdrawn: 'Retiré',
  disqualified: 'Disqualifié',
  published: 'Publié',
};

export function StatusBadge({ status }: { status: string }) {
  const label = STATUS_LABELS[status] ?? status;
  const variant = status === 'live' || status === 'running'
    ? 'csf-badge csf-badge--live'
    : status === 'disputed' || status === 'suspended'
      ? 'csf-badge csf-badge--danger'
      : status === 'archived' || status === 'completed' || status === 'validated'
        ? 'csf-badge csf-badge--gold'
        : 'csf-badge';
  return <span className={variant}>{label}</span>;
}

export function SectionHead({
  kicker,
  title,
  action,
}: {
  kicker?: string;
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="csf-section-head">
      <div>
        {kicker ? <div className="csf-kicker">{kicker}</div> : null}
        <h2 className="csf-h2">{title}</h2>
      </div>
      {action}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="csf-empty">{children}</div>;
}

export function StandingsTable({ rows }: { rows: CsfStandingRow[] }) {
  if (rows.length === 0) {
    return <Empty>Aucun classement disponible pour le moment.</Empty>;
  }
  return (
    <div className="csf-table-wrap">
      <table className="csf-table">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Player</th>
            <th scope="col" className="num">J</th>
            <th scope="col" className="num">V</th>
            <th scope="col" className="num">N</th>
            <th scope="col" className="num">D</th>
            <th scope="col" className="num">BP</th>
            <th scope="col" className="num">BC</th>
            <th scope="col" className="num">Diff</th>
            <th scope="col" className="num">Pts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.participation_id}>
              <td className="pos" data-label="Position">{row.position}</td>
              <td className="csf-cell-team">
                <Link className="csf-team" href={`/csfmmph/players/${row.community_code}`}>
                  <CsfLogo path={row.logo_path} name={row.nickname} />
                  <span className="csf-team-name">{row.display_name || row.nickname}</span>
                </Link>
              </td>
              <td className="num" data-label="Joués">{row.played}</td>
              <td className="num" data-label="Victoires">{row.wins}</td>
              <td className="num" data-label="Nuls">{row.draws}</td>
              <td className="num" data-label="Défaites">{row.losses}</td>
              <td className="num" data-label="Buts pour">{row.goals_for}</td>
              <td className="num" data-label="Buts contre">{row.goals_against}</td>
              <td className="num" data-label="Différence">{row.goal_diff > 0 ? `+${row.goal_diff}` : row.goal_diff}</td>
              <td className="num" data-label="Points"><strong>{row.points}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MatchRow({ match }: { match: MatchCard }) {
  const played = match.homeScore !== null && match.awayScore !== null;
  return (
    <Link href={`/csfmmph/matches/${match.id}`} className="csf-match">
      <span className="csf-match-side">
        <CsfLogo path={match.home?.logo ?? null} name={match.home?.name ?? '?'} size="sm" />
        <span className="csf-team-name">{match.home?.name ?? 'À déterminer'}</span>
      </span>
      <span className="csf-score">
        {played ? `${match.homeScore} – ${match.awayScore}` : <span className="csf-vs">vs</span>}
      </span>
      <span className="csf-match-side csf-match-side--away">
        <CsfLogo path={match.away?.logo ?? null} name={match.away?.name ?? '?'} size="sm" />
        <span className="csf-team-name">{match.away?.name ?? 'À déterminer'}</span>
      </span>
    </Link>
  );
}

export function MatchMeta({ match }: { match: MatchCard }) {
  return (
    <span className="csf-small csf-muted">
      {match.championshipName}
      {match.seasonLabel ? ` · ${match.seasonLabel}` : ''}
      {match.roundLabel ? ` · ${match.roundLabel}` : ''}
      {match.scheduledAt ? ` · ${new Date(match.scheduledAt).toLocaleDateString('fr-FR')}` : ''}
    </span>
  );
}

export function formatDate(value: string | null | undefined) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}
