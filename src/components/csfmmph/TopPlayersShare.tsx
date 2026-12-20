'use client';

import { ShareImage } from '@/components/csfmmph/championship/ShareImage';
import { topPlayersCardFilename, topPlayersCardPath } from '@/lib/csfmmph/season-cards';

/** Partage du classement des vingt meilleures notes en image. */
export function TopPlayersShare() {
  return (
    <ShareImage
      buttonLabel="Partager le top 20 en image"
      dialogTitle="Partager les 20 meilleures notes"
      subtitle="Cinq ligues et Ligue des Champions réunies · image prête à envoyer"
      hint="Les vingt meilleures moyennes de la saison, calculées sur les seuls matchs validés."
      filename={topPlayersCardFilename()}
      srcFor={(version) => topPlayersCardPath(version)}
      dataTour="top-players-share"
    />
  );
}
