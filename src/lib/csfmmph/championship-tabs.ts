export const CHAMPIONSHIP_TABS = [
  { id: 'overview', label: 'Vue d’ensemble' },
  { id: 'standings', label: 'Classement' },
  { id: 'xi', label: 'Onze de la saison' },
  { id: 'matches', label: 'Matchs' },
  { id: 'stats', label: 'Statistiques' },
] as const;

export type TabId = (typeof CHAMPIONSHIP_TABS)[number]['id'];

/**
 * Une compétition à groupes se lit par poule : l'onglet de classement devient
 * « Groupes » et les cartes remplacent le tableau cumulé.
 */
export type ChampionshipTab = { id: TabId; label: string };

export function championshipTabs(
  accent: string | null | undefined,
  hasGroupPhase = false,
): ReadonlyArray<ChampionshipTab> {
  if (accent !== 'champions' && !hasGroupPhase) return CHAMPIONSHIP_TABS;
  return CHAMPIONSHIP_TABS.map((tab) => (tab.id === 'standings' ? { ...tab, label: 'Groupes' } : tab));
}

export function isTabId(value: string | undefined): value is TabId {
  return CHAMPIONSHIP_TABS.some((tab) => tab.id === value);
}
