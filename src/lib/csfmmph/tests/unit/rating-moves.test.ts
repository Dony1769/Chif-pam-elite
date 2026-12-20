import { computeRatingMoves, moveDirection, movesReady, rankMoves } from '../../rating-moves';
import type { ChampionshipMatch } from '../../championship-view';

function match(id: string, home: string, away: string, homeScore: number, awayScore: number, validatedAt: string): ChampionshipMatch {
  return {
    id,
    matchday: 1,
    roundLabel: null,
    stage: 'league',
    groupName: null,
    status: 'validated',
    scheduledAt: null,
    leg: 1,
    bracketSlot: null,
    home: { participationId: home, name: home, nickname: home, code: '', clubName: null, logoPath: null },
    away: { participationId: away, name: away, nickname: away, code: '', clubName: null, logoPath: null },
    homeScore,
    awayScore,
    homePenalties: null,
    awayPenalties: null,
    counted: true,
    validatedAt,
  };
}

describe('mouvements au classement', () => {
  it('mesure les places gagnées et perdues', () => {
    const moves = rankMoves(['a', 'b', 'c'], ['c', 'a', 'b']);
    expect(moves.get('a')).toEqual({ previousRank: 2, delta: 1 });
    expect(moves.get('b')).toEqual({ previousRank: 3, delta: 1 });
    expect(moves.get('c')).toEqual({ previousRank: 1, delta: -2 });
  });

  it('laisse le delta vide quand le player n’était pas classé', () => {
    const moves = rankMoves(['a', 'nouveau'], ['a', 'b']);
    expect(moves.get('nouveau')).toEqual({ previousRank: null, delta: null });
  });

  it('marque une place inchangée', () => {
    expect(rankMoves(['a'], ['a']).get('a')?.delta).toBe(0);
  });

  it('exige deux players pour parler de mouvement', () => {
    expect(movesReady(['a'])).toBe(false);
    expect(movesReady(['a', 'b'])).toBe(true);
  });

  it('traduit un delta en direction', () => {
    expect(moveDirection(3)).toBe('up');
    expect(moveDirection(-2)).toBe('down');
    expect(moveDirection(0)).toBe('flat');
    expect(moveDirection(null)).toBe('new');
  });
});

describe('référence des mouvements', () => {
  it('compare au classement d’avant le dernier résultat validé', () => {
    const matches = [
      match('m1', 'a', 'b', 3, 0, '2026-01-01T10:00:00Z'),
      match('m2', 'c', 'd', 3, 0, '2026-01-02T10:00:00Z'),
      match('m3', 'c', 'a', 3, 0, '2026-01-03T10:00:00Z'),
    ];
    const { ready, cutoff, moves } = computeRatingMoves(matches);
    expect(ready).toBe(true);
    expect(cutoff).toBe('2026-01-03T10:00:00Z');
    // La référence exclut le dernier résultat : `a` n'y a qu'un match, il y est donc classé.
    expect(moves.get('a')?.previousRank).not.toBeNull();
    expect(moves.has('a')).toBe(true);
  });

  it('remonte au dernier changement réel, pas au dernier match validé', () => {
    const matches = [
      match('m1', 'a', 'b', 6, 0, '2026-01-01T10:00:00Z'),
      match('m2', 'c', 'd', 6, 0, '2026-01-02T10:00:00Z'),
      match('m3', 'c', 'd', 0, 0, '2026-01-03T10:00:00Z'),
    ];
    const { ready, cutoff, moves } = computeRatingMoves(matches, 2);
    expect(ready).toBe(true);
    // Le match du 3 n'a pas bougé le top 2 : la référence reste le 2.
    expect(cutoff).toBe('2026-01-02T10:00:00Z');
    expect(moves.get('a')?.delta).toBe(0);
    expect(moves.get('c')?.delta).toBeNull();
  });

  it('ne mesure rien sans résultat validé', () => {
    const { ready, cutoff } = computeRatingMoves([]);
    expect(ready).toBe(false);
    expect(cutoff).toBeNull();
  });
});
