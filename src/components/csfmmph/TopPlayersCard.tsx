import { ImageResponse } from 'next/og';
import { CARD_PALETTE } from '@/lib/csfmmph/matchday-card';
import {
  TOP_PLAYERS_CARD_SIZE,
  ratingBarPercents,
  type TopPlayersCardRow,
} from '@/lib/csfmmph/season-cards';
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

const INK = '#f4f7fc';
const MUTED = '#93a3bd';
const FAINT = '#6f7f9b';
const GOLD = '#e8cf8a';

function clamp(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function pad2(rank: number) {
  return rank < 10 ? `0${rank}` : String(rank);
}

function SectionLabel({ children }: { children: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
      <div style={{ display: 'flex', fontSize: 13, letterSpacing: 4, fontWeight: 800, color: GOLD }}>
        {children}
      </div>
      <div style={{ display: 'flex', flex: 1, height: 1, marginLeft: 14, background: 'rgba(216, 180, 90, 0.28)' }} />
    </div>
  );
}

/** Une barre du peloton : la longueur traduit l'écart de note, pas la valeur brute. */
function Bar({ row, percent }: { row: TopPlayersCardRow; percent: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', height: 52 }}>
      <div style={{ display: 'flex', width: 44, fontSize: 19, fontWeight: 900, color: FAINT }}>{pad2(row.rank)}</div>
      <div style={{ display: 'flex', flexDirection: 'column', width: 292 }}>
        <div style={{ display: 'flex', fontSize: 22, fontWeight: 800, color: INK }}>{clamp(row.name, 18)}</div>
        <div style={{ display: 'flex', fontSize: 14, color: MUTED, marginTop: 1 }}>
          {clamp(row.club ?? 'Sans club', 22)} · {ROLE_LABEL[row.role]}
        </div>
      </div>
      <div
        style={{
          display: 'flex',
          flex: 1,
          height: 14,
          marginLeft: 14,
          borderRadius: 7,
          background: 'rgba(255, 255, 255, 0.055)',
        }}
      >
        <div
          style={{
            display: 'flex',
            width: `${percent}%`,
            height: 14,
            borderRadius: 7,
            background: `linear-gradient(90deg, rgba(216, 180, 90, 0.30), ${GOLD})`,
          }}
        />
      </div>
      <div style={{ display: 'flex', width: 78, justifyContent: 'flex-end', fontSize: 23, fontWeight: 900, color: GOLD }}>
        {row.rating.toFixed(2)}
      </div>
    </div>
  );
}

/** Les places 11 à 20 : un registre serré, lisible d'un coup d'œil. */
function MiniRow({ row }: { row: TopPlayersCardRow }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        height: 46,
        borderBottom: '1px solid rgba(150, 178, 216, 0.10)',
      }}
    >
      <div style={{ display: 'flex', width: 34, fontSize: 15, fontWeight: 900, color: FAINT }}>{pad2(row.rank)}</div>
      <div style={{ display: 'flex', width: 236, fontSize: 18, fontWeight: 800, color: INK }}>
        {clamp(row.name, 16)}
      </div>
      <div style={{ display: 'flex', flex: 1, fontSize: 13, color: MUTED }}>{clamp(row.club ?? 'Sans club', 20)}</div>
      <div style={{ display: 'flex', width: 54, justifyContent: 'flex-end', fontSize: 18, fontWeight: 900, color: '#dbe4f2' }}>
        {row.rating.toFixed(2)}
      </div>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
      <div style={{ display: 'flex', fontSize: 12, letterSpacing: 2.6, fontWeight: 800, color: FAINT }}>{label}</div>
      <div style={{ display: 'flex', marginTop: 4, fontSize: 30, fontWeight: 900, color: INK }}>{value}</div>
    </div>
  );
}

function TopPlayersCard({ season, scope, rows }: TopPlayersCardProps) {
  const palette = CARD_PALETTE.gold;
  const leader = rows[0];
  const chase = rows.slice(1, 10);
  const tail = rows.slice(10, 20);
  const percents = ratingBarPercents(chase);
  const tailColumns = [tail.slice(0, 5), tail.slice(5, 10)];
  const ratings = rows.map((row) => row.rating);
  const average = ratings.length > 0 ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length : 0;
  const spread = ratings.length > 0 ? Math.max(...ratings) - Math.min(...ratings) : 0;

  return (
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        padding: 22,
        background: 'linear-gradient(165deg, #071022 0%, #04070f 58%, #0b1626 100%)',
        fontFamily: 'sans-serif',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          border: '1px solid rgba(216, 180, 90, 0.22)',
          borderRadius: 26,
          padding: '34px 38px 26px',
          background: 'linear-gradient(180deg, rgba(216, 180, 90, 0.055), rgba(6, 12, 24, 0) 42%)',
          color: INK,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 15, letterSpacing: 4, color: palette.accent, fontWeight: 800 }}>
              {clamp(scope.toUpperCase(), 46)}
            </div>
            <div style={{ display: 'flex', marginTop: 10, fontSize: 58, fontWeight: 900, letterSpacing: -1.6 }}>
              Les vingt meilleures notes
            </div>
            <div style={{ display: 'flex', marginTop: 8, fontSize: 19, color: MUTED }}>
              {clamp(season, 40)} · moyenne des matchs validés
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 56,
                height: 56,
                borderRadius: 16,
                background: palette.accent,
                color: '#05080f',
                fontSize: 28,
                fontWeight: 900,
              }}
            >
              C
            </div>
            <div style={{ display: 'flex', marginTop: 7, fontSize: 13, letterSpacing: 3, color: MUTED, fontWeight: 800 }}>
              CSFMMPH
            </div>
          </div>
        </div>

        {leader ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              marginTop: 20,
              padding: '20px 24px',
              borderRadius: 22,
              border: '1px solid rgba(216, 180, 90, 0.45)',
              background: 'linear-gradient(100deg, rgba(216, 180, 90, 0.24), rgba(9, 16, 30, 0.55) 62%)',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                width: 112,
                height: 112,
                borderRadius: 20,
                background: palette.accent,
                color: '#05080f',
              }}
            >
              <div style={{ display: 'flex', fontSize: 13, letterSpacing: 2, fontWeight: 900 }}>N°1</div>
              <div style={{ display: 'flex', fontSize: 46, fontWeight: 900, lineHeight: 1.05 }}>01</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, marginLeft: 24 }}>
              <div style={{ display: 'flex', fontSize: 13, letterSpacing: 3.4, fontWeight: 800, color: GOLD }}>
                MEILLEURE NOTE DE LA SAISON
              </div>
              <div style={{ display: 'flex', marginTop: 6, fontSize: 44, fontWeight: 900, letterSpacing: -1 }}>
                {clamp(leader.name, 20)}
              </div>
              <div style={{ display: 'flex', marginTop: 4, fontSize: 18, color: MUTED }}>
                {clamp(leader.club ?? 'Sans club', 26)} · {ROLE_LABEL[leader.role]} · {leader.matches} match(s)
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
              <div style={{ display: 'flex', fontSize: 70, fontWeight: 900, lineHeight: 1, color: '#f8edcd' }}>
                {leader.rating.toFixed(2)}
              </div>
              <div style={{ display: 'flex', marginTop: 4, fontSize: 12, letterSpacing: 3, fontWeight: 800, color: MUTED }}>
                NOTE MOYENNE
              </div>
            </div>
          </div>
        ) : null}

        {chase.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 22 }}>
            <SectionLabel>LE PELOTON · 02 → 10</SectionLabel>
            {chase.map((row, index) => (
              <Bar key={row.rank} row={row} percent={percents[index]} />
            ))}
          </div>
        ) : null}

        {tail.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 18 }}>
            <SectionLabel>LA SUITE · 11 → 20</SectionLabel>
            <div style={{ display: 'flex' }}>
              {tailColumns.map((column, index) => (
                <div
                  key={index}
                  style={{ display: 'flex', flexDirection: 'column', width: '50%', marginLeft: index === 0 ? 0 : 22 }}
                >
                  {column.map((row) => <MiniRow key={row.rank} row={row} />)}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div
          style={{
            display: 'flex',
            marginTop: 'auto',
            paddingTop: 16,
            borderTop: '1px solid rgba(216, 180, 90, 0.22)',
          }}
        >
          <Kpi label="MEILLEURE NOTE" value={leader ? leader.rating.toFixed(2) : '—'} />
          <Kpi label="MOYENNE DU TOP 20" value={average.toFixed(2)} />
          <Kpi label="ÉCART" value={spread.toFixed(2)} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
          <div style={{ display: 'flex', fontSize: 15, color: FAINT }}>
            Résultat, tirs, possession, passes, fautes, hors-jeu
          </div>
          <div style={{ display: 'flex', fontSize: 15, color: FAINT }}>{SITE_HOST}/csfmmph</div>
        </div>
      </div>
    </div>
  );
}

export function topPlayersCardResponse(props: TopPlayersCardProps) {
  return new ImageResponse(<TopPlayersCard {...props} />, TOP_PLAYERS_CARD_SIZE);
}
