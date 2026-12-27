'use client';

import { ShareImage } from '@/components/csfmmph/championship/ShareImage';
import { playerCardFilename, playerCardPath } from '@/lib/csfmmph/player-card';

/** Ouvre la carte de légende rendue par `/api/csfmmph/player-card`. */
export function PlayerCardShare({ code, nickname }: { code: string; nickname: string }) {
  return (
    <ShareImage
      buttonLabel="Carte de légende"
      dialogTitle={`La carte de légende de ${nickname}`}
      subtitle="Ses titres, ses distinctions et ses chiffres · image prête à télécharger"
      hint="Le PNG est rendu par le serveur : net, identique sur tous les écrans, sans capture."
      filename={playerCardFilename(nickname)}
      srcFor={(version) => playerCardPath(code, version)}
      dataTour="player-card-share"
    />
  );
}
