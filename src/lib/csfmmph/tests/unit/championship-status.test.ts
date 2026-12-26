import {
  activeSeasonOf,
  championshipStatusLabel,
  displayChampionshipStatus,
} from '../../championship-status';

const season = (
  championshipId: string,
  status: string,
  createdAt: string,
) => ({ championship_id: championshipId, status, created_at: createdAt });

describe('statut affiché d’un championnat', () => {
  it('fait primer la saison en inscriptions sur un championnat encore « upcoming »', () => {
    const championship = { id: 'c1', status: 'upcoming' as const };
    expect(displayChampionshipStatus(championship, [
      season('c1', 'registration', '2026-12-20T10:00:00Z'),
    ])).toBe('registration');
  });

  it('retient la saison ouverte la plus récente', () => {
    const championship = { id: 'c1', status: 'upcoming' as const };
    expect(activeSeasonOf('c1', [
      season('c1', 'running', '2026-12-01T10:00:00Z'),
      season('c1', 'registration', '2026-12-20T10:00:00Z'),
      season('c2', 'registration', '2026-12-25T10:00:00Z'),
    ])?.status).toBe('registration');
  });

  it('ignore une saison terminée et garde le statut du championnat', () => {
    const championship = { id: 'c1', status: 'upcoming' as const };
    expect(displayChampionshipStatus(championship, [
      season('c1', 'completed', '2026-12-20T10:00:00Z'),
    ])).toBe('upcoming');
  });

  it('traduit les statuts de saison pour les cartes publiques', () => {
    expect(championshipStatusLabel('registration')).toBe('Inscriptions');
    expect(championshipStatusLabel('registration_open')).toBe('Inscriptions ouvertes');
    expect(championshipStatusLabel('scheduled')).toBe('En attente');
  });
});
