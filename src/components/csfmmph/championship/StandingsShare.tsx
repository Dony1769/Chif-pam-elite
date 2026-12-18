'use client';

import { standingsCardFilename, standingsCardPath } from '@/lib/csfmmph/standings-card';
import { ShareImage } from './ShareImage';

/** Partage du classement complet en image, rendu par `/api/csfmmph/standings-card`. */
export function StandingsShare({
  slug,
  seasonId,
  seasonLabel,
  championship,
}: {
  slug: string;
  seasonId: string;
  seasonLabel?: string | null;
  championship: string;
}) {
  return (
    <ShareImage
      buttonLabel="Partager le classement en image"
      dialogTitle="Partager le classement"
      subtitle={`${championship}${seasonLabel ? ` · ${seasonLabel}` : ''} · image prête à envoyer`}
      hint="Le classement complet, établi uniquement sur les résultats validés. La hauteur s’adapte à l’effectif."
      filename={standingsCardFilename({ slug, seasonLabel })}
      srcFor={(version) => standingsCardPath({ slug, seasonId, version })}
      dataTour="standings-share"
    />
  );
}
