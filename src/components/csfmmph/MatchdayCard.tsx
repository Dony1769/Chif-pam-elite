import { ImageResponse } from 'next/og';
import {
  CARD_PALETTE,
  MATCHDAY_CARD_SIZE,
  matchdayCardDensity,
  matchdayCardSummary,
  type MatchdayCardRow,
} from '@/lib/csfmmph/matchday-card';
import type { CompetitionAccent } from '@/lib/csfmmph/identity';
import { SITE_URL } from '@/lib/site';

const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '');

export type MatchdayCardProps = {
  championship: string;
  season: string;
  title: string;
  accent: CompetitionAccent;
  rows: MatchdayCardRow[];
};

/** Tronque un nom trop long : Satori ne coupe pas les lignes tout seul. */
function clamp(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function summaryLine(rows: MatchdayCardRow[]) {
  const { played, live, pending, goals } = matchdayCardSummary(rows);
  const parts = [`${rows.length} match${rows.length > 1 ? 's' : ''}`];
  if (played > 0) parts.push(`${played} terminé${played > 1 ? 's' : ''}`);
  if (live > 0) parts.push(`${live} en cours`);
  if (pending > 0) parts.push(`${pending} à venir`);
  parts.push(`${goals} but${goals > 1 ? 's' : ''}`);
  return parts.join(' · ');
}

/** Écusson du participant ; les initiales remplacent un logo absent. */
function Crest({ src, name, size }: { src: string | null; name: string; size: number }) {
  if (!src) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: size,
          height: size,
          borderRadius: 999,
          border: '1px solid rgba(255, 255, 255, 0.14)',
          color: '#7f90ae',
          fontSize: Math.round(size / 3),
          fontWeight: 800,
        }}
      >
        {name.slice(0, 2).toUpperCase()}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      style={{
        width: size,
        height: size,
        borderRadius: 999,
        objectFit: 'contain',
        background: 'rgba(255, 255, 255, 0.05)',
      }}
    />
  );
}

function toneColor(tone: MatchdayCardRow['tone'], accent: string) {
  if (tone === 'live') return '#ffd166';
  if (tone === 'played') return '#9fb0cf';
  return accent;
}

export function MatchdayCard({ championship, season, title, accent, rows }: MatchdayCardProps) {
  const palette = CARD_PALETTE[accent];
  const density = matchdayCardDensity(rows.length);

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        padding: '62px 68px 54px',
        background: `linear-gradient(158deg, ${palette.glow} 0%, #0b1526 38%, #060a13 72%, #04070d 100%)`,
        color: '#eef2ff',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 21, fontWeight: 700, letterSpacing: 7, color: palette.accent }}>CSFMMPH</span>
          <span style={{ fontSize: 27, fontWeight: 700, color: '#c9d6ee', marginTop: 8 }}>{championship}</span>
        </div>
        <div
          style={{
            display: 'flex',
            padding: '10px 22px',
            borderRadius: 999,
            border: `1px solid ${palette.accent}`,
            color: palette.accent,
            fontSize: 19,
            fontWeight: 700,
          }}
        >
          {clamp(season, 34)}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 42 }}>
        <span style={{ fontSize: density.title, fontWeight: 900, lineHeight: 1.02, color: '#ffffff' }}>{clamp(title, 22)}</span>
        <span style={{ fontSize: 23, color: '#93a4c4', marginTop: 14 }}>{summaryLine(rows)}</span>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          // Les rencontres remplissent la carte ; au-delà de douze, la liste est
          // déjà dense et reste tassée en haut.
          justifyContent: rows.length > 12 ? 'flex-start' : 'space-between',
          marginTop: 34,
          marginBottom: 28,
          gap: density.listGap,
        }}
      >
        {rows.map((row) => (
          <div
            key={row.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              flexShrink: 0,
              padding: `${density.pad}px 22px`,
              borderRadius: density.radius,
              background: 'rgba(255, 255, 255, 0.045)',
              border: '1px solid rgba(255, 255, 255, 0.085)',
            }}
          >
            <div style={{ display: 'flex', marginRight: 14 }}>
              <Crest src={row.homeLogo} name={row.home} size={density.crest} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, alignItems: 'flex-end', textAlign: 'right' }}>
              <span style={{ fontSize: density.name, fontWeight: 700, color: row.homeWon ? '#ffffff' : '#d6e0f3' }}>{clamp(row.home, 16)}</span>
              {row.homeClub ? (
                <span style={{ fontSize: density.club, color: '#7f90ae', marginTop: 3 }}>{clamp(row.homeClub, 21)}</span>
              ) : null}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 152 }}>
              {row.homeScore === '–' && row.awayScore === '–' ? (
                <span style={{ fontSize: density.vs, fontWeight: 800, letterSpacing: 2.4, color: '#5f6f8d' }}>VS</span>
              ) : (
                <>
                  <span style={{ fontSize: density.score, fontWeight: 800, color: '#ffffff', width: 46, textAlign: 'right' }}>{row.homeScore}</span>
                  <span style={{ fontSize: Math.round(density.score * 0.67), color: '#5f6f8d', margin: '0 12px' }}>—</span>
                  <span style={{ fontSize: density.score, fontWeight: 800, color: '#ffffff', width: 46, textAlign: 'left' }}>{row.awayScore}</span>
                </>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, alignItems: 'flex-start' }}>
              <span style={{ fontSize: density.name, fontWeight: 700, color: row.awayWon ? '#ffffff' : '#d6e0f3' }}>{clamp(row.away, 16)}</span>
              {row.awayClub ? (
                <span style={{ fontSize: density.club, color: '#7f90ae', marginTop: 3 }}>{clamp(row.awayClub, 21)}</span>
              ) : null}
            </div>

            <div style={{ display: 'flex', marginLeft: 14 }}>
              <Crest src={row.awayLogo} name={row.away} size={density.crest} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', width: 146 }}>
              <span
                style={{
                  fontSize: density.status,
                  fontWeight: 700,
                  letterSpacing: 1.2,
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                  color: toneColor(row.tone, palette.accent),
                }}
              >
                {row.status}
              </span>
              {row.tone === 'pending' && row.kickoff ? (
                <span style={{ fontSize: density.status, color: '#6d7d9b', marginTop: 4, whiteSpace: 'nowrap' }}>{row.kickoff}</span>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          flexShrink: 0,
          marginTop: 'auto',
          paddingTop: 30,
          borderTop: '1px solid rgba(255, 255, 255, 0.1)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 22, fontWeight: 800, color: '#eef2ff' }}>{SITE_HOST}/csfmmph</span>
          <span style={{ fontSize: 18, color: '#7f90ae', marginTop: 7 }}>Classement, calendrier et statistiques officiels</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 58,
              height: 58,
              borderRadius: 16,
              background: palette.accent,
              color: '#05080f',
              fontSize: 30,
              fontWeight: 900,
            }}
          >
            C
          </div>
          <span style={{ marginLeft: 14, fontSize: 25, fontWeight: 900, letterSpacing: 2.4 }}>CSFMMPH</span>
        </div>
      </div>
    </div>
  );
}

export function matchdayCardResponse(props: MatchdayCardProps) {
  return new ImageResponse(<MatchdayCard {...props} />, MATCHDAY_CARD_SIZE);
}
