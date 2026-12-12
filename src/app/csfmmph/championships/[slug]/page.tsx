import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChampionshipTabs } from '@/components/csfmmph/ChampionshipTabs';
import { Breadcrumbs } from '@/components/csfmmph/PageHero';
import { ShareLinks } from '@/components/csfmmph/ShareLinks';
import { CsfLogo, Empty, SectionHead, StandingsTable, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import { MatchScoreCard } from '@/components/csfmmph/premium/cards';
import { competitionAccent } from '@/lib/csfmmph/identity';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
import { CSF_BUCKETS, csfPublicUrl } from '@/lib/csfmmph/storage';
import { getChampionshipBySlug, getSeasonStandings, listAdminBadges, listSeasons } from '@/server/csfmmph/data';
import { listSeasonMatches } from '@/server/csfmmph/home';
import { csfPublicClient } from '@/server/csfmmph/client';
import { canManageChampionship, getCsfSession } from '@/server/csfmmph/session';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const championship = await getChampionshipBySlug(slug);
  const title = championship?.name ?? 'Championnat';
  const description = championship?.description || 'Championnat officiel de la CSFMMPH.';
  return {
    title,
    description,
    alternates: { canonical: `/csfmmph/championships/${slug}` },
    openGraph: { type: 'website', title, description, url: `/csfmmph/championships/${slug}` },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function ChampionshipPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const championship = await getChampionshipBySlug(slug);
  if (!championship) notFound();

  const seasons = await listSeasons(championship.id);
  const session = await getCsfSession();
  const canManage = Boolean(session && canManageChampionship(session, championship.id));
  const db = csfPublicClient();

  const latestChampionSeason = seasons.find((season) => season.champion_participation_id);
  let champion: { nickname: string; code: string; logo: string | null } | null = null;

  if (db && latestChampionSeason?.champion_participation_id) {
    const { data: participation } = await db
      .from('csf_participations')
      .select('id, member_id, logo_asset_id, csf_members(nickname, community_code)')
      .eq('id', latestChampionSeason.champion_participation_id)
      .maybeSingle();
    const member = participation?.csf_members as { nickname?: string; community_code?: string } | null;
    let logo: string | null = null;
    if (participation?.logo_asset_id) {
      const { data: asset } = await db
        .from('csf_participation_assets')
        .select('storage_path')
        .eq('id', participation.logo_asset_id)
        .maybeSingle();
      logo = asset?.storage_path ?? null;
    }
    if (member?.nickname) {
      champion = { nickname: member.nickname, code: member.community_code ?? '', logo };
    }
  }

  const logo = csfPublicUrl(CSF_BUCKETS.championshipLogos, championship.logo_path);
  const activeSeason = seasons.find((s) => s.status === 'running' || s.status === 'scheduled' || s.status === 'registration');
  const focusSeason = activeSeason ?? seasons.find((s) => s.status !== 'draft') ?? null;
  const archiveCount = seasons.filter((season) => season.status === 'archived' || season.closed_at).length;
  const participationCount = seasons.reduce((total, season) => total + season.participant_count, 0);
  const matchCount = seasons.reduce((total, season) => total + season.match_count, 0);
  const otherSeasons = seasons.filter(
    (season) => season.id !== focusSeason?.id && !season.closed_at && season.status !== 'archived',
  );
  const [standings, matches, badges] = await Promise.all([
    focusSeason ? getSeasonStandings(focusSeason.id) : Promise.resolve([]),
    focusSeason ? listSeasonMatches(focusSeason.id) : Promise.resolve([]),
    listAdminBadges(),
  ]);

  const rounds = new Map<string, typeof matches>();
  for (const match of matches) {
    const key = match.roundLabel || (match.matchday ? `Journée ${match.matchday}` : 'Matchs');
    rounds.set(key, [...(rounds.get(key) ?? []), match]);
  }
  const openRound = matches.find((match) => match.status !== 'validated' && match.status !== 'cancelled');
  const openLabel = openRound
    ? openRound.roundLabel || (openRound.matchday ? `Journée ${openRound.matchday}` : 'Matchs')
    : null;

  return (
    <div className="csf-page-enter" data-accent={competitionAccent(championship)}>
      <section className="csf-cinema csf-comp-hero">
        <div className="csf-cinema__inner">
        <Breadcrumbs items={[{ href: '/csfmmph/championships', label: 'Championnats' }, { label: championship.name }]} />
        <div className="csf-spread">
          <div className="csf-hero-champion">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="csf-logo csf-logo--xl" src={logo} alt="" />
            ) : (
              <span className="csf-logo csf-logo--xl csf-logo--ph">CSF</span>
            )}
            <div>
              <div className="csf-kicker">Championnat officiel</div>
              <h1 className="csf-h1">{championship.name}</h1>
              <p className="csf-lead">{championship.description || 'Compétition permanente de la CSFMMPH.'}</p>
              <div className="csf-row">
                <StatusBadge status={championship.status} />
                <span className="csf-small csf-muted">Créé le {formatDate(championship.created_at)}</span>
              </div>
            </div>
          </div>
          <div className="csf-actions">
            <Link href={`/csfmmph/championships/${championship.slug}/history`} className="csf-btn csf-btn--gold">Histoire du championnat</Link>
            {activeSeason ? (
              <Link href={`/csfmmph/seasons/${activeSeason.id}`} className="csf-btn csf-btn--ghost">Saison en cours</Link>
            ) : null}
            <ShareLinks
              url={csfAbsoluteUrl(`/csfmmph/championships/${championship.slug}`)}
              title={championship.name}
              text={`Suivez ${championship.name} sur CSFMMPH.`}
              label="Partager"
            />
            {canManage && focusSeason ? (
              <Link
                href={`/csfmmph/admin/championships/${championship.id}?season=${focusSeason.id}`}
                className="csf-btn csf-btn--ghost"
                data-csf-tour="championship-manage"
              >
                Gérer clubs et logos
              </Link>
            ) : null}
          </div>
        </div>
        </div>
        <div className="csf-cinema__kpis">
          <div className="csf-kpi"><b className="csf-kpi__value">{seasons.length}</b><span className="csf-kpi__label">{seasons.length > 1 ? 'Saisons' : 'Saison'}</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value">{archiveCount}</b><span className="csf-kpi__label">{archiveCount > 1 ? 'Archives' : 'Archive'}</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value">{participationCount}</b><span className="csf-kpi__label">{participationCount > 1 ? 'Participations' : 'Participation'}</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value">{matchCount}</b><span className="csf-kpi__label">{matchCount > 1 ? 'Matchs' : 'Match'}</span></div>
        </div>
      </section>

      <ChampionshipTabs slug={championship.slug} />

      {otherSeasons.length > 0 ? (
        <nav className="csf-season-switch" aria-label="Autres saisons ouvertes">
          <span className="csf-kicker">Autres saisons</span>
          {otherSeasons.map((season) => (
            <Link key={season.id} href={`/csfmmph/seasons/${season.id}`} className="csf-season-switch__link">
              {season.label}
            </Link>
          ))}
        </nav>
      ) : null}

      {champion && latestChampionSeason ? (
        <section className="csf-card csf-card--gold">
          <div className="csf-crown">Dernier champion · Saison {latestChampionSeason.label}</div>
          <div className="csf-spread">
            <Link href={`/csfmmph/players/${champion.code}`} className="csf-hero-champion">
              <CsfLogo path={champion.logo} name={champion.nickname} size="lg" />
              <div>
                <div className="csf-h2">{champion.nickname}</div>
                <div className="csf-small csf-muted">Champion de {championship.name}</div>
              </div>
            </Link>
            <Link href={`/csfmmph/seasons/${latestChampionSeason.id}`} className="csf-btn csf-btn--ghost">Voir l’archive</Link>
          </div>
        </section>
      ) : null}

      {focusSeason ? (
        <section className="csf-section">
          <SectionHead
            kicker={`Saison ${focusSeason.label}`}
            title="Classement"
            id="classement"
            action={
              <Link href={`/csfmmph/seasons/${focusSeason.id}`} className="csf-btn csf-btn--ghost csf-btn--sm">
                Voir la saison
              </Link>
            }
          />
          <div data-csf-tour="championship-standings">
            <StandingsTable
              rows={standings}
              badges={badges}
              manageHref={
                canManage
                  ? (row) => `/csfmmph/admin/championships/${championship.id}?season=${focusSeason.id}#participant-${row.participation_id}`
                  : undefined
              }
              manageLabel="Club / logo"
            />
          </div>
          {canManage ? (
            <p className="csf-hint" data-csf-tour="standings-manage-hint">
              Bouton « Club / logo » sur chaque ligne : affectez un club ou changez le logo du player
              pour ce championnat.
            </p>
          ) : null}
        </section>
      ) : null}

      {focusSeason ? (
        <section className="csf-section">
          <SectionHead
            kicker={`Saison ${focusSeason.label}`}
            title="Matchs et résultats"
            id="calendrier"
            action={<span className="csf-small csf-muted">{matches.length} match(s) généré(s)</span>}
          />
          {matches.length === 0 ? (
            <Empty title="Le calendrier n’a pas encore été généré.">Les affiches apparaîtront dès que la direction aura publié le calendrier.</Empty>
          ) : (
            <div className="csf-section">
              {Array.from(rounds.entries()).map(([label, group]) => (
                <details key={label} className="csf-disclosure" open={label === openLabel}>
                  <summary>
                    {label}
                    <span className="csf-small csf-muted"> · {group.length} match(s)</span>
                  </summary>
                  <div className="csf-disclosure__body">
                    {group.map((match) => <MatchScoreCard key={match.id} match={match} />)}
                  </div>
                </details>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
