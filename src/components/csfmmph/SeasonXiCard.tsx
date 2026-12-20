import { ImageResponse } from 'next/og';
import { CARD_PALETTE } from '@/lib/csfmmph/matchday-card';
import {
  SEASON_XI_CARD_SIZE,
  xiCardFilled,
  type XiCardRow,
} from '@/lib/csfmmph/season-cards';
import { SITE_URL } from '@/lib/site';

const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '');

export type SeasonXiCardProps = {
  season: string;
  leagues: string[];
  rows: XiCardRow[];
};

const ROLE_LINE: Array<{ role: XiCardRow['role']; label: string }> = [
  { role: 'ATT', label: 'Attaque' },
  { role: 'MID', label: 'Milieu' },
  { role: 'DEF', label: 'Défense' },
  { role: 'GK', label: 'Gardien' },
];

const ROLE_SHORT: Record<XiCardRow['role'], string> = { GK: 'GB', DEF: 'DEF', MID: 'MIL', ATT: 'ATT' };

function clamp(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function Player({ row }: { row: XiCardRow }) {
  const empty = !row.name;
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        width: 210,
        padding: '10px 6px',
        borderRadius: 18,
        border: empty ? '1px dashed rgba(216, 180, 90, 0.24)' : '1px solid rgba(216, 180, 90, 0.42)',
        background: empty ? 'rgba(255, 255, 255, 0.02)' : 'linear-gradient(180deg, rgba(216, 180, 90, 0.16), rgba(6, 12, 24, 0.86))',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 62, height: 62, borderRadius: 999, border: '1px solid rgba(246, 230, 182, 0.5)', background: 'rgba(6, 12, 24, 0.7)', color: '#f6e6b6', fontSize: 26, fontWeight: 900 }}>
        {empty ? '—' : row.rating?.toFixed(1)}
      </div>
      <div style={{ display: 'flex', marginTop: 8, fontSize: 22, fontWeight: 800, color: empty ? '#5c6b85' : '#f4f7fc', textAlign: 'center' }}>
        {empty ? 'Poste libre' : clamp(row.name as string, 16)}
      </div>
      <div style={{ display: 'flex', marginTop: 3, fontSize: 15, color: '#93a3bd', textAlign: 'center' }}>
        {empty ? ROLE_SHORT[row.role] : clamp(row.club ?? ROLE_SHORT[row.role], 20)}
      </div>
    </div>
  );
}

function SeasonXiCard({ season, leagues, rows }: SeasonXiCardProps) {
  const palette = CARD_PALETTE.gold;
  const filled = xiCardFilled(rows);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        padding: '44px 46px 34px',
        background: 'linear-gradient(160deg, #060d1c 0%, #04070f 55%, #0a1424 100%)',
        color: '#f2f5fb',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 20, letterSpacing: 5, color: palette.accent, fontWeight: 800 }}>
            LES CINQ LIGUES RÉUNIES
          </div>
          <div style={{ display: 'flex', marginTop: 8, fontSize: 64, fontWeight: 900, letterSpacing: -1.5 }}>
            Onze de la saison
          </div>
          <div style={{ display: 'flex', marginTop: 6, fontSize: 22, color: '#9fb0c9' }}>
            {clamp(season, 44)} · 4-3-3 · {filled}/11
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 64, height: 64, borderRadius: 18, background: palette.accent, color: '#05080f', fontSize: 34, fontWeight: 900 }}>
            C
          </div>
          <div style={{ display: 'flex', marginTop: 8, fontSize: 18, letterSpacing: 3, color: '#8fa0ba', fontWeight: 800 }}>
            CSFMMPH
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-around',
          flex: 1,
          marginTop: 26,
          borderRadius: 26,
          border: '1px solid rgba(216, 180, 90, 0.28)',
          background: 'linear-gradient(180deg, rgba(216, 180, 90, 0.12), rgba(6, 12, 24, 0.55))',
          padding: '22px 18px',
        }}
      >
        {ROLE_LINE.map((line) => {
          const lineRows = rows.filter((row) => row.role === line.role);
          return (
            <div key={line.role} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{ display: 'flex', fontSize: 14, letterSpacing: 4, color: 'rgba(216, 180, 90, 0.66)', fontWeight: 800 }}>
                {line.label.toUpperCase()}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 8, width: '100%' }}>
                {lineRows.map((row, index) => (
                  <div key={row.slotId} style={{ display: 'flex', marginLeft: index === 0 ? 0 : 14 }}>
                    <Player row={row} />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 22 }}>
        <div style={{ display: 'flex', fontSize: 18, color: '#8496b0' }}>
          {leagues.length > 0 ? clamp(leagues.join(' · '), 74) : 'Championnats principaux'}
        </div>
        <div style={{ display: 'flex', fontSize: 18, color: '#8496b0' }}>{SITE_HOST}/csfmmph</div>
      </div>
    </div>
  );
}

export function seasonXiCardResponse(props: SeasonXiCardProps) {
  return new ImageResponse(<SeasonXiCard {...props} />, SEASON_XI_CARD_SIZE);
}
