import {
  matchdayCardFilename,
  matchdayCardPath,
  matchdayCardRows,
  matchdayCardSummary,
  matchdayCardTitle,
} from '../../matchday-card';
import type { ChampionshipMatch } from '../../championship-view';

function match(overrides: Partial<ChampionshipMatch>): ChampionshipMatch {
  return {
    id: 'm1',
    matchday: 3,
    roundLabel: 'Journée 3',
    stage: 'league',
    groupName: null,
    status: 'validated',
    scheduledAt: '2026-12-12T20:30:00.000Z',
    leg: 1,
    bracketSlot: null,
    home: { participationId: 'p1', name: 'HUIKLOM', nickname: 'HUIKLOM', code: 'CSF-000003', clubName: 'Violette AC', logoPath: null },
    away: { participationId: 'p2', name: 'IN_GOD_I_BELIEVE', nickname: 'IN_GOD_I_BELIEVE', code: 'CSF-000002', clubName: null, logoPath: null },
    homeScore: 3,
    awayScore: 1,
    homePenalties: null,
    awayPenalties: null,
    counted: true,
    ...overrides,
  };
}

describe('carte de journée', () => {
  it('donne une URL publique au logo du participant', () => {
    const previous = process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://projet.supabase.co';
    try {
      const [row] = matchdayCardRows([
        match({
          home: { participationId: 'p1', name: 'HUIKLOM', nickname: 'HUIKLOM', code: 'CSF-000003', clubName: null, logoPath: 'participations/p1/logo.png' },
          away: { participationId: 'p2', name: 'KING', nickname: 'KING', code: 'CSF-000009', clubName: null, logoPath: null },
        }),
      ]);
      expect(row.homeLogo).toBe('https://projet.supabase.co/storage/v1/object/public/csf-participation-logos/participations/p1/logo.png');
      expect(row.awayLogo).toBeNull();
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = previous;
    }
  });

  it('reprend les scores et désigne le vainqueur', () => {
    const [row] = matchdayCardRows([match({})]);
    expect(row).toMatchObject({
      home: 'HUIKLOM',
      away: 'IN_GOD_I_BELIEVE',
      homeClub: 'Violette AC',
      homeScore: '3',
      awayScore: '1',
      status: 'Terminé',
      tone: 'played',
      homeWon: true,
      awayWon: false,
    });
    expect(row.kickoff).toContain('déc');
  });

  it('affiche un score ouvert sans le confondre avec un résultat validé', () => {
    const [row] = matchdayCardRows([match({ status: 'live', homeScore: 1, awayScore: 0 })]);
    expect(row.status).toBe('En cours');
    expect(row.tone).toBe('live');
    expect(row.homeScore).toBe('1');
  });

  it('laisse un tiret quand le match n’a pas commencé', () => {
    const [row] = matchdayCardRows([match({ status: 'scheduled', homeScore: null, awayScore: null })]);
    expect(row.homeScore).toBe('–');
    expect(row.awayScore).toBe('–');
    expect(row.tone).toBe('pending');
    expect(row.homeWon).toBe(false);
  });

  it('résume la journée', () => {
    const rows = matchdayCardRows([
      match({ id: 'a' }),
      match({ id: 'b', status: 'live', homeScore: 2, awayScore: 2 }),
      match({ id: 'c', status: 'scheduled', homeScore: null, awayScore: null }),
    ]);
    expect(matchdayCardSummary(rows)).toEqual({ played: 1, live: 1, pending: 1, goals: 8 });
  });

  it('nomme la carte et son fichier', () => {
    expect(matchdayCardTitle(3, null)).toBe('Journée 3');
    expect(matchdayCardTitle(3, 'Journée 9 (retour)')).toBe('Journée 9 (retour)');
    expect(matchdayCardPath({ slug: 'csfmmph-bundesliga', seasonId: 's1', matchday: 3 })).toBe(
      '/api/csfmmph/matchday-card?slug=csfmmph-bundesliga&season=s1&matchday=3',
    );
    expect(matchdayCardFilename({ slug: 'csfmmph-bundesliga', matchday: 3 })).toBe('csfmmph-csfmmph-bundesliga-j3.png');
  });
});
