'use client';

import { ShareImage } from '@/components/csfmmph/championship/ShareImage';
import { seasonXiCardFilename, seasonXiCardPath } from '@/lib/csfmmph/season-cards';

/** Partage du onze de la saison en image, rendu par `/api/csfmmph/season-xi-card`. */
export function SeasonXiShare({ season }: { season?: string | null }) {
  return (
    <ShareImage
      buttonLabel="Partager le onze en image"
      dialogTitle="Partager le onze de la saison"
      subtitle="Tous les matchs officiels · image prête à envoyer"
      hint="Un seul 4-3-3, établi sur les notes des matchs validés. Les postes non pourvus restent visibles."
      filename={seasonXiCardFilename(season)}
      srcFor={(version) => seasonXiCardPath(version)}
      dataTour="season-xi-share"
    />
  );
}
