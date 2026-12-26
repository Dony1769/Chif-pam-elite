import { participantsAddedSinceRender } from '../../participant-sync';

describe('synchronisation des participants', () => {
  it('détecte les joueurs ajoutés depuis le rendu de la page', () => {
    expect(participantsAddedSinceRender(['a', 'b', 'c'], ['a', 'b'])).toEqual(['c']);
  });

  it('ne signale rien quand la page est à jour', () => {
    expect(participantsAddedSinceRender(['a', 'b'], ['a', 'b'])).toEqual([]);
  });

  it('ignore les doublons et les joueurs retirés depuis le rendu', () => {
    expect(participantsAddedSinceRender(['a', 'a'], ['a', 'b'])).toEqual([]);
  });
});
