'use client';

import { matchdayCardFilename, matchdayCardPath } from '@/lib/csfmmph/matchday-card';
import { ShareImage } from './ShareImage';

/**
 * Partage d'une journée en image : le PNG est rendu côté serveur
 * (`/api/csfmmph/matchday-card`), donc les scores du moment — matchs ouverts
 * compris — sortent tels quels, sans capture d'écran.
 */
export function MatchdayShare({
  slug,
  seasonId,
  matchday,
  label,
  championship,
}: {
  slug: string;
  seasonId: string;
  matchday: number;
  label: string;
  championship: string;
}) {
  return (
    <ShareImage
      buttonLabel={`Partager ${label} en image`}
      dialogTitle={`Partager ${label}`}
      subtitle={`${championship} · image prête à envoyer`}
      hint="L’image reprend les scores du moment : matchs ouverts, résultats validés ou rencontres à venir."
      filename={matchdayCardFilename({ slug, matchday })}
      srcFor={(version) => matchdayCardPath({ slug, seasonId, matchday, version })}
      dataTour="matchday-share"
    />
  );
}
