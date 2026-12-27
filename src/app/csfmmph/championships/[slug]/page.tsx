import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/csfmmph/PageHero';
import './championship.css';
import { ChampionshipExperience } from '@/components/csfmmph/championship/ChampionshipExperience';
import { ServiceMoment } from '@/components/csfmmph/ServiceMoment';
import { championshipTabs, type TabId } from '@/lib/csfmmph/championship-tabs';
import { isChampionsLeague } from '@/lib/csfmmph/cycle';
import { competitionAccent } from '@/lib/csfmmph/identity';
import { csfAbsoluteUrl } from '@/lib/csfmmph/share';
import { loadChampionshipPage } from '@/server/csfmmph/championship';
import { canManageChampionship, getCsfSession } from '@/server/csfmmph/session';

type PageParams = { slug: string };
type PageSearch = { season?: string; tab?: string };

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<PageParams>;
  searchParams: Promise<PageSearch>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { season } = await searchParams;
  let data: Awaited<ReturnType<typeof loadChampionshipPage>> = null;
  try {
    data = await loadChampionshipPage(slug, season);
  } catch {
    return { title: 'Championnat CSFMMPH' };
  }
  if (!data) notFound();

  const name = data.championship.name;
  const label = data.season ? `Saison ${data.season.label}` : 'Championnat';
  const title = `${name} · ${label}`;
  const description = data.championship.description
    || `Classement, calendrier, résultats et statistiques de ${name} sur CSFMMPH.`;

  return {
    title,
    description,
    alternates: { canonical: `/csfmmph/championships/${slug}` },
    openGraph: { type: 'website', title, description, url: `/csfmmph/championships/${slug}` },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function ChampionshipPage({
  params,
  searchParams,
}: {
  params: Promise<PageParams>;
  searchParams: Promise<PageSearch>;
}) {
  const { slug } = await params;
  const { season: seasonParam, tab } = await searchParams;
  let data: Awaited<ReturnType<typeof loadChampionshipPage>> = null;
  try {
    data = await loadChampionshipPage(slug, seasonParam);
  } catch {
    return <ServiceMoment scope="championnat" />;
  }
  if (!data) notFound();

  const session = await getCsfSession();
  const canManage = Boolean(session && canManageChampionship(session, data.championship.id));
  const manageUrl = canManage && data.season
    ? `/csfmmph/admin/championships/${data.championship.id}?season=${data.season.id}`
    : null;
  const tabs = championshipTabs(
    competitionAccent(data.championship),
    data.phases.some((phase) => phase.phaseType === 'group'),
    isChampionsLeague(data.championship)
      || data.phases.some((phase) => phase.phaseType === 'knockout')
      || data.matches.some((match) => match.stage === 'knockout' || match.stage === 'playoff'),
  );
  const activeTab: TabId = tabs.some((item) => item.id === tab) ? tab as TabId : 'overview';

  return (
    <div className="csf-page-enter" data-accent={competitionAccent(data.championship)}>
      <Breadcrumbs
        items={[
          { href: '/csfmmph/championships', label: 'Championnats' },
          { label: data.championship.name },
        ]}
      />
      <ChampionshipExperience
        data={data}
        canManage={canManage}
        manageUrl={manageUrl}
        initialTab={activeTab}
        shareUrl={csfAbsoluteUrl(`/csfmmph/championships/${slug}`)}
      />
    </div>
  );
}
