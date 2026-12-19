/**
 * Relevés avancés d'un match, partagés par le dialogue de saisie et l'action
 * serveur.
 *
 * Ce module n'est **pas** un fichier `'use server'` : Next.js refuse qu'un tel
 * fichier exporte autre chose qu'une fonction asynchrone, et l'erreur ne surgit
 * qu'à l'appel — toutes les actions du fichier renvoient alors 500 sans
 * s'exécuter. Garder les constantes ici évite ce piège.
 */
export const STATS_KEYS = [
  'shots', 'shotsOnTarget', 'possession', 'passAccuracy', 'fouls', 'offsides',
] as const;

export type StatsKey = (typeof STATS_KEYS)[number];

/** Les six relevés d'un camp, dans l'ordre du formulaire. */
export const STATS_FIELDS: ReadonlyArray<{ key: StatsKey; label: string }> = [
  { key: 'shots', label: 'Tirs' },
  { key: 'shotsOnTarget', label: 'Tirs cadrés' },
  { key: 'possession', label: 'Possession' },
  { key: 'passAccuracy', label: 'Passes réussies' },
  { key: 'fouls', label: 'Fautes' },
  { key: 'offsides', label: 'Hors-jeu' },
];
