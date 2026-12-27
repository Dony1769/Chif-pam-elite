export const PLAYER_CARD_SIZE = { width: 1080, height: 1350 };

export type PlayerCardStats = {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  goalsAgainst: number;
};

export type PlayerCardAward = {
  code: string;
  name: string;
  category: string;
  championship: string | null;
  season: string | null;
  detail: string | null;
  historic?: boolean;
  /** Plusieurs titres historiques peuvent être saisis en une ligne. */
  count?: number;
};

export type PlayerCardIdentity = {
  nickname: string;
  code: string;
  joinedAt: string | null;
  club: string | null;
  avatarUrl: string | null;
  clubLogoUrl: string | null;
};

export type PlayerCardAchievement = {
  code: string;
  label: string;
  competition: string;
  meta: string | null;
  count: number;
  icon: PlayerCardIcon;
};

export type PlayerCardIcon = 'cup' | 'boot' | 'ball' | 'shield' | 'star' | 'crown' | 'medal';

export type PlayerCardData = {
  identity: PlayerCardIdentity;
  headline: string;
  subtitle: string;
  seasonLabel: string;
  stats: PlayerCardStats & { winRate: number; titles: number; finals: number; distinctions: number };
  achievements: PlayerCardAchievement[];
};

const LABELS: Record<string, { label: string; icon: PlayerCardIcon }> = {
  champion: { label: 'CHAMPION', icon: 'cup' },
  top_scorer: { label: 'MEILLEUR BUTEUR', icon: 'boot' },
  best_attack: { label: 'MEILLEURE ATTAQUE', icon: 'ball' },
  best_defense: { label: 'MEILLEURE DÉFENSE', icon: 'shield' },
  golden_boot: { label: 'SOULIER D’OR', icon: 'boot' },
  best_defence_global: { label: 'MEILLEURE DÉFENSE CSFMMPH', icon: 'shield' },
  mvp: { label: 'MEILLEUR JOUEUR', icon: 'star' },
  revelation: { label: 'RÉVÉLATION', icon: 'star' },
  ballon_dor: { label: 'BALLON D’OR', icon: 'ball' },
  runner_up: { label: 'VICE-CHAMPION', icon: 'medal' },
  third_place: { label: 'TROISIÈME PLACE', icon: 'medal' },
  cup: { label: 'COUPE', icon: 'cup' },
};

const PRIORITY = [
  'ballon_dor',
  'golden_boot',
  'best_defence_global',
  'mvp',
  'top_scorer',
  'best_attack',
  'best_defense',
  'champion',
  'revelation',
  'cup',
  'runner_up',
  'third_place',
];

function priority(code: string) {
  const index = PRIORITY.indexOf(code);
  return index === -1 ? PRIORITY.length : index;
}

function clean(value: string | null | undefined) {
  return (value ?? '').trim();
}

function achievementKey(award: PlayerCardAward) {
  return [award.code, award.championship ?? '', award.season ?? ''].join('|');
}

/**
 * Regroupe les distinctions pour une carte courte : une ligne par compétition
 * et par édition, avec le nombre de répétitions. Les distinctions individuelles
 * passent avant les titres collectifs.
 */
export function playerCardAchievements(awards: PlayerCardAward[], limit = 6): PlayerCardAchievement[] {
  const grouped = new Map<string, PlayerCardAchievement>();
  for (const award of awards) {
    const meta = LABELS[award.code] ?? {
      label: clean(award.name).toUpperCase() || 'DISTINCTION',
      icon: 'star' as PlayerCardIcon,
    };
    const key = achievementKey(award);
    const existing = grouped.get(key);
    if (existing) {
      existing.count += award.count ?? 1;
      continue;
    }
    grouped.set(key, {
      code: award.code,
      label: meta.label,
      competition: clean(award.championship) || 'CSFMMPH',
      meta: clean(award.detail) || clean(award.season) || null,
      count: award.count ?? 1,
      icon: meta.icon,
    });
  }

  return [...grouped.values()]
    .sort((left, right) =>
      priority(left.code) - priority(right.code)
      || right.count - left.count
      || left.label.localeCompare(right.label, 'fr'))
    .slice(0, limit);
}

export function playerCardSeasonLabel(awards: PlayerCardAward[]): string {
  const season = awards.map((award) => clean(award.season)).find(Boolean);
  return season ?? 'Saison en cours';
}

export function buildPlayerCardData(input: {
  identity: PlayerCardIdentity;
  stats: PlayerCardStats;
  awards: PlayerCardAward[];
}): PlayerCardData {
  const stats = input.stats;
  const titles = input.awards
    .filter((award) => award.category === 'title')
    .reduce((total, award) => total + (award.count ?? 1), 0);
  const finals = input.awards
    .filter((award) => award.code === 'runner_up')
    .reduce((total, award) => total + (award.count ?? 1), 0);
  const distinctions = input.awards.reduce((total, award) => total + (award.count ?? 1), 0);
  const winRate = stats.played > 0 ? Math.round((stats.wins / stats.played) * 100) : 0;

  return {
    identity: {
      ...input.identity,
      club: clean(input.identity.club) || 'Sans club',
    },
    headline: titles > 0 ? 'LÉGENDE DE CSFMMPH' : 'PLAYER CSFMMPH',
    subtitle: titles > 0 ? 'Le talent, la passion, la victoire.' : 'Chaque match écrit son histoire.',
    seasonLabel: playerCardSeasonLabel(input.awards),
    stats: { ...stats, winRate, titles, finals, distinctions },
    achievements: playerCardAchievements(input.awards),
  };
}

export function playerCardPath(code: string, version?: number) {
  const query = new URLSearchParams({ code });
  if (version) query.set('v', String(version));
  return `/api/csfmmph/player-card?${query.toString()}`;
}

export function playerCardFilename(nickname: string) {
  const slug = nickname
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return `csfmmph-legende-${slug || 'player'}.png`;
}
