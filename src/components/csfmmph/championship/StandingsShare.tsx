'use client';

import {
  standingsCardFilename,
  standingsCardPath,
  type StandingsCardVariant,
} from '@/lib/csfmmph/standings-card';
import { ShareImage } from './ShareImage';

const VIEW_COPY: Record<StandingsCardVariant, { button: string; dialog: string; hint: string }> = {
  table: {
    button: 'Partager le classement en image',
    dialog: 'Partager le classement',
    hint: 'Le classement complet, établi uniquement sur les résultats validés. La hauteur s’adapte à l’effectif.',
  },
  groups: {
    button: 'Partager les groupes en image',
    dialog: 'Partager les groupes',
    hint: 'Les poules de la Ligue des Champions, qualifiés directs, repêchés et éliminés compris.',
  },
  bracket: {
    button: 'Partager le tableau final en image',
    dialog: 'Partager le tableau final',
    hint: 'Le tableau du premier tour à la finale, cumul des manches et tirs au but compris.',
  },
};

/** Partage du classement, des poules ou du tableau final en image (`/api/csfmmph/standings-card`). */
export function StandingsShare({
  slug,
  seasonId,
  seasonLabel,
  championship,
  view = 'table',
}: {
  slug: string;
  seasonId: string;
  seasonLabel?: string | null;
  championship: string;
  view?: StandingsCardVariant;
}) {
  const copy = VIEW_COPY[view];
  return (
    <ShareImage
      buttonLabel={copy.button}
      dialogTitle={copy.dialog}
      subtitle={`${championship}${seasonLabel ? ` · ${seasonLabel}` : ''} · image prête à envoyer`}
      hint={copy.hint}
      filename={standingsCardFilename({ slug, seasonLabel, view })}
      srcFor={(version) => standingsCardPath({ slug, seasonId, version, view })}
      dataTour="standings-share"
    />
  );
}
