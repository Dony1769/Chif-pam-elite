import { notFound, redirect } from 'next/navigation';
import { getChampionshipById, getSeason } from '@/server/csfmmph/data';

export default async function SeasonRedirectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const season = await getSeason(id);
  if (!season) notFound();

  const championship = await getChampionshipById(season.championship_id);
  if (!championship) notFound();

  redirect(`/csfmmph/championships/${championship.slug}?season=${season.id}`);
}
