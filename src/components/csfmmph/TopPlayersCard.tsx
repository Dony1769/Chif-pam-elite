import { ImageResponse } from 'next/og';
import { CARD_PALETTE } from '@/lib/csfmmph/matchday-card';
import { TOP_PLAYERS_CARD_SIZE, type TopPlayersCardRow } from '@/lib/csfmmph/season-cards';
import { SITE_URL } from '@/lib/site';

const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '');

export type TopPlayersCardProps = {
  season: string;
  scope: string;
  rows: TopPlayersCardRow[];
};

const ROLE_LABEL: Record<TopPlayersCardRow['role'], string> = {
  GK: 'Gardien',
  DEF: 'Défenseur',
  MID: 'Milieu',
  ATT: 'Attaquant',
};

function clamp(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function Row({ row, accent }: { row: TopPlayersCardRow; accent: string }) {
  const podium = row.rank <= 3;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        height: 92,
        padding: '0 16px',
        borderRadius: 16,
        border: podium ? '1px solid rgba(216, 180, 90, 0.4)' : '1px solid rgba(150, 178, 216, 0.14)',
        background: podium ? 'linear-gradient(90deg, rgba(216, 180, 90, 0.16), rgba(8, 14, 26, 0.4))' : 'rgba(255, 255, 255, 0.022)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 52,
          height: 52,
          borderRadius: 14,
          background: podium ? accent : 'rgba(255, 255, 255, 0.06)',
          color: podium ? '#05080f' : '#9fb0c9',
          fontSize: 26,
          fontWeight: 900,
        }}
      >
        {row.rank}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 14, width: 300 }}>
        <div style={{ display: 'flex', fontSize: 25, fontWeight: 800, color: '#f4f7fc' }}>{clamp(row.name, 18)}</div>
        <div style={{ display: 'flex', marginTop: 2, fontSize: 16, color: '#93a3bd' }}>
          {clamp(row.club ?? 'Sans club', 18)} · {ROLE_LABEL[row.role]}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', marginLeft: 'auto' }}>
        <div style={{ display: 'flex', fontSize: 30, fontWeight: 900, color: podium ? '#f6e6b6' : '#dbe4f2' }}>
          {row.rating.toFixed(2)}
        </div>
        <div style={{ display: 'flex', fontSize: 14, color: '#7f90ae' }}>{row.matches} match(s)</div>
      </div>
    </div>
  );
}

function TopPlayersCard({ season, scope, rows }: TopPlayersCardProps) {
  const palette = CARD_PALETTE.gold;
  const half = Math.ceil(rows.length / 2);
  const columns = [rows.slice(0, half), rows.slice(half)];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        padding: '42px 42px 30px',
        background: 'linear-gradient(160deg, #060d1c 0%, #04070f 55%, #0a1424 100%)',
        color: '#f2f5fb',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 18, letterSpacing: 3, color: palette.accent, fontWeight: 800 }}>
            {clamp(scope.toUpperCase(), 60)}
          </div>
          <div style={{ display: 'flex', marginTop: 8, fontSize: 60, fontWeight: 900, letterSpacing: -1.4 }}>
            Les 20 meilleures notes
          </div>
          <div style={{ display: 'flex', marginTop: 6, fontSize: 22, color: '#9fb0c9' }}>
            {clamp(season, 44)} · classement établi sur les matchs validés
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 62, height: 62, borderRadius: 18, background: palette.accent, color: '#05080f', fontSize: 32, fontWeight: 900 }}>
            C
          </div>
          <div style={{ display: 'flex', marginTop: 8, fontSize: 18, letterSpacing: 3, color: '#8fa0ba', fontWeight: 800 }}>
            CSFMMPH
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', marginTop: 24, flex: 1 }}>
        {columns.map((column, index) => (
          <div
            key={index}
            style={{ display: 'flex', flexDirection: 'column', width: '50%', marginLeft: index === 0 ? 0 : 16 }}
          >
            {column.map((row, rowIndex) => (
              <div key={row.rank} style={{ display: 'flex', marginTop: rowIndex === 0 ? 0 : 8 }}>
                <Row row={row} accent={palette.accent} />
              </div>
            ))}
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 }}>
        <div style={{ display: 'flex', fontSize: 18, color: '#8496b0' }}>
          Notes cumulées : résultat, tirs, possession, passes, fautes, hors-jeu
        </div>
        <div style={{ display: 'flex', fontSize: 18, color: '#8496b0' }}>{SITE_HOST}/csfmmph</div>
      </div>
    </div>
  );
}

export function topPlayersCardResponse(props: TopPlayersCardProps) {
  return new ImageResponse(<TopPlayersCard {...props} />, TOP_PLAYERS_CARD_SIZE);
}
