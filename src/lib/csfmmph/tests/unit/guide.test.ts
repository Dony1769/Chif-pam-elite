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

  it('explains club and logo management on a championship admin page', () => {
    const guide = guideForPath('/csfmmph/admin/championships/11111111-1111-1111-1111-111111111111');
    const selectors = guide.steps.map((step) => step.selector);
    expect(guide.label).toBe('Gestion du championnat');
    expect(selectors).toContain('[data-csf-tour="admin-participant-club"]');
    expect(selectors).toContain('[data-csf-tour="admin-participant-logo"]');
    expect(selectors).toContain('[data-csf-tour="admin-season-clubs"]');
  });

  it('explique les fiches du palmarès historique', () => {
    const guide = guideForPath('/csfmmph/admin/palmares');
    const selectors = guide.steps.map((step) => step.selector);
    expect(guide.label).toBe('Palmarès historique');
    expect(selectors).toEqual([
      '[data-csf-tour="legacy-honour-toolbar"]',
      '[data-csf-tour="legacy-honour-form"]',
      '[data-csf-tour="legacy-honour-list"]',
    ]);
  });

  it('explique le journal groupé par journée', () => {
    const guide = guideForPath('/csfmmph/admin/audit');
    expect(guide.steps.map((step) => step.selector)).toEqual([
      '[data-csf-tour="audit-table"]',
      '[data-csf-tour="audit-search"]',
    ]);
  });

  it('always returns a fallback guide', () => {
    const guide = guideForPath('/csfmmph/unknown-page');
    expect(guide.steps.length).toBeGreaterThan(0);
    expect(guide.steps[0].selector).toBe('#csf-contenu h1');
  });
});
