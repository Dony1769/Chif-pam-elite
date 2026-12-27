import {
  buildPlayerCardData,
  playerCardAchievements,
  playerCardFilename,
  playerCardPath,
  type PlayerCardAward,
} from '../../player-card';

const award = (overrides: Partial<PlayerCardAward> = {}): PlayerCardAward => ({
  code: 'champion',
  name: 'Champion',
  category: 'title',
  championship: 'Week-end Challenge',
  season: 'Week-end · Édition 1',
  detail: null,
  ...overrides,
});

const identity = {
  nickname: 'HUIKLOM',
  code: 'CSF-000002',
  joinedAt: '2026-01-01T00:00:00Z',
  club: 'Chelsea',
  avatarUrl: null,
  clubLogoUrl: null,
};

describe('carte de légende', () => {
  it('place les distinctions individuelles avant les titres collectifs', () => {
    const data = buildPlayerCardData({
      identity,
      stats: { played: 6, wins: 5, draws: 0, losses: 1, goals: 14, goalsAgainst: 4 },
      awards: [
        award({ code: 'champion', category: 'title' }),
        award({ code: 'top_scorer', category: 'top_scorer', detail: '14 buts' }),
        award({ code: 'best_attack', category: 'best_attack', detail: '14 buts' }),
        award({ code: 'golden_boot', category: 'top_scorer', championship: 'CSFMMPH', season: 'Édition 1', detail: '14 buts' }),
        award({ code: 'best_defence_global', category: 'best_defense', championship: 'CSFMMPH', season: 'Édition 1', detail: '0,67 but/match' }),
      ],
    });

    expect(data.headline).toBe('LÉGENDE DE CSFMMPH');
    expect(data.stats.titles).toBe(1);
    expect(data.stats.winRate).toBe(83);
    expect(data.achievements.map((entry) => entry.code)).toEqual([
      'golden_boot',
      'best_defence_global',
      'top_scorer',
      'best_attack',
      'champion',
    ]);
  });

  it('cumule les titres historiques et garde six lignes au maximum', () => {
    const achievements = playerCardAchievements([
      award({ code: 'champion', championship: 'Ligue 1', count: 3 }),
      award({ code: 'top_scorer', category: 'top_scorer', championship: 'Ligue 1' }),
      award({ code: 'best_attack', category: 'best_attack', championship: 'Ligue 1' }),
      award({ code: 'best_defense', category: 'best_defense', championship: 'Ligue 1' }),
      award({ code: 'golden_boot', category: 'top_scorer', championship: 'CSFMMPH' }),
      award({ code: 'best_defence_global', category: 'best_defense', championship: 'CSFMMPH' }),
      award({ code: 'mvp', category: 'mvp', championship: 'Ligue 1' }),
    ], 7);

    expect(achievements).toHaveLength(7);
    const titles = achievements.find((entry) => entry.code === 'champion');
    expect(titles?.count).toBe(3);
  });

  it('reste une carte de player quand aucun titre n’est présent', () => {
    const data = buildPlayerCardData({
      identity,
      stats: { played: 0, wins: 0, draws: 0, losses: 0, goals: 0, goalsAgainst: 0 },
      awards: [],
    });
    expect(data.headline).toBe('PLAYER CSFMMPH');
    expect(data.achievements).toHaveLength(0);
    expect(data.stats.winRate).toBe(0);
  });

  it('construit le chemin et le nom de fichier', () => {
    expect(playerCardPath('CSF-000002')).toBe('/api/csfmmph/player-card?code=CSF-000002');
    expect(playerCardPath('CSF-000002', 123)).toBe('/api/csfmmph/player-card?code=CSF-000002&v=123');
    expect(playerCardFilename('HUIKLOM')).toBe('csfmmph-legende-huiklom.png');
  });
});
