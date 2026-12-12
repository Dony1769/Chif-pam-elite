import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHero } from '@/components/csfmmph/PageHero';
import { CompetitionDeck, type CompetitionDeckItem } from '@/components/csfmmph/premium/CompetitionDeck';
import { Empty } from '@/components/csfmmph/ui';
import { competitionAccent, competitionShortLabel } from '@/lib/csfmmph/identity';
import { CSF_BUCKETS, csfPublicUrl } from '@/lib/csfmmph/storage';
import { listChampionships, listSeasons } from '@/server/csfmmph/data';
import { getCsfSession } from '@/server/csfmmph/session';

export const metadata: Metadata = { title: 'Championnats' };

const STATUS_LABEL: Record<string, string> = {
  running: 'En cours',
  registration_open: 'Inscriptions ouvertes',
  completed: 'Clôturé',
  archived: 'Archivé',
  suspended: 'Suspendu',
  upcoming: 'À venir',
};

export default async function ChampionshipsPage() {
  const session = await getCsfSession();
  const [championships, seasons] = await Promise.all([listChampionships(), listSeasons()]);

  const byChampionship = new Map<string, typeof seasons>();
  for (const season of seasons) {
    const list = byChampionship.get(season.championship_id) ?? [];
    list.push(season);
    byChampionship.set(season.championship_id, list);
  }

  const deckItems: CompetitionDeckItem[] = championships.map((championship) => {
    const owned = byChampionship.get(championship.id) ?? [];
    return {
      id: championship.id,
      href: `/csfmmph/championships/${championship.slug}`,
      name: championship.name,
      shortName: competitionShortLabel(championship.name, championship.short_name),
      description: championship.description,
      logo: csfPublicUrl(CSF_BUCKETS.championshipLogos, championship.logo_path),
      accent: competitionAccent(championship),
      status: championship.status,
      statusLabel: STATUS_LABEL[championship.status] ?? 'Compétition officielle',
      seasonCount: owned.length,
      participantCount: owned.reduce((max, season) => Math.max(max, season.participant_count ?? 0), 0),
    };
  });

  return (
    <>
      <PageHero
        eyebrow="Institution sportive"
        title="Championnats permanents."
        description="Six compétitions, une seule institution. Chaque édition terminée rejoint les archives et reste consultable pour toujours."
        breadcrumbs={[{ label: 'Championnats' }]}
        actions={
          <>
            <Link href={session ? '/csfmmph/competitions' : '/csfmmph/register'} className="csf-btn csf-btn--gold">
              {session ? 'Voir les inscriptions' : 'Créer mon profil'}
            </Link>
            <Link href="/csfmmph/trophies" className="csf-btn csf-btn--ghost">Palmarès</Link>
          </>
        }
      />

      <section className="csf-section" data-csf-tour="championships-list">
        {championships.length === 0 ? (
          <Empty
            title="Les championnats officiels arrivent."
            action={
              <Link href={session ? '/csfmmph/competitions' : '/csfmmph/register'} className="csf-btn csf-btn--gold csf-btn--sm">
                {session ? 'Voir les inscriptions' : 'Créer mon profil'}
              </Link>
            }
          >
            Les championnats officiels seront créés par les ADM principaux.
          </Empty>
        ) : (
          <CompetitionDeck items={deckItems} />
        )}
      </section>
    </>
  );
}
