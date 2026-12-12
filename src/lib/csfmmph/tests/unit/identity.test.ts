import { competitionAccent, competitionShortLabel } from '@/lib/csfmmph/identity';

describe('competitionAccent', () => {
  it('reconnaît chaque compétition permanente', () => {
    expect(competitionAccent({ name: 'Ligue des Champions CSFMMPH' })).toBe('champions');
    expect(competitionAccent({ name: 'CSFMMPH Premier league' })).toBe('premier');
    expect(competitionAccent({ slug: 'csfmmph-la-liga' })).toBe('liga');
    expect(competitionAccent({ name: 'Serie A CSFMMPH' })).toBe('seriea');
    expect(competitionAccent({ name: 'CSFMMPH Bundesliga' })).toBe('bundesliga');
    expect(competitionAccent({ name: 'Ligue 1 CSFMMPH' })).toBe('ligue1');
  });

  it('retombe sur l’accent or', () => {
    expect(competitionAccent({ name: 'Coupe communautaire' })).toBe('gold');
    expect(competitionAccent({})).toBe('gold');
  });
});

describe('competitionShortLabel', () => {
  it('nettoie les libellés enregistrés', () => {
    expect(competitionShortLabel('CSFMMPH Bundesliga', 'LIGA - CSFMMPH')).toBe('LIGA');
    expect(competitionShortLabel('CSFMMPH Premier league', 'PL - CSFMMPH')).toBe('PL');
    expect(competitionShortLabel('Serie A CSFMMPH', 'SERIE A CSFMMPH')).toBe('SERIE A');
  });

  it('tronque les libellés trop longs et gère l’absence de short_name', () => {
    expect(competitionShortLabel('Ligue des Champions CSFMMPH', 'LIGUE DES CHAMPIONS CSFMMPH')).toBe('LIGUE DES CHAMPIO…');
    expect(competitionShortLabel('CSFMMPH Ligue 1', null)).toBe('Ligue 1');
  });
});
