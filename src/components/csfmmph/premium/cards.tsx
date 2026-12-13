import Link from 'next/link';
import { AdminStar } from '@/components/csfmmph/AdminStar';
import { CsfLogo, StatusBadge } from '@/components/csfmmph/ui';
import type { CsfAdminBadge } from '@/lib/csfmmph/types';
import { CSF_BUCKETS } from '@/lib/csfmmph/storage';
import type { MatchCard } from '@/server/csfmmph/home';

export function MatchScoreCard({ match, href }: { match: MatchCard; href?: string }) {
  const played = match.homeScore !== null && match.awayScore !== null;
  const target = href ?? `/csfmmph/matches/${match.id}`;
  return (
    <Link href={target} className="csf-msc">
      <span className="csf-msc__side">
        <CsfLogo path={match.home?.logo ?? null} name={match.home?.name ?? '?'} size="sm" />
        <span className="csf-msc__names">
          <span className="csf-msc__team">{match.home?.name ?? 'À déterminer'}</span>
          {match.home?.club ? <span className="csf-msc__club">{match.home.club}</span> : null}
        </span>
      </span>
      <span className={`csf-msc__score${played ? '' : ' csf-msc__score--vs'}`}>
        {played ? `${match.homeScore} – ${match.awayScore}` : 'VS'}
      </span>
      <span className="csf-msc__side csf-msc__side--away">
        <span className="csf-msc__names">
          <span className="csf-msc__team">{match.away?.name ?? 'À déterminer'}</span>
          {match.away?.club ? <span className="csf-msc__club">{match.away.club}</span> : null}
        </span>
        <CsfLogo path={match.away?.logo ?? null} name={match.away?.name ?? '?'} size="sm" />
      </span>
      <span className="csf-msc__meta">
        <span>{match.championshipName}</span>
        {match.seasonLabel ? <span>· {match.seasonLabel}</span> : null}
        {match.roundLabel ? <span>· {match.roundLabel}</span> : null}
        {match.scheduledAt ? <span>· {new Date(match.scheduledAt).toLocaleDateString('fr-FR')}</span> : null}
        <StatusBadge status={match.status} />
      </span>
    </Link>
  );
}

export function PlayerCard({
  href,
  nickname,
  code,
  logoPath,
  rating,
  stats,
  footer,
  adminRole,
}: {
  href?: string;
  nickname: string;
  code: string;
  logoPath: string | null;
  rating: number | null;
  stats: Array<{ label: string; value: string | number }>;
  footer?: React.ReactNode;
  adminRole?: CsfAdminBadge | null;
}) {
  const body = (
    <>
      <div className="csf-pcard__top">
        <span className="csf-avatar-badge">
          {rating !== null ? (
            <span className="csf-ring" style={{ ['--ring' as string]: String(Math.max(0, Math.min(100, rating))) }}>
              <span className="csf-ring__value">{rating}</span>
            </span>
          ) : (
            <CsfLogo path={logoPath} name={nickname} size="lg" bucket={CSF_BUCKETS.avatars} />
          )}
          <AdminStar role={adminRole} size="md" overlay />
        </span>
        <div className="csf-pcard__id">
          <h3 className="csf-pcard__name">{nickname}</h3>
          <span className="csf-pcard__code">{code}</span>
        </div>
      </div>
      <div className="csf-pcard__stats">
        {stats.map((stat) => (
          <span key={stat.label} className="csf-pcard__stat">
            <b>{stat.value}</b>
            <span>{stat.label}</span>
          </span>
        ))}
      </div>
      {footer}
    </>
  );

  if (!href) return <div className="csf-pcard">{body}</div>;
  return (
    <Link href={href} className="csf-pcard">
      {body}
    </Link>
  );
}

export function TrophyCard({
  title,
  meta,
  label,
  href,
}: {
  title: string;
  meta?: string;
  label?: string;
  href?: string;
}) {
  const body = (
    <>
      <span className="csf-tcard__seal" aria-hidden>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" />
          <path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
        </svg>
      </span>
      {label ? <div className="csf-kicker">{label}</div> : null}
      <h3 className="csf-tcard__title">{title}</h3>
      {meta ? <div className="csf-tcard__meta">{meta}</div> : null}
    </>
  );
  if (!href) return <div className="csf-tcard">{body}</div>;
  return (
    <Link href={href} className="csf-tcard">
      {body}
    </Link>
  );
}

export function Podium({
  entries,
}: {
  entries: Array<{ position: number; name: string; detail?: string; href?: string; logo: string | null }>;
}) {
  return (
    <div className="csf-podium">
      {entries.slice(0, 3).map((entry) => (
        <div key={`${entry.position}-${entry.name}`} className={`csf-podium__item csf-podium__item--${entry.position}`}>
          <span className="csf-podium__rank">{entry.position === 1 ? 'CHAMPION' : `${entry.position}ᵉ`}</span>
          <CsfLogo path={entry.logo} name={entry.name} size="lg" />
          {entry.href ? (
            <Link href={entry.href} className="csf-podium__name">{entry.name}</Link>
          ) : (
            <span className="csf-podium__name">{entry.name}</span>
          )}
          {entry.detail ? <span className="csf-small csf-muted">{entry.detail}</span> : null}
        </div>
      ))}
    </div>
  );
}

export function RecordCard({
  label,
  value,
  unit,
  holder,
  holderHref,
  holderLogo,
  meta,
  evidence,
}: {
  label: string;
  value: number;
  unit?: string | null;
  holder?: string | null;
  holderHref?: string;
  holderLogo?: string | null;
  meta?: string;
  evidence?: React.ReactNode;
}) {
  return (
    <article className="csf-record">
      <div className="csf-record__head">
        <span className="csf-kicker">{label}</span>
        {meta ? <span className="csf-record__meta">{meta}</span> : null}
      </div>
      <div className="csf-record__value" data-count>
        {value}
        {unit ? <span>{unit}</span> : null}
      </div>
      <div className="csf-record__holder">
        {holder ? (
          <>
            <CsfLogo path={holderLogo ?? null} name={holder} size="sm" bucket={CSF_BUCKETS.avatars} />
            {holderHref ? (
              <Link href={holderHref} className="csf-record__name">{holder}</Link>
            ) : (
              <span className="csf-record__name">{holder}</span>
            )}
          </>
        ) : (
          <span className="csf-small csf-muted">Détenteur à confirmer</span>
        )}
      </div>
      {evidence ? <div className="csf-record__evidence">{evidence}</div> : null}
    </article>
  );
}
