import {
  SHARE_PANEL_GAP,
  SHARE_PANEL_MARGIN,
  SHARE_PANEL_WIDTH,
  csfAbsoluteUrl,
  csfShareMessage,
  sharePanelBox,
} from '../../share';

describe('CSFMMPH share links', () => {
  it('builds absolute URLs from public paths', () => {
    expect(csfAbsoluteUrl('/csfmmph/championships/ligue-1')).toBe(
      'https://www.chifpam.com/csfmmph/championships/ligue-1',
    );
  });

  it('normalizes paths without a leading slash', () => {
    expect(csfAbsoluteUrl('csfmmph/players/HUIKLOM')).toBe(
      'https://www.chifpam.com/csfmmph/players/HUIKLOM',
    );
  });

  it('formats a share message with the title and URL', () => {
    expect(csfShareMessage('CSFMMPH Ligue 1', 'https://example.test/csfmmph')).toContain(
      'CSFMMPH Ligue 1',
    );
    expect(csfShareMessage('CSFMMPH Ligue 1', 'https://example.test/csfmmph')).toContain(
      'https://example.test/csfmmph',
    );
  });
});

describe('sharePanelBox', () => {
  const viewport = { width: 1280, height: 900 };
  const trigger = (overrides: Partial<{ left: number; right: number; top: number; bottom: number }> = {}) => ({
    left: 900,
    right: 1020,
    top: 100,
    bottom: 132,
    ...overrides,
  });

  it('aligne le panneau sur le bord droit du bouton', () => {
    const box = sharePanelBox({ trigger: trigger(), viewport });
    expect(box.left).toBe(1020 - SHARE_PANEL_WIDTH);
    expect(box.top).toBe(132 + SHARE_PANEL_GAP);
    expect(box.width).toBe(SHARE_PANEL_WIDTH);
  });

  it('colle le panneau au bord droit sans déborder', () => {
    const box = sharePanelBox({ trigger: trigger({ left: 1200, right: 1270 }), viewport });
    expect(box.left).toBe(viewport.width - SHARE_PANEL_WIDTH - SHARE_PANEL_MARGIN);
  });

  it('colle le panneau au bord gauche pour un bouton près du bord', () => {
    const box = sharePanelBox({ trigger: trigger({ left: 8, right: 120 }), viewport });
    expect(box.left).toBe(SHARE_PANEL_MARGIN);
  });

  it('aligne sur le bord gauche du bouton quand align vaut left', () => {
    const box = sharePanelBox({ trigger: trigger({ left: 400, right: 520 }), viewport, align: 'left' });
    expect(box.left).toBe(400);
  });

  it('bascule au-dessus quand le bas de l’écran manque', () => {
    const box = sharePanelBox({ trigger: trigger({ top: 700, bottom: 732 }), viewport, height: 300 });
    expect(box.top).toBe(700 - SHARE_PANEL_GAP - 300);
  });

  it('reste dans l’écran quand rien ne tient ni dessous ni dessus', () => {
    const box = sharePanelBox({ trigger: trigger({ top: 40, bottom: 72 }), viewport, height: 880 });
    expect(box.top).toBe(SHARE_PANEL_MARGIN);
  });

  it('garde le panneau sous le bouton tant qu’il n’est pas mesuré', () => {
    const box = sharePanelBox({ trigger: trigger({ top: 700, bottom: 732 }), viewport });
    expect(box.top).toBe(732 + SHARE_PANEL_GAP);
  });

  it('devient une feuille pleine largeur sous 640 px', () => {
    const box = sharePanelBox({ trigger: trigger(), viewport: { width: 390, height: 844 }, height: 260 });
    expect(box).toEqual({ bottom: SHARE_PANEL_MARGIN, left: SHARE_PANEL_MARGIN, width: 366 });
    expect(box.top).toBeUndefined();
  });
});
