export const CHAMPIONSHIP_TABS = [
  { id: 'overview', label: 'Vue d’ensemble' },
  { id: 'standings', label: 'Classement' },
  { id: 'xi', label: 'Onze de la saison' },
  { id: 'matches', label: 'Matchs' },
  { id: 'stats', label: 'Statistiques' },
] as const;

const KNOCKOUT_TAB = { id: 'knockout', label: 'Phase finale' } as const;

export type TabId = (typeof CHAMPIONSHIP_TABS)[number]['id'] | (typeof KNOCKOUT_TAB)['id'];

/**
 * Une compétition à groupes se lit par poule : l'onglet de classement devient
 * « Groupes » et les cartes remplacent le tableau cumulé. Une compétition à
 * phase finale obtient son propre onglet, séparé des matchs de groupe.
 */
export type ChampionshipTab = { id: TabId; label: string };

export function championshipTabs(
  accent: string | null | undefined,
  hasGroupPhase = false,
  hasKnockout = false,
): ReadonlyArray<ChampionshipTab> {
  const tabs = CHAMPIONSHIP_TABS.map((tab) => (
    accent === 'champions' || hasGroupPhase
      ? (tab.id === 'standings' ? { ...tab, label: 'Groupes' } : tab)
      : tab
  ));
  return hasKnockout ? [...tabs, KNOCKOUT_TAB] : tabs;
}

export function isTabId(value: string | undefined): value is TabId {
  return value === KNOCKOUT_TAB.id || CHAMPIONSHIP_TABS.some((tab) => tab.id === value);
}
