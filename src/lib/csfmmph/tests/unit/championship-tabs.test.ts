import { championshipTabs } from '../../championship-tabs';

const standingsLabel = (accent: string | null, hasGroupPhase = false) => (
  championshipTabs(accent, hasGroupPhase).find((tab) => tab.id === 'standings')?.label
);

describe('onglets d’un championnat', () => {
  it('garde « Classement » pour une compétition sans groupe', () => {
    expect(standingsLabel('gold')).toBe('Classement');
  });

  it('renomme l’onglet en « Groupes » dès qu’une phase de groupes existe', () => {
    expect(standingsLabel('gold', true)).toBe('Groupes');
    expect(standingsLabel('champions')).toBe('Groupes');
  });

  it('ajoute un onglet « Phase finale » seulement quand la compétition en a une', () => {
    const withKnockout = championshipTabs('premier', true, true);
    expect(withKnockout.some((tab) => tab.id === 'knockout')).toBe(true);
    expect(championshipTabs('premier', true).some((tab) => tab.id === 'knockout')).toBe(false);
    expect(championshipTabs('premier').some((tab) => tab.id === 'knockout')).toBe(false);
  });
});
