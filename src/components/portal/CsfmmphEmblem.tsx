/** Emblème CSFMMPH : écusson doré, couronne et ballon FC Mobile — identité « fédération esports Haïti ». */
export function CsfmmphEmblem({ size = 120, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size * 1.15} viewBox="0 0 100 115" className={className} role="img" aria-label="CSFMMPH">
      <defs>
        <linearGradient id="cfe-face" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1C2434" />
          <stop offset="0.55" stopColor="#0B111E" />
          <stop offset="1" stopColor="#060A14" />
        </linearGradient>
        <linearGradient id="cfe-rim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F5D97A" />
          <stop offset="1" stopColor="#B8860B" />
        </linearGradient>
      </defs>
      {/* Tranche (relief) */}
      <path d="M50 8 L90 20 L86 66 Q80 92 50 109 Q20 92 14 66 L10 20 Z" fill="#0A0602" transform="translate(0 4)" />
      {/* Contour or */}
      <path d="M50 4 L92 16 L88 64 Q82 92 50 110 Q18 92 12 64 L8 16 Z" fill="url(#cfe-rim)" />
      {/* Face sombre */}
      <path d="M50 10 L86 20.5 L82.5 63 Q77 87 50 103 Q23 87 17.5 63 L14 20.5 Z" fill="url(#cfe-face)" />
      {/* Facettes */}
      <path d="M50 10 L86 20.5 L50 52 Z" fill="#ffffff" opacity="0.06" />
      <path d="M14 20.5 L50 52 L17.5 63 Z" fill="#000" opacity="0.18" />
      {/* Couronne */}
      <path d="M36 30 L40 22 L46 28 L50 20 L54 28 L60 22 L64 30 Z" fill="#F5D97A" />
      <rect x="36" y="31" width="28" height="4" rx="1.5" fill="#D4AF37" />
      {/* Ballon stylisé */}
      <circle cx="50" cy="56" r="14" fill="#EEF2FF" />
      <path d="M50 47.5 L57.5 53 L54.6 61.5 L45.4 61.5 L42.5 53 Z" fill="#0B111E" />
      <path d="M50 42 V47.5 M57.5 53 L63.5 50.8 M54.6 61.5 L58.3 66.8 M45.4 61.5 L41.7 66.8 M42.5 53 L36.5 50.8" stroke="#0B111E" strokeWidth="1.8" strokeLinecap="round" />
      {/* Bandeau */}
      <text x="50" y="84" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="9" fill="#F5D97A" letterSpacing="1">CSFMMPH</text>
      <text x="50" y="95" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="5.4" fill="#C9D3E3" letterSpacing="1.4">FC MOBILE · HAITI</text>
    </svg>
  );
}
