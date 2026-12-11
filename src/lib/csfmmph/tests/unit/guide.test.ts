import { guideForPath } from '../../guide';

describe('guideForPath', () => {
  it('returns the dashboard onboarding guide', () => {
    const guide = guideForPath('/csfmmph/dashboard');
    expect(guide.label).toBe('Mon espace');
    expect(guide.steps.some((step) => step.selector === '[data-csf-tour="dashboard-participations"]')).toBe(true);
  });

  it('returns the admin cockpit guide', () => {
    const guide = guideForPath('/csfmmph/admin');
    expect(guide.label).toBe('Administration');
    expect(guide.steps[0].selector).toBe('[data-csf-tour="admin-quick"]');
  });

  it('returns a player-specific guide for public profiles', () => {
    const guide = guideForPath('/csfmmph/players/CSF-000003');
    expect(guide.label).toBe('Profil du player');
    expect(guide.steps.map((step) => step.selector)).toContain('#palmares');
  });

  it('always returns a fallback guide', () => {
    const guide = guideForPath('/csfmmph/unknown-page');
    expect(guide.steps.length).toBeGreaterThan(0);
    expect(guide.steps[0].selector).toBe('#csf-contenu h1');
  });
});
