import {
  addPick,
  ballotPoints,
  BALLOT_SIZE,
  finalScore,
  isBallotComplete,
  movePick,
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
    expect(finalScore({ votePoints: 9, bestVotePoints: 9, rating: 8, performance: 100 })).toBe(100);
  });

  it('pèse moitié vote, trente pour cent notes, vingt pour cent performances', () => {
    const score = finalScore({ votePoints: 0, bestVotePoints: 9, rating: 6.5, performance: 15 });
    expect(score).toBeCloseTo(0.3 * 62.5 + 0.2 * 15, 5);
  });

  it('borne les notes basses et hautes', () => {
    expect(finalScore({ votePoints: 0, bestVotePoints: 0, rating: 3, performance: -20 })).toBe(0);
    expect(finalScore({ votePoints: 0, bestVotePoints: 0, rating: 9, performance: 140 })).toBe(50);
  });
});
