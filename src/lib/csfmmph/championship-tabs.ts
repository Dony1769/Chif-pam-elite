export const CHAMPIONSHIP_TABS = [
  { id: 'overview', label: 'Vue d’ensemble' },
  { id: 'standings', label: 'Classement' },
  { id: 'xi', label: 'Onze de la saison' },
  { id: 'matches', label: 'Matchs' },
  { id: 'stats', label: 'Statistiques' },
] as const;

export type TabId = (typeof CHAMPIONSHIP_TABS)[number]['id'];

export function isTabId(value: string | undefined): value is TabId {
  return CHAMPIONSHIP_TABS.some((tab) => tab.id === value);
}
