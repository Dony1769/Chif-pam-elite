import { SITE_URL } from '@/lib/site';

export function csfAbsoluteUrl(path: string): string {
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export function csfShareMessage(title: string, url: string): string {
  return `${title} — CSFMMPH\n${url}`;
}

export const SHARE_PANEL_WIDTH = 330;
export const SHARE_PANEL_GAP = 8;
export const SHARE_PANEL_MARGIN = 12;
/** En dessous, le panneau devient une feuille collée au bas de l'écran. */
export const SHARE_SHEET_BREAKPOINT = 640;

export type SharePanelBox = { top?: number; bottom?: number; left: number; width: number };

type SharePanelInput = {
  trigger: { left: number; right: number; top: number; bottom: number };
  viewport: { width: number; height: number };
  align?: 'left' | 'right';
  /** Hauteur mesurée du panneau ; 0 tant qu'il n'est pas rendu. */
  height?: number;
};

/**
 * Le panneau de partage vit dans un portail : sa position se calcule ici, jamais
 * depuis le flux du bouton, sinon un héros en `overflow: hidden` le rogne.
 */
export function sharePanelBox({ trigger, viewport, align = 'right', height = 0 }: SharePanelInput): SharePanelBox {
  const width = Math.min(SHARE_PANEL_WIDTH, viewport.width - SHARE_PANEL_MARGIN * 2);

  if (viewport.width < SHARE_SHEET_BREAKPOINT) {
    return { bottom: SHARE_PANEL_MARGIN, left: SHARE_PANEL_MARGIN, width: viewport.width - SHARE_PANEL_MARGIN * 2 };
  }

  const preferred = align === 'left' ? trigger.left : trigger.right - width;
  const left = Math.min(Math.max(SHARE_PANEL_MARGIN, preferred), viewport.width - width - SHARE_PANEL_MARGIN);
  const below = trigger.bottom + SHARE_PANEL_GAP;
  const overflows = height > 0 && below + height > viewport.height - SHARE_PANEL_MARGIN;

  return {
    top: overflows ? Math.max(SHARE_PANEL_MARGIN, trigger.top - SHARE_PANEL_GAP - height) : below,
    left,
    width,
  };
}
