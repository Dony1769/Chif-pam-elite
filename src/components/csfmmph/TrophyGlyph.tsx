import type { ReactNode } from 'react';
import { glyphForHonour, type TrophyGlyphName } from '@/lib/csfmmph/honours';

const PATHS: Record<TrophyGlyphName, ReactNode> = {
  boot: (
    <>
      <path d="M5 19h13.5a1.5 1.5 0 0 0 1.5-1.5V16l-1.2-.7-3.3-1.9V10a1 1 0 0 0-1-1H9.5L8 6H5.5A1.5 1.5 0 0 0 4 7.5v9A2.5 2.5 0 0 0 6.5 19Z" />
      <path d="M4 15.5h4.5M8.5 19v1.5M12.5 19v1.5M16.5 19v1.5" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.5 5 6v5.4c0 4 2.9 7.3 7 9.1 4.1-1.8 7-5.1 7-9.1V6l-7-2.5Z" />
      <path d="m9 12 2.1 2.1L15.5 9.7" />
    </>
  ),
  crown: (
    <>
      <path d="M4.5 17.5 4 8l4.2 3.2L12 5l3.8 6.2L20 8l-.5 9.5Z" />
      <path d="M5.5 20.5h13" />
    </>
  ),
  ball: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m12 7.5 3.2 2.3-1.2 3.7h-4L8.8 9.8 12 7.5Z" />
      <path d="M12 3.5v4M4 9.5l4.8.3M20 9.5l-4.8.3M6.3 18.2l3.7-4.7M17.7 18.2l-3.7-4.7" />
    </>
  ),
  star: (
    <path d="m12 3.5 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3.5Z" />
  ),
  cup: (
    <>
      <path d="M7 4h10v4.5a5 5 0 0 1-10 0V4Z" />
      <path d="M7 5.5H4.5V7A3.5 3.5 0 0 0 8 10.5M17 5.5h2.5V7A3.5 3.5 0 0 1 16 10.5" />
      <path d="M12 13.5V17M8.5 20.5h7M10 17h4" />
    </>
  ),
  medal: (
    <>
      <path d="m8 3 4 6 4-6" />
      <circle cx="12" cy="15" r="5.5" />
      <path d="m12 12.5.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3.9-1.8Z" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.3 3.6 8.5S14.4 18.1 12 20.5c-2.4-2.4-3.6-5.3-3.6-8.5S9.6 5.9 12 3.5Z" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4h8v4a4 4 0 0 1-8 0V4Z" />
      <path d="M8 5H5.5v1A3.5 3.5 0 0 0 9 9.5M16 5h2.5v1A3.5 3.5 0 0 1 15 9.5" />
      <path d="M12 12v4M9 20h6M10.5 16h3" />
    </>
  ),
};

/**
 * Icône d'une distinction. Le tracé est le même partout (palmarès, vitrine,
 * cérémonie, volet du Ballon d'Or) : une seule source pour le Soulier d'Or.
 */
export function TrophyGlyph({
  code,
  name,
  category,
  size = 16,
  title,
  className,
}: {
  code?: string | null;
  name?: string | null;
  category?: string | null;
  size?: number;
  title?: string;
  className?: string;
}) {
  const glyph = glyphForHonour({ code, name, category });
  return (
    <span
      className={`csf-glyph csf-glyph--${glyph}${className ? ` ${className}` : ''}`}
      title={title}
      aria-hidden={title ? undefined : true}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        {PATHS[glyph]}
      </svg>
    </span>
  );
}
