import {
  addPick,
  ballotPoints,
  BALLOT_SIZE,
  FINAL_SCORE_FORMULA,
  finalScore,
  isBallotComplete,
  movePick,
  nextPickRank,
  nomineeStatLines,
  pickRankOf,
  playerValue,
  removePick,
} from '../../ballon-dor';

const SELF = 'self';

describe('bulletin du Ballon d’Or', () => {
  it('accepte trois favoris, jamais un quatrième', () => {
    let picks: string[] = [];
    for (const id of ['a', 'b', 'c', 'd']) picks = addPick(picks, id, SELF);
    expect(picks).toEqual(['a', 'b', 'c']);
    expect(isBallotComplete(picks)).toBe(true);
  });

  it('refuse le votant lui-même', () => {
    expect(addPick([], SELF, SELF)).toEqual([]);
    expect(addPick(['a'], SELF, SELF)).toEqual(['a']);
  });

  it('ne compte pas deux fois le même nommé', () => {
    expect(addPick(['a'], 'a', SELF)).toEqual(['a']);
  });

  it('attribue 5, 3 puis 1 point', () => {
    expect(ballotPoints(['a', 'b', 'c'])).toBe(9);
    expect(ballotPoints(['a', 'b'])).toBe(8);
    expect(ballotPoints([])).toBe(0);
  });

  it('réordonne et retire sans perdre les autres choix', () => {
    expect(movePick(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(movePick(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
    expect(movePick(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(removePick(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });

  it('garde trois favoris au maximum dans un bulletin complet', () => {
    expect(BALLOT_SIZE).toBe(3);
  });
});

describe('score final du Ballon d’Or', () => {
  it('donne 100 au meilleur vote, meilleure note et meilleure performance', () => {
    expect(finalScore({ votePoints: 9, bestVotePoints: 9, rating: 8, performance: 100, honours: 100 })).toBe(100);
  });

  it('pèse 35 % vote, 25 % notes, 30 % performances et 10 % palmarès', () => {
    const score = finalScore({ votePoints: 0, bestVotePoints: 9, rating: 6.5, performance: 15, honours: 0 });
    expect(score).toBeCloseTo(0.25 * 62.5 + 0.3 * 15, 5);
  });

  it('garde le vote devant la performance', () => {
    const voted = finalScore({ votePoints: 9, bestVotePoints: 9, rating: 4, performance: 0, honours: 0 });
    const complete = finalScore({ votePoints: 0, bestVotePoints: 9, rating: 4, performance: 100, honours: 0 });
    expect(voted).toBeCloseTo(35, 5);
    expect(complete).toBeCloseTo(30, 5);
    expect(FINAL_SCORE_FORMULA).toBe('35 % vote · 25 % notes · 30 % performances · 10 % palmarès');
  });

  it('borne les notes basses et hautes', () => {
    expect(finalScore({ votePoints: 0, bestVotePoints: 0, rating: 3, performance: -20, honours: -10 })).toBe(0);
    expect(finalScore({ votePoints: 0, bestVotePoints: 0, rating: 9, performance: 140, honours: 140 })).toBe(65);
  });

  it('compose la valeur de nomination avec la note, la performance et le palmarès', () => {
    expect(playerValue({ rating: 8, performance: 100, honours: 100 })).toBe(100);
    expect(playerValue({ rating: 6, performance: 0, honours: 0 })).toBeCloseTo(22.5, 5);
    expect(playerValue({ rating: 8, performance: 100, honours: 0 })).toBeGreaterThan(
      playerValue({ rating: 8, performance: 0, honours: 0 }),
    );
  });
});

describe('volet d’un nommé', () => {
  it('donne le rang occupé et la prochaine place libre', () => {
    expect(pickRankOf(['a', 'b'], 'b')).toBe(2);
    expect(pickRankOf(['a', 'b'], 'c')).toBe(0);
    expect(nextPickRank([])).toBe(1);
    expect(nextPickRank(['a', 'b'])).toBe(3);
    expect(nextPickRank(['a', 'b', 'c'])).toBeNull();
  });

  it('résume la saison en lignes lisibles', () => {
    const lines = nomineeStatLines({
      rating: 7.25,
      matches: 30,
      stats: {
        matches: 4,
        wins: 2,
        draws: 1,
        losses: 1,
        goalsFor: 9,
        goalsAgainst: 5,
        cleanSheets: 1,
        competitions: 2,
        shotsOnTarget: 4.5,
        possession: 58,
        passAccuracy: 81,
      },
    });
    const byKey = new Map(lines.map((line) => [line.key, line]));
    expect(byKey.get('note')?.value).toBe('7.25');
    expect(byKey.get('matches')?.value).toBe('4');
    expect(byKey.get('record')?.value).toBe('2V · 1N · 1D');
    expect(byKey.get('record')?.detail).toBe('50 % de victoires');
    expect(byKey.get('goals')?.value).toBe('9 / 5');
    expect(byKey.get('clean-sheets')?.detail).toBe('25 %');
    expect(byKey.get('shots')?.value).toBe('4.5/match');
    expect(byKey.get('possession')?.value).toBe('58 %');
  });

  it('affiche un tiret quand aucun relevé n’existe', () => {
    const lines = nomineeStatLines({
      rating: 6.4,
      matches: 12,
      stats: {
        matches: 12,
        wins: 6,
        draws: 3,
        losses: 3,
        goalsFor: 20,
        goalsAgainst: 14,
        cleanSheets: 3,
        competitions: 1,
        shotsOnTarget: null,
        possession: null,
        passAccuracy: null,
      },
    });
    const byKey = new Map(lines.map((line) => [line.key, line]));
    expect(byKey.get('shots')?.value).toBe('—');
    expect(byKey.get('possession')?.value).toBe('—');
    expect(byKey.get('passes')?.value).toBe('—');
  });

  it('retombe sur la nomination quand la saison n’est pas agrégée', () => {
    expect(nomineeStatLines({ rating: 6.8, matches: 9, stats: null })).toEqual([
      { key: 'note', label: 'Note de saison', value: '6.80' },
      { key: 'matches', label: 'Matchs', value: '9' },
    ]);
  });
});
