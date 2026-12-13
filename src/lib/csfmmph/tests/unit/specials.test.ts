import { validateFormatPlan } from '../../formats';
import {
  SPECIAL_DEFINITIONS, customCupPlan, formatSummary, groupMatchCount, knockoutRoundName,
  nationsLeaguePlan, newYearCupPlan, qualifiedSize, specialDefinition, supercupPlan,
  validateCustomCup, weekendChallengePlan, worldCupPlan,
} from '../../specials';

describe('plans par défaut', () => {
  it('Coupe du Monde : 8 groupes de 4, 16 qualifiés, match unique', () => {
    const plan = worldCupPlan();
    expect(validateFormatPlan(plan)).toBeNull();
    const group = plan.phases.find((phase) => phase.type === 'group');
    expect(group).toMatchObject({ groups: 8, qualifiers_per_group: 2, best_thirds: 0, double_round: false });
    expect(qualifiedSize(plan)).toBe(16);
    expect(knockoutRoundName(qualifiedSize(plan))).toBe('Huitièmes de finale');
  });

  it('Ligue des Nations : 6 groupes de 4 en aller-retour, 4 meilleurs troisièmes', () => {
    const plan = nationsLeaguePlan();
    expect(validateFormatPlan(plan)).toBeNull();
    const group = plan.phases.find((phase) => phase.type === 'group');
    expect(group).toMatchObject({ groups: 6, qualifiers_per_group: 2, best_thirds: 4, double_round: true });
    expect(qualifiedSize(plan)).toBe(16);
  });

  it('Supercoupe : 2 groupes de 3 puis demi-finales', () => {
    const plan = supercupPlan();
    expect(validateFormatPlan(plan)).toBeNull();
    expect(qualifiedSize(plan)).toBe(4);
    expect(groupMatchCount(6, 2, false)).toBe(6);
    expect(knockoutRoundName(4)).toBe('Demi-finales');
  });

  it('Nouvel An et Week-end restent personnalisables', () => {
    expect(specialDefinition('coupe-nouvel-an')?.customizable).toBe(true);
    expect(specialDefinition('week-end-challenge')?.customizable).toBe(true);
    expect(specialDefinition('supercoupe-csfmmph')?.automatic).toBe(true);
    expect(newYearCupPlan().phases.length).toBe(2);
    expect(weekendChallengePlan().phases.length).toBe(2);
  });

  it('chaque définition pointe vers un plan valide', () => {
    for (const definition of SPECIAL_DEFINITIONS) {
      expect(validateFormatPlan(definition.defaultPlan())).toBeNull();
    }
  });
});

describe('validateCustomCup', () => {
  const base = {
    teams: 8, groups: 2, qualifiersPerGroup: 2, bestThirds: 0,
    doubleRound: false, thirdPlace: false, knockout: true,
  };

  it('accepte un format cohérent', () => {
    expect(validateCustomCup(base)).toBeNull();
  });

  it('refuse des équipes non divisibles par les groupes', () => {
    expect(validateCustomCup({ ...base, teams: 7 })).toContain('divisible');
  });

  it('refuse un tableau qui n’est pas une puissance de 2', () => {
    expect(validateCustomCup({ ...base, teams: 12, groups: 4, qualifiersPerGroup: 1, bestThirds: 1 })).toContain('puissance de 2');
  });

  it('refuse un groupe trop petit pour les qualifiés', () => {
    expect(validateCustomCup({ ...base, teams: 4, groups: 2, qualifiersPerGroup: 2 })).toContain('moins nombreux');
  });

  it('accepte un format sans phase finale', () => {
    expect(validateCustomCup({ ...base, teams: 9, groups: 3, qualifiersPerGroup: 1, knockout: false })).toBeNull();
  });
});

describe('formatSummary', () => {
  it('résume groupes, qualifiés et tour final', () => {
    expect(formatSummary(worldCupPlan())).toContain('8 groupes');
    expect(formatSummary(worldCupPlan())).toContain('Huitièmes de finale');
    expect(formatSummary(supercupPlan())).toContain('2 groupes');
  });

  it('calcule le nombre de matchs de groupe', () => {
    expect(groupMatchCount(32, 8, false)).toBe(48);
    expect(groupMatchCount(24, 6, true)).toBe(72);
  });
});

describe('customCupPlan', () => {
  it('produit un plan sans tableau quand la phase finale est désactivée', () => {
    const plan = customCupPlan({
      groups: 2, qualifiersPerGroup: 2, bestThirds: 0, doubleRound: false, knockout: false,
    });
    expect(plan.phases).toHaveLength(1);
    expect((plan as unknown as { cycle_kind: string }).cycle_kind).toBe('groups');
    expect(qualifiedSize(plan)).toBe(0);
  });
});
