import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  Activity,
  ClipboardList,
  Shirt,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { displayChampionshipStatus } from '@/lib/csfmmph/championship-status';
import type { CsfChampionship, CsfSeason } from '@/lib/csfmmph/types';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfMember } from '@/server/csfmmph/session';

export const metadata: Metadata = { title: 'Administration', robots: { index: false, follow: false, nocache: true } };

type PendingApplication = {
  id: string;
  created_at: string;
  csf_members: { nickname?: string; community_code?: string } | null;
  csf_seasons: { label?: string; championship_id?: string } | null;
};

type PendingMatch = {
  id: string;
  status: string;
  round_label?: string | null;
  csf_seasons: { label?: string } | null;
};

type QuickAction = {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  count?: number;
  principal?: boolean;
  staff?: boolean;
};

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  const session = await requireCsfMember();
  if (!session.isStaff && session.championshipIds.length === 0) {
    redirect('/csfmmph/dashboard?error=droits');
  }

  const supabase = await csfServerClient();
  const [
    { data: championships },
    { data: seasons },
    { data: pendingMatches },
    { data: pendingApplications },
    { count: pendingApplicationCount },
    { data: audit },
  ] = await Promise.all([
    supabase.from('csf_championships').select('*').order('name'),
    supabase.from('csf_seasons').select('*').order('created_at', { ascending: false }),
    supabase
      .from('csf_matches')
      .select('id, status, round_label, csf_seasons(label)')
      .in('status', ['submitted', 'disputed'])
      .order('updated_at', { ascending: false })
      .limit(8),
    supabase
      .from('csf_season_applications')
      .select('id, created_at, csf_members!csf_season_applications_member_id_fkey(nickname, community_code), csf_seasons(label, championship_id)')
      .in('status', ['pending', 'waitlisted'])
      .order('created_at', { ascending: true })
      .limit(8),
    supabase
      .from('csf_season_applications')
      .select('id', { count: 'exact', head: true })
      .in('status', ['pending', 'waitlisted']),
    supabase.from('csf_audit_logs').select('*').order('created_at', { ascending: false }).limit(8),
  ]);

  const championshipList = (championships ?? []) as CsfChampionship[];
  const seasonList = (seasons ?? []) as CsfSeason[];
  const matches = (pendingMatches ?? []) as unknown as PendingMatch[];
  const applications = (pendingApplications ?? []) as unknown as PendingApplication[];
  const visibleChampionships = session.isPrincipal
    ? championshipList
    : championshipList.filter((championship) => session.championshipIds.includes(championship.id));

  const quickActions: QuickAction[] = [
    { href: '/csfmmph/admin/applications', label: 'Candidatures', description: 'Accepter ou refuser', icon: ClipboardList, count: pendingApplicationCount ?? applications.length },
    { href: '/csfmmph/admin/results', label: 'Résultats', description: 'Valider les scores', icon: Activity, count: matches.length },
    { href: '/csfmmph/admin/championships', label: 'Championnats', description: 'Gérer les compétitions', icon: Trophy, count: visibleChampionships.length },
    { href: '/csfmmph/admin/clubs', label: 'Clubs et logos', description: 'Choisir le club, changer le logo, importer le logo', icon: Shirt, principal: true },
    { href: '/csfmmph/admin/players', label: 'Players', description: 'Rechercher un membre', icon: Users },
    { href: '/csfmmph/admin/season', label: 'Saison', description: 'Lancer et clôturer', icon: Trophy, principal: true },
    { href: '/csfmmph/admin/admins', label: 'Admins', description: 'Nommer et révoquer', icon: Users, principal: true },
  ];

  const visibleActions = quickActions.filter((action) => {
    if (action.principal) return session.isPrincipal;
    if (action.staff) return session.isPrincipal || session.isCouncil;
    return true;
  });

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration</div>
            <h1 className="csf-h1">Cockpit de direction</h1>
            <p className="csf-small csf-muted">
              {session.isPrincipal ? 'ADM principal' : session.isCouncil ? 'ADM du conseil' : 'ADM de championnat'}
              {' · '}{session.member.nickname}
            </p>
          </div>
          <div className="csf-row">
            <Link href="/csfmmph/admin/applications" className="csf-btn csf-btn--ghost csf-btn--sm">Candidatures</Link>
            {session.isPrincipal ? <Link href="/csfmmph/admin/clubs" className="csf-btn csf-btn--ghost csf-btn--sm">Clubs et logos</Link> : null}
            {session.isPrincipal ? <Link href="/csfmmph/admin/championships/new" className="csf-btn csf-btn--gold csf-btn--sm">Nouveau championnat</Link> : null}
            <Link href="/csfmmph" className="csf-btn csf-btn--ghost csf-btn--sm">Retour au site</Link>
          </div>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok === '1' ? 'Opération enregistrée.' : ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section" data-csf-tour="admin-quick">
        <SectionHead kicker="Accès direct" title="Tout est à un clic" />
        <div className="csf-admin-quick">
          {visibleActions.map((action) => (
            <Link key={action.href} href={action.href} className="csf-admin-quick__item">
              <span className="csf-admin-quick__icon"><action.icon size={19} strokeWidth={1.8} aria-hidden /></span>
              <span className="csf-admin-quick__copy">
                <b>{action.label}</b>
                <small>{action.description}</small>
              </span>
              {typeof action.count === 'number' && action.count > 0 ? <span className="csf-admin-quick__count">{action.count}</span> : null}
            </Link>
          ))}
        </div>
      </section>

      <div className="csf-admin-priority" data-csf-tour="admin-priority">
        <section className="csf-section">
          <SectionHead
            kicker="Priorité"
            title="Candidatures à traiter"
            action={<Link href="/csfmmph/admin/applications" className="csf-text-link">Tout voir <span aria-hidden>→</span></Link>}
          />
          {applications.length === 0 ? (
            <Empty>Aucune candidature en attente.</Empty>
          ) : (
            <div className="csf-admin-list">
              {applications.map((application) => (
                <Link key={application.id} href="/csfmmph/admin/applications" className="csf-admin-list__row">
                  <span>
                    <b>{application.csf_members?.nickname ?? 'Player'}</b>
                    <small>{application.csf_members?.community_code ?? ''} · {application.csf_seasons?.label ?? 'Saison'}</small>
                  </span>
                  <span className="csf-admin-list__meta">{formatDate(application.created_at)}</span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="csf-section">
          <SectionHead
            kicker="Priorité"
            title="Résultats à valider"
            action={<Link href="/csfmmph/admin/results" className="csf-text-link">Tout voir <span aria-hidden>→</span></Link>}
          />
          {matches.length === 0 ? (
            <Empty>Aucun résultat en attente.</Empty>
          ) : (
            <div className="csf-admin-list">
              {matches.map((match) => (
                <Link key={match.id} href={`/csfmmph/matches/${match.id}`} className="csf-admin-list__row">
                  <span>
                    <b>{match.csf_seasons?.label ?? 'Saison'}</b>
                    <small>{match.round_label ?? 'Match'} · {match.status}</small>
                  </span>
                  <StatusBadge status={match.status} />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="csf-section" data-csf-tour="admin-championships">
        <SectionHead
          kicker="Compétitions"
          title="Vos championnats"
          action={<Link href="/csfmmph/admin/championships" className="csf-text-link">Gérer <span aria-hidden>→</span></Link>}
        />
        {visibleChampionships.length === 0 ? (
          <Empty>Aucun championnat ne vous est attribué.</Empty>
        ) : (
          <div className="csf-admin-championships">
            {visibleChampionships.map((championship) => {
              const championshipSeasons = seasonList.filter((season) => season.championship_id === championship.id);
              const active = championshipSeasons.filter((season) => ['registration', 'scheduled', 'running'].includes(season.status)).length;
              return (
                <Link key={championship.id} href={`/csfmmph/admin/championships/${championship.id}`} className="csf-admin-championship">
                  <div className="csf-admin-championship__head">
                    <b>{championship.name}</b>
                    <StatusBadge status={displayChampionshipStatus(championship, seasonList)} />
                  </div>
                  <div className="csf-admin-championship__meta">
                    <span>{championshipSeasons.length} saison(s)</span>
                    <span>{active} active(s)</span>
                  </div>
                  <span className="csf-text-link">Ouvrir la gestion <span aria-hidden>→</span></span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="csf-section">
        <SectionHead kicker="Traçabilité" title="Activité récente" />
        {!audit || audit.length === 0 ? (
          <Empty>Aucun événement enregistré.</Empty>
        ) : (
          <ul className="csf-timeline csf-timeline--compact">
            {audit.map((entry) => (
              <li key={entry.id}>
                <div className="csf-timeline-date">{formatDate(entry.created_at)}</div>
                <div className="csf-timeline-title">{entry.action} · {entry.object_type}</div>
                {entry.reason ? <div className="csf-small csf-muted">{entry.reason}</div> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
