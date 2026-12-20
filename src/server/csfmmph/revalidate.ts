import { revalidatePath } from 'next/cache';

/**
 * Un résultat validé (ou corrigé) change le classement des notes : les vues qui
 * l'affichent — et la carte partageable — doivent être régénérées à cet instant,
 * pas au prochain chargement.
 */
export function revalidateRankings() {
  revalidatePath('/csfmmph/ballon-dor');
  revalidatePath('/csfmmph/onze-de-la-saison');
  revalidatePath('/csfmmph');
  revalidatePath('/api/csfmmph/top-players-card');
  revalidatePath('/api/csfmmph/rating-moves');
}
