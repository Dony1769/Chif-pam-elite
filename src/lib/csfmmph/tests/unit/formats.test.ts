import { DEFAULT_SETTINGS, validateFormatSettings } from '../../formats';

describe('validateFormatSettings', () => {
  it('accepte les formats par défaut', () => {
    for (const [kind, settings] of Object.entries(DEFAULT_SETTINGS)) {
      expect(validateFormatSettings(kind, settings)).toBeNull();
    }
  });

  it('refuse un barème négatif', () => {
    expect(validateFormatSettings('league_single', { points_win: -1, points_draw: 1, points_loss: 0 }))
      .not.toBeNull();
  });

  it('refuse un format inconnu', () => {
    expect(validateFormatSettings('double_elimination', {})).not.toBeNull();
  });

  it('refuse des groupes incohérents', () => {
    expect(validateFormatSettings('groups', { groups: 1, qualifiers_per_group: 2, points_win: 3, points_draw: 1, points_loss: 0 }))
      .not.toBeNull();
  });
});
