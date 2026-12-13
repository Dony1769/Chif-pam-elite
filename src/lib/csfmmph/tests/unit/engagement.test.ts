import {
  engagementMessage,
  engagementTitle,
  pickEngagement,
  type SeasonEngagement,
} from '@/server/csfmmph/eligibility';

const season = (
  id: string,
  label: string,
  start: string | null,
  end: string | null,
  name = 'CSFMMPH Ligue 1',
) => ({ id, label, start_date: start, end_date: end, csf_championships: { kind: 'league', tier: 1, name } });

const target = season('season-target', '2026', '2026-01-01', '2026-06-30');

describe('pickEngagement', () => {
  it('ne retourne rien sans engagement', () => {
    expect(pickEngagement(target, [])).toBeNull();
  });

  it('détecte une participation active sur une saison qui chevauche', () => {
    const engagement = pickEngagement(target, [
      { source: 'participation', status: 'active', season: season('s2', '2026', '2026-03-01', '2026-09-30', 'CSFMMPH La Liga') },
    ]);
    expect(engagement).toEqual({
      source: 'participation',
      status: 'active',
      seasonId: 's2',
      seasonLabel: '2026',
      championshipName: 'CSFMMPH La Liga',
    });
  });

  it('ignore une saison sans chevauchement', () => {
    expect(pickEngagement(target, [
      { source: 'participation', status: 'active', season: season('s3', '2027', '2027-01-01', '2027-06-30') },
    ])).toBeNull();
  });

  it('compare les libellés quand les dates manquent', () => {
    expect(pickEngagement(target, [
      { source: 'application', status: 'pending', season: season('s4', '2026', null, null) },
    ])?.seasonId).toBe('s4');
    expect(pickEngagement(target, [
      { source: 'application', status: 'pending', season: season('s5', '2027', null, null) },
    ])).toBeNull();
  });

  it('ignore la saison visée elle-même', () => {
    expect(pickEngagement(target, [
      { source: 'application', status: 'pending', season: target },
    ])).toBeNull();
  });

  it('ignore la Ligue des Champions et le barrage', () => {
    const champions = {
      id: 'cl',
      label: '2026',
      start_date: null,
      end_date: null,
      csf_championships: { kind: 'league', tier: null, name: 'CSFMMPH Ligue des Champions' },
    };
    const barrage = {
      id: 'barrage',
      label: '2026',
      start_date: null,
      end_date: null,
      csf_championships: { kind: 'league', tier: null, name: 'Barrage Ligue des Champions' },
    };
    expect(pickEngagement(target, [{ source: 'participation', status: 'active', season: champions }])).toBeNull();
    expect(pickEngagement(target, [{ source: 'participation', status: 'active', season: barrage }])).toBeNull();
  });

  it('privilégie la participation sur une candidature', () => {
    const engagement = pickEngagement(target, [
      { source: 'application', status: 'pending', season: season('s6', '2026', null, null) },
      { source: 'participation', status: 'active', season: season('s7', '2026', null, null) },
    ]);
    expect(engagement?.source).toBe('participation');
    expect(engagement?.seasonId).toBe('s7');
  });
});

describe('messages d’engagement', () => {
  const base: SeasonEngagement = {
    source: 'participation',
    status: 'active',
    seasonId: 's1',
    seasonLabel: '2026',
    championshipName: 'CSFMMPH Ligue 1',
  };

  it('nomme le championnat et la saison', () => {
    expect(engagementMessage(base)).toContain('CSFMMPH Ligue 1 (saison 2026)');
    expect(engagementMessage(base)).toContain('déjà engagé');
  });

  it('distingue la candidature acceptée', () => {
    const message = engagementMessage({ ...base, source: 'application', status: 'accepted' });
    expect(message).toContain('déjà acceptée');
  });

  it('distingue la candidature en attente', () => {
    const message = engagementMessage({ ...base, source: 'application', status: 'pending' });
    expect(message).toContain('candidature en attente');
    expect(message).toContain('retirez-la');
  });

  it('distingue la liste d’attente', () => {
    const message = engagementMessage({ ...base, source: 'application', status: 'waitlisted' });
    expect(message).toContain('liste d’attente');
  });

  it('donne un titre par situation', () => {
    expect(engagementTitle(base)).toBe('Déjà engagé cette saison');
    expect(engagementTitle({ ...base, source: 'application', status: 'accepted' })).toBe('Candidature déjà acceptée');
    expect(engagementTitle({ ...base, source: 'application', status: 'pending' })).toBe('Candidature déjà en cours');
  });
});
