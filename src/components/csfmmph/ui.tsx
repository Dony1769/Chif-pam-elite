import Link from 'next/link';
import type { CsfAdminBadge, CsfStandingRow } from '@/lib/csfmmph/types';
import { AdminStar } from './AdminStar';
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
  const dimension = size === 'xl' ? 84 : size === 'lg' ? 52 : 30;
  if (!src) {
    return (
      <span className={`${className} csf-logo--ph`} aria-hidden="true">
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      src={src}
      alt=""
      width={dimension}
      height={dimension}
      loading="lazy"
      decoding="async"
    />
  );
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
  ready_to_close: 'Prête à clôturer',
  scheduled: 'En attente',
  pending: 'En attente',
  accepted: 'Acceptée',
  rejected: 'Rejetée',
  waitlisted: 'Liste d’attente',
  placed: 'Placée',
  expired: 'Expirée',
  complete: 'Terminée',
  live: 'Ouvert',
  submitted: 'À valider',
  validated: 'Terminé',
  disputed: 'Contesté',
  postponed: 'Reporté',
  forfeit: 'Terminé · forfait',
  cancelled: 'Annulé',
  active: 'Actif',
  withdrawn: 'Retiré',
  disqualified: 'Disqualifié',
  published: 'Publié',
};

export function StatusBadge({ status, label: custom }: { status: string; label?: string }) {
  const label = custom ?? STATUS_LABELS[status] ?? status;
  const variant = status === 'live' || status === 'running'
    ? 'csf-badge csf-badge--live'
    : status === 'disputed' || status === 'suspended'
      ? 'csf-badge csf-badge--danger'
      : status === 'archived' || status === 'completed' || status === 'validated'
        ? 'csf-badge csf-badge--gold'
        : 'csf-badge';
  return <span className={variant}>{label}</span>;
}

function renderTitle(title: string) {
  return title.split(/(\d+)/).map((part, index) =>
    /^\d+$/.test(part) ? <span key={index} className="csf-figure">{part}</span> : part,
  );
}

export function SectionHead({
  kicker,
  title,
  action,
  id,
}: {
  kicker?: string;
  title: string;
  action?: React.ReactNode;
  id?: string;
}) {
  return (
    <div className="csf-section-head" id={id} data-reveal="fade">
      <div>
        {kicker ? <div className="csf-kicker" data-decode>{kicker}</div> : null}
        <h2 className="csf-h2" data-mask>{renderTitle(title)}</h2>
      </div>
      {action}
    </div>
  );
}

export function Empty({
  children,
  title,
  action,
}: {
  children?: React.ReactNode;
  title?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="csf-empty" data-reveal="scale">
      <span className="csf-empty__seal" aria-hidden>CSF</span>
      {title ? <p className="csf-empty__title">{title}</p> : null}
      {children ? <p className="csf-empty__text">{children}</p> : null}
      {action ? <div className="csf-empty__action">{action}</div> : null}
    </div>
  );
}

export function StandingsTable({
  rows,
  manageHref,
  manageLabel = 'Gérer',
  badges,
}: {
  rows: CsfStandingRow[];
  manageHref?: (row: CsfStandingRow) => string | null;
  manageLabel?: string;
  badges?: Record<string, CsfAdminBadge>;
}) {
  if (rows.length === 0) {
    return <Empty>Aucun classement disponible pour le moment.</Empty>;
  }
  return (
    <div className="csf-std" data-reveal="fade">
      <table className="csf-std__table">
        <thead>
          <tr>
            <th scope="col" className="csf-std__pos">#</th>
            <th scope="col">Player</th>
            <th scope="col" className="num">J</th>
            <th scope="col" className="num csf-std__opt">V</th>
            <th scope="col" className="num csf-std__opt">N</th>
            <th scope="col" className="num csf-std__opt">D</th>
            <th scope="col" className="num csf-std__opt">BP</th>
            <th scope="col" className="num csf-std__opt">BC</th>
            <th scope="col" className="num">Diff</th>
            <th scope="col" className="num csf-std__pts">Pts</th>
            {manageHref ? <th scope="col" className="csf-std__manage">Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.participation_id} className={row.position <= 3 ? `is-top is-top-${row.position}` : undefined}>
              <td className="csf-std__pos">{row.position}</td>
              <td className="csf-std__team">
                <Link className="csf-std__link" href={`/csfmmph/players/${row.community_code}`}>
                  <CsfLogo path={row.logo_path} name={row.nickname} size="sm" />
                  <span className="csf-std__names">
                    <span className="csf-std__player">
                      {row.display_name || row.nickname}
                      <AdminStar role={badges?.[row.member_id]} size="sm" />
                    </span>
                    {row.club_name ? <span className="csf-std__club">{row.club_name}</span> : null}
                  </span>
                </Link>
              </td>
              <td className="num">{row.played}</td>
              <td className="num csf-std__opt">{row.wins}</td>
              <td className="num csf-std__opt">{row.draws}</td>
              <td className="num csf-std__opt">{row.losses}</td>
              <td className="num csf-std__opt">{row.goals_for}</td>
              <td className="num csf-std__opt">{row.goals_against}</td>
              <td className="num">{row.goal_diff > 0 ? `+${row.goal_diff}` : row.goal_diff}</td>
              <td className="num csf-std__pts">{row.points}</td>
              {manageHref ? (
                <td className="csf-std__manage">
                  {(() => {
                    const href = manageHref(row);
                    return href ? (
                      <Link className="csf-btn csf-btn--ghost csf-btn--sm" href={href}>{manageLabel}</Link>
                    ) : null;
                  })()}
                </td>
              ) : null}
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
        <span className="csf-match-names">
          <span className="csf-team-name">{match.home?.name ?? 'À déterminer'}</span>
          {match.home?.club ? <span className="csf-match-club">{match.home.club}</span> : null}
        </span>
      </span>
      <span className="csf-score">
        {played ? `${match.homeScore} – ${match.awayScore}` : <span className="csf-vs">vs</span>}
      </span>
      <span className="csf-match-side csf-match-side--away">
        <CsfLogo path={match.away?.logo ?? null} name={match.away?.name ?? '?'} size="sm" />
        <span className="csf-match-names">
          <span className="csf-team-name">{match.away?.name ?? 'À déterminer'}</span>
          {match.away?.club ? <span className="csf-match-club">{match.away.club}</span> : null}
        </span>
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
