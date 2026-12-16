export type GameAccent = 'amber' | 'rose' | 'blue' | 'emerald' | 'cyan' | 'violet' | 'orange' | 'fuchsia';
export type GameIcon =
  | 'zap'
  | 'layers'
  | 'target'
  | 'grid'
  | 'fingerprint'
  | 'brain'
  | 'lock'
  | 'dices'
  | 'swords'
  | 'users';

export type GameDef = {
  id: string;
  name: string;
  tagline: string;
  description: string;
  href: string;
  icon: GameIcon;
  accent: GameAccent;
  category: string;
  badge?: string;
  practice?: boolean;
  modes: string[];
  featured?: boolean;
};

export const GAME_CATALOG: GameDef[] = [
  {
    id: 'crash',
    name: 'Signal Growth',
    tagline: 'Lis la tendance, sors avant la chute.',
    description: 'Un multiplicateur qui grimpe en temps réel. Encaisse au bon moment : le serveur garde le point de rupture secret.',
    href: '/client/crash',
    icon: 'zap',
    accent: 'amber',
    category: 'Analyse',
    badge: 'Tendance',
    modes: ['Solo', 'Table'],
    featured: true,
  },
  {
    id: 'plinko',
    name: 'Nebula Drop',
    tagline: 'Une bille, seize portes, une seule trajectoire.',
    description: 'Un champ de gravité, seize rangées et un règlement serveur. Chaque bille est une trajectoire indépendante, plafonnée et vérifiée.',
    href: '/client/plinko',
    icon: 'target',
    accent: 'blue',
    category: 'Exploration',
    modes: ['Solo', 'Table'],
    featured: true,
  },
  {
    id: 'mines',
    name: 'Vault Grid',
    tagline: 'Chaque case ouvre ou referme le coffre.',
    description: 'Révélez les gemmes, évitez les mines et sécurisez le coffre avant que le temps ne se referme.',
    href: '/client/mines',
    icon: 'grid',
    accent: 'emerald',
    category: 'Stratégie',
    badge: 'Chaud',
    modes: ['Solo', 'Table'],
    featured: true,
  },
  {
    id: 'quiz',
    name: 'Pulse Quiz',
    tagline: 'Cinq questions, une seule trajectoire.',
    description: 'Questions calibrées, explications et multiplicateur progressif. Le savoir devient un avantage mesurable.',
    href: '/client/quiz',
    icon: 'brain',
    accent: 'violet',
    category: 'Savoir',
    badge: 'Populaire',
    modes: ['Solo', 'Défi', 'Table'],
    featured: true,
  },
  {
    id: 'biometric',
    name: 'Biometric Lab',
    tagline: 'Mémoire visuelle sous pression.',
    description: 'Reproduis des motifs de plus en plus complexes avant que le scanner ne se verrouille.',
    href: '/client/biometric-hack',
    icon: 'fingerprint',
    accent: 'cyan',
    category: 'Réflexes',
    badge: 'Nouveau',
    practice: true,
    modes: ['Solo', 'Défi', 'Table'],
  },
  {
    id: 'laser',
    name: 'Laser Vault',
    tagline: 'Précision, calcul, sang-froid.',
    description: 'Résous les séquences, garde le rythme et fais monter le multiplicateur du coffre.',
    href: '/client/laser-vault',
    icon: 'lock',
    accent: 'orange',
    category: 'Précision',
    practice: true,
    modes: ['Solo', 'Défi', 'Table'],
  },
  {
    id: 'squidglass',
    name: 'Glass Run',
    tagline: 'Un pas de plus, ou la vitre cède.',
    description: 'Traverse le pont de verre en mémorisant les appuis sûrs. Le serveur valide chaque pas.',
    href: '/client/squidglass',
    icon: 'layers',
    accent: 'rose',
    category: 'Agilité',
    modes: ['Solo', 'Table'],
  },
  {
    id: 'uno',
    name: 'UNO Live',
    tagline: 'Le salon de cartes de la communauté.',
    description: 'Parties multijoueurs, pot CP et stratégie de main. Rejoins une table ou ouvre la tienne.',
    href: '/client/uno',
    icon: 'dices',
    accent: 'fuchsia',
    category: 'Multijoueur',
    badge: 'Live',
    modes: ['2 à 6 joueurs'],
  },
];

export const ARENA_MODES = [
  {
    id: 'duel',
    title: 'Duel 1v1',
    description: 'Deux joueurs, dix questions, un seul vainqueur. Le plus rapide départage l’égalité.',
    icon: 'swords' as const,
    accent: 'amber' as const,
    players: 2,
  },
  {
    id: 'ffa3',
    title: 'Triangle 1v1v1',
    description: 'Trois joueurs, un classement individuel. La cagnotte récompense le podium.',
    icon: 'users' as const,
    accent: 'violet' as const,
    players: 3,
  },
  {
    id: 'team2v2',
    title: 'Duo 2v2',
    description: 'Deux équipes, des scores additionnés, une seule célébration.',
    icon: 'users' as const,
    accent: 'cyan' as const,
    players: 4,
  },
] as const;

export const QUICK_LINKS = [
  { href: '/client/arcade', label: 'Arcade', hint: 'Tous les jeux' },
  { href: '/client/arena', label: 'Arène', hint: 'Défier la communauté' },
  { href: '/client/leaderboard', label: 'Classements', hint: 'Les meilleurs players' },
  { href: '/client/sponsors', label: 'Sponsors', hint: 'Offres et missions' },
  { href: '/client/market', label: 'Marché', hint: 'CP et boutiques' },
  { href: '/client/finance', label: 'Portefeuille', hint: 'CP et HTG' },
] as const;

export function gameById(id: string): GameDef | undefined {
  return GAME_CATALOG.find((game) => game.id === id);
}
