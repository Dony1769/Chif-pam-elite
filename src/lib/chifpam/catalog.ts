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
  players: string;
  badge?: string;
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
    players: '1 248',
    badge: 'Tendance',
    modes: ['Solo', 'Tournoi'],
    featured: true,
  },
  {
    id: 'plinko',
    name: 'Plinko Matrix',
    tagline: 'Une bille, seize portes, un seul destin.',
    description: 'Trace cryptographique et règlement serveur. Chaque bille est un ticket indépendant, plafonné et vérifié.',
    href: '/client/plinko',
    icon: 'target',
    accent: 'blue',
    category: 'Exploration',
    players: '1 105',
    modes: ['Solo'],
    featured: true,
  },
  {
    id: 'mines',
    name: 'Mines Grid',
    tagline: 'Chaque case peut tout changer.',
    description: 'Révèle les gemmes, évite les mines et encaisse avant que la grille ne se referme.',
    href: '/client/mines',
    icon: 'grid',
    accent: 'emerald',
    category: 'Stratégie',
    players: '856',
    badge: 'Chaud',
    modes: ['Solo'],
    featured: true,
  },
  {
    id: 'quiz',
    name: 'Quiz Insights',
    tagline: 'La vitesse ne suffit pas, il faut savoir.',
    description: 'Questions calibrées, explications et multiplicateur progressif. Le savoir devient un avantage mesurable.',
    href: '/client/quiz',
    icon: 'brain',
    accent: 'violet',
    category: 'Savoir',
    players: '3 012',
    badge: 'Populaire',
    modes: ['Solo', 'Défi'],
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
    players: '652',
    badge: 'Nouveau',
    modes: ['Solo', 'Défi'],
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
    players: '2 094',
    modes: ['Solo', 'Défi'],
  },
  {
    id: 'squidglass',
    name: 'Squid Glass',
    tagline: 'Un pas de plus, ou la chute.',
    description: 'Traverse le pont de verre en mémorisant les appuis sûrs. Le serveur valide chaque pas.',
    href: '/client/squidglass',
    icon: 'layers',
    accent: 'rose',
    category: 'Agilité',
    players: '942',
    modes: ['Solo'],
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
    players: 'Live',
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
