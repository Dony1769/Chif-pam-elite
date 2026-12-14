import {
  trophyDesign,
  trophyGradientId,
  type TrophyChampionship,
  type TrophyVariant,
} from '@/lib/csfmmph/championship-trophies';

function shapes(variant: TrophyVariant, metal: string, ink: string) {
  switch (variant) {
    case 'champions':
      return (
        <>
          <path d="M24 11h16v12a8 8 0 0 1-16 0V11Z" fill={metal} />
          <path d="M24 13h-6a7 7 0 0 0 0 14h4" fill="none" stroke={metal} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M40 13h6a7 7 0 0 1 0 14h-4" fill="none" stroke={metal} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M32 31v10" stroke={metal} strokeWidth="3" strokeLinecap="round" />
          <rect x="23" y="40" width="18" height="4" rx="2" fill={metal} />
          <rect x="19" y="45" width="26" height="5" rx="2.5" fill={metal} />
        </>
      );
    case 'world':
      return (
        <>
          <circle cx="32" cy="23" r="13" fill={metal} />
          <path d="M19 23h26" stroke={ink} strokeWidth="1.5" opacity="0.45" />
          <path
            d="M32 10c4.6 4 7.2 8.4 7.2 13s-2.6 9-7.2 13c-4.6-4-7.2-8.4-7.2-13s2.6-9 7.2-13Z"
            fill="none"
            stroke={ink}
            strokeWidth="1.5"
            opacity="0.45"
          />
          <path d="M23 34.5c2.6 1.6 5.6 2.4 9 2.4s6.4-.8 9-2.4" stroke={ink} strokeWidth="1.4" opacity="0.35" fill="none" />
          <path d="M27 36.5h10l-1.6 4h-6.8l-1.6-4Z" fill={metal} />
          <path d="M32 40.5v7" stroke={metal} strokeWidth="3" strokeLinecap="round" />
          <rect x="21" y="46" width="22" height="5.5" rx="2.7" fill={metal} />
        </>
      );
    case 'shield':
      return (
        <>
          <path d="M32 9l16 6v13c0 11-7 18-16 23-9-5-16-12-16-23V15l16-6Z" fill={metal} />
          <path
            d="M32 16l10 3.8V28c0 7.4-4.4 12.2-10 15.6-5.6-3.4-10-8.2-10-15.6v-8.2L32 16Z"
            fill={ink}
            opacity="0.16"
          />
          <path
            d="M32 22.5l2.3 4.7 5.2.7-3.8 3.7.9 5.2-4.6-2.5-4.6 2.5.9-5.2-3.8-3.7 5.2-.7 2.3-4.7Z"
            fill="#fff"
            opacity="0.62"
          />
        </>
      );
    case 'bowl':
      return (
        <>
          <path d="M13 17h38c0 10.5-8.5 19-19 19S13 27.5 13 17Z" fill={metal} />
          <path d="M13 17h38" stroke={ink} strokeWidth="1.6" opacity="0.35" />
          <path d="M32 36v9" stroke={metal} strokeWidth="3" strokeLinecap="round" />
          <rect x="22" y="45" width="20" height="5" rx="2.5" fill={metal} />
        </>
      );
    case 'cup':
      return (
        <>
          <path d="M32 7l3.4 4.4h-6.8L32 7Z" fill={metal} />
          <rect x="21" y="11" width="22" height="4.5" rx="2.2" fill={metal} />
          <path d="M24 15.5h16v10.5a8 8 0 0 1-16 0V15.5Z" fill={metal} />
          <path d="M24 18h-4.5a5.5 5.5 0 0 0 0 11H23" fill="none" stroke={metal} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M40 18h4.5a5.5 5.5 0 0 1 0 11H41" fill="none" stroke={metal} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M32 34v10" stroke={metal} strokeWidth="3" strokeLinecap="round" />
          <rect x="22" y="44" width="20" height="5" rx="2.5" fill={metal} />
        </>
      );
    default:
      return (
        <>
          <path d="M32 9l14 5v13c0 10-6 16.5-14 20.5C24 43.5 18 37 18 27V14l14-5Z" fill={metal} />
          <path
            d="M32 17l2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L32 17Z"
            fill="#fff"
            opacity="0.66"
          />
        </>
      );
  }
}

export function ChampionshipTrophy({
  championship,
  size = 60,
  label,
}: {
  championship: TrophyChampionship;
  size?: number;
  label?: string;
}) {
  const design = trophyDesign(championship);
  const gradientId = trophyGradientId(championship);
  const metal = `url(#${gradientId})`;

  return (
    <span
      className={`csf-trophy-art csf-trophy-art--${design.variant}`}
      style={{
        ['--trophy-a' as string]: design.metal[0],
        ['--trophy-b' as string]: design.metal[1],
        ['--trophy-glow' as string]: design.glow,
      }}
    >
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        role="img"
        aria-label={label ?? `Trophée ${championship.name ?? ''}`.trim()}
        focusable="false"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0%" stopColor={design.metal[0]} />
            <stop offset="100%" stopColor={design.metal[1]} />
          </linearGradient>
        </defs>
        {shapes(design.variant, metal, design.metal[1])}
      </svg>
    </span>
  );
}
