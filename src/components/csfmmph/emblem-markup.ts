/**
 * L'écusson CSFMMPH en SVG brut : la navigation le monte en React, les images
 * partagées l'embarquent en data URI (Satori ne sait pas rendre du JSX SVG).
 * Une seule source pour la marque.
 */
export function csfEmblemMarkup({
  width = 100,
  className = '',
  withText = true,
}: { width?: number; className?: string; withText?: boolean } = {}) {
  const height = Math.round(width * 1.12);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 100 112" class="${className}" role="img" aria-label="CSFMMPH">
  <defs>
    <linearGradient id="csf-face" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#13294b"/><stop offset="0.55" stop-color="#0a1730"/><stop offset="1" stop-color="#040b18"/>
    </linearGradient>
    <linearGradient id="csf-gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f6e7b4"/><stop offset="0.5" stop-color="#d4af37"/><stop offset="1" stop-color="#9c7a1c"/>
    </linearGradient>
    <linearGradient id="csf-shine" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.22"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <path d="M50 6 L91 18 L87 64 Q81 91 50 108 Q19 91 13 64 L9 18 Z" fill="#02060f" transform="translate(0 4)"/>
  <path d="M50 2 L93 15 L89 64 Q83 93 50 110 Q17 93 11 64 L7 15 Z" fill="url(#csf-gold)"/>
  <path d="M50 8 L86 19 L82.5 62 Q77 86 50 101 Q23 86 17.5 62 L14 19 Z" fill="url(#csf-face)"/>
  <path d="M50 8 L86 19 L50 49 Z" fill="url(#csf-shine)"/>
  <path d="M14 19 L50 49 L17.5 62 Z" fill="#000" opacity="0.18"/>
  <circle cx="50" cy="43" r="14" fill="#eef3fb"/>
  <path d="M50 34 L58 40 L55 49 L45 49 L42 40 Z" fill="#0a1730"/>
  <path d="M50 29 V34 M58 40 L64 37.5 M55 49 L59 55 M45 49 L41 55 M42 40 L36 37.5" stroke="#0a1730" stroke-width="1.8" stroke-linecap="round"/>
  ${withText ? `<text x="50" y="74" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="900" font-size="13" fill="url(#csf-gold)" letter-spacing="1.4">CSF</text>
  <text x="50" y="87" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="700" font-size="5.6" fill="#cfdcf3" letter-spacing="1.1">MMPH</text>` : ''}
</svg>`;
}

/**
 * Même écusson, prêt pour une balise `<img>` d'`ImageResponse`.
 * Satori n'embarque pas de police SVG : les lettrines sortent en carrés, on les
 * laisse donc au surtitre de la carte.
 */
export function csfEmblemDataUri(width = 100) {
  return `data:image/svg+xml;base64,${Buffer.from(csfEmblemMarkup({ width, withText: false })).toString('base64')}`;
}
