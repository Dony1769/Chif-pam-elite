import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { CompetitionDeck, type CompetitionDeckItem } from '@/components/csfmmph/premium/CompetitionDeck';
import { Empty } from '@/components/csfmmph/ui';
import { championshipStatusLabel, displayChampionshipStatus } from '@/lib/csfmmph/championship-status';
import { competitionAccent, competitionShortLabel } from '@/lib/csfmmph/identity';
import { CSF_BUCKETS, csfPublicUrl } from '@/lib/csfmmph/storage';
import { listChampionships, listSeasons } from '@/server/csfmmph/data';
import { getCsfSession } from '@/server/csfmmph/session';

export const metadata: Metadata = { title: 'Championnats' };

const FAMILIES = [
  {
    id: 'principaux',
    label: 'Principaux',
    category: 'main',
    title: 'Championnats principaux',
    blurb: 'Les cinq ligues nationales, la Ligue des Champions et le barrage.',
  },
  {
    id: 'speciales',
    label: 'Spéciales',
    category: 'special',
    title: 'Compétitions spéciales',
    blurb: 'Coupes hors cycle, ouvertes à la demande par les ADM principaux.',
  },
  {
    id: 'monde',
    label: 'Monde',
    category: 'world',
    title: 'Compétitions du monde',
    blurb: 'Les sélections nationales : Coupe du Monde et Ligue des Nations.',
  },
] as const;

type FamilyId = (typeof FAMILIES)[number]['id'];

// Une saison « ouverte » est une saison encore pilotable (mêmes statuts que
// `OPEN_STATUSES` dans `server/csfmmph/specials.ts`). Tant qu'il n'y en a pas,
// une compétition hors cycle peut être ouverte par un ADM principal.
const OPEN_SEASON_STATUSES = ['draft', 'registration', 'scheduled', 'running', 'ready_to_close'];

function isFamily(value: string | undefined): value is FamilyId {
  return FAMILIES.some((family) => family.id === value);
}

export default async function ChampionshipsPage({
  searchParams,
}: {
  searchParams: Promise<{ famille?: string }>;
}) {
  const [{ famille }, session, championships, seasons] = await Promise.all([
    searchParams,
    getCsfSession(),
    listChampionships(),
    listSeasons(),
  ]);
  const active = FAMILIES.find((family) => family.id === (isFamily(famille) ? famille : 'principaux')) ?? FAMILIES[0];

  const byChampionship = new Map<string, typeof seasons>();
  for (const season of seasons) {
    const list = byChampionship.get(season.championship_id) ?? [];
    list.push(season);
    byChampionship.set(season.championship_id, list);
  }

  const grouped = championships.filter((championship) => (championship.category ?? 'main') === active.category);
  const counts = Object.fromEntries(
    FAMILIES.map((family) => [
      family.id,
      championships.filter((championship) => (championship.category ?? 'main') === family.category).length,
    ]),
  ) as Record<FamilyId, number>;

  const deckItems: CompetitionDeckItem[] = grouped.map((championship) => {
    const owned = byChampionship.get(championship.id) ?? [];
    const status = displayChampionshipStatus(championship, seasons);
    const canManage = session
      ? session.isPrincipal || session.championshipIds.includes(championship.id)
      : false;
    const openSeason = owned.find((season) => OPEN_SEASON_STATUSES.includes(season.status));
    const horsCycle = (championship.category ?? 'main') !== 'main';
    const admin: CompetitionDeckItem['admin'] = !canManage
      ? null
      : horsCycle && session?.isPrincipal && !openSeason
        ? { href: '/csfmmph/admin/specials', label: 'Ouvrir une édition' }
        : {
            href: `/csfmmph/admin/championships/${championship.id}${openSeason ? `?season=${openSeason.id}` : ''}`,
            label: 'Gérer',
          };
    return {
      id: championship.id,
      href: `/csfmmph/championships/${championship.slug}`,
      name: championship.name,
      shortName: competitionShortLabel(championship.name, championship.short_name),
      description: championship.description,
      logo: csfPublicUrl(CSF_BUCKETS.championshipLogos, championship.logo_path),
      accent: competitionAccent(championship),
      status,
      statusLabel: championshipStatusLabel(status),
      seasonCount: owned.length,
      participantCount: owned.reduce((max, season) => Math.max(max, season.participant_count ?? 0), 0),
      admin,
    };
  });

  return (
    <>
      <PageHero
        eyebrow="Institution sportive"
        title="Championnats permanents."
        description="Ligues nationales, Ligue des Champions, coupes hors cycle et sélections : chaque édition terminée rejoint les archives et reste consultable pour toujours."
        breadcrumbs={[{ label: 'Championnats' }]}
        actions={
          <>
            {session?.isStaff ? (
              <Link href="/csfmmph/admin/championships" className="csf-btn csf-btn--ghost">
                Administrer
              </Link>
            ) : null}
            <Link href={session ? '/csfmmph/competitions' : '/csfmmph/register'} className="csf-btn csf-btn--gold">
              {session ? 'Voir les inscriptions' : 'Créer mon profil'}
            </Link>
            <Link href="/csfmmph/trophies" className="csf-btn csf-btn--ghost">Palmarès</Link>
          </>
        }
      />

      <section className="csf-section" data-csf-tour="championships-list">
        <nav className="csf-tabs csf-cat-tabs" aria-label="Familles de compétitions">
          {FAMILIES.map((family) => (
            <Link
              key={family.id}
              href={`/csfmmph/championships?famille=${family.id}`}
              scroll={false}
              className={`csf-tab${family.id === active.id ? ' is-active' : ''}`}
              aria-current={family.id === active.id ? 'page' : undefined}
            >
              {family.label}
              <span className="csf-tab__count">{counts[family.id]}</span>
            </Link>
          ))}
        </nav>

        <div className="csf-cat-intro">
          <h2 className="csf-h3">{active.title}</h2>
          <p className="csf-small csf-muted">{active.blurb}</p>
        </div>

        {deckItems.length === 0 ? (
          <Empty
            title="Aucune compétition dans cette famille."
            action={
              <Link href="/csfmmph/championships" className="csf-btn csf-btn--gold csf-btn--sm">
                Voir les championnats
              </Link>
            }
          >
            Les compétitions sont créées par les ADM principaux.
          </Empty>
        ) : (
          <CompetitionDeck items={deckItems} />
        )}
      </section>
    </>
  );
}
