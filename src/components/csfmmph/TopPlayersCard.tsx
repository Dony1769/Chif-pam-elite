/* eslint-disable @next/next/no-img-element -- Satori rend son propre arbre : <Image /> n'y existe pas. */
import { ImageResponse } from 'next/og';
import { csfEmblemDataUri } from '@/components/csfmmph/emblem-markup';
import { TOP_PLAYERS_CARD_SIZE, type TopPlayersCardRow } from '@/lib/csfmmph/season-cards';
import { SITE_URL } from '@/lib/site';

const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '');

export type TopPlayersCardProps = {
  season: string;
  scope: string;
  rows: TopPlayersCardRow[];
};

const GOLD = '#e3c06a';
const GOLD_PALE = '#f6e7b8';
const GOLD_DEEP = '#bd9a48';
const PAPER = '#f6f2e6';

function clamp(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function pad2(rank: number) {
  return rank < 10 ? `0${rank}` : String(rank);
}

/** Marbre noir et or : veines obliques et nappes chaudes, jamais de dégradé radial. */
function Marble() {
  return (
    <div style={{ display: 'flex', position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'linear-gradient(155deg, #0d0a06 0%, #060504 48%, #100b06 100%)',
        }}
      />
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'linear-gradient(118deg, rgba(180, 138, 46, 0.22) 0%, rgba(180, 138, 46, 0) 34%, rgba(180, 138, 46, 0.12) 62%, rgba(180, 138, 46, 0) 88%)',
        }}
      />
      {Array.from({ length: 14 }, (_, index) => (
        <div
          key={`vein-${index}`}
          style={{
            display: 'flex',
            position: 'absolute',
            top: -260 + index * 118,
            left: -220,
            width: 1700,
            height: index % 4 === 0 ? 3 : index % 2 === 0 ? 2 : 1,
            background: 'linear-gradient(90deg, rgba(216, 180, 90, 0) 0%, rgba(226, 194, 116, 0.55) 28%, rgba(216, 180, 90, 0.12) 56%, rgba(216, 180, 90, 0) 100%)',
            transform: `rotate(${index % 2 === 0 ? -21 : -12}deg)`,
          }}
        />
      ))}
      {Array.from({ length: 7 }, (_, index) => (
        <div
          key={`crack-${index}`}
          style={{
            display: 'flex',
            position: 'absolute',
            top: 40 + index * 196,
            left: -260,
            width: 1500,
            height: 8,
            background: 'linear-gradient(90deg, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.55) 40%, rgba(0, 0, 0, 0) 100%)',
            transform: 'rotate(34deg)',
          }}
        />
      ))}
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'linear-gradient(180deg, rgba(0, 0, 0, 0.55) 0%, rgba(0, 0, 0, 0) 22%, rgba(0, 0, 0, 0) 74%, rgba(0, 0, 0, 0.62) 100%)',
        }}
      />
    </div>
  );
}

/** Le trophée : l'écusson posé dans un médaillon d'or. */
function Medallion() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 300 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 272,
          height: 272,
          borderRadius: 136,
          border: `3px solid ${GOLD}`,
          background: 'linear-gradient(150deg, rgba(226, 194, 116, 0.30), rgba(141, 111, 34, 0.16) 55%, rgba(10, 8, 5, 0.10))',
          boxShadow: '0 0 0 10px rgba(216, 180, 90, 0.10)',
        }}
      >
        <img src={csfEmblemDataUri(150)} alt="" width={150} height={168} />
      </div>
      <div style={{ display: 'flex', marginTop: 18, fontSize: 13, letterSpacing: 4, fontWeight: 900, color: GOLD_DEEP }}>
        DISTINCTION ANNUELLE
      </div>
    </div>
  );
}

const MOVE_UP = '#4cc98a';
const MOVE_DOWN = '#e2624f';

/** Flèche et nombre : le chiffre passe sous la flèche en montée, au-dessus en descente. */
function MoveMark({ row }: { row: TopPlayersCardRow }) {
  if (!row.moveTracked || row.move === 0) {
    return <div style={{ display: 'flex', width: 28, justifyContent: 'center', fontSize: 15, color: GOLD_DEEP }}>–</div>;
  }

  const up = row.move === null || row.move > 0;
  const arrow = (
    <div style={{ display: 'flex', fontSize: 15, lineHeight: 1, color: up ? MOVE_UP : MOVE_DOWN }}>
      {up ? '▲' : '▼'}
    </div>
  );
  const count = row.move === null ? null : (
    <div style={{ display: 'flex', fontSize: 11, lineHeight: 1, fontWeight: 900, color: up ? MOVE_UP : MOVE_DOWN }}>
      {Math.abs(row.move)}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 28, justifyContent: 'center' }}>
      {up ? <>{arrow}{count}</> : <>{count}{arrow}</>}
    </div>
  );
}

function Entry({ row }: { row: TopPlayersCardRow }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 82 }}>
      <div style={{ display: 'flex', alignItems: 'baseline' }}>
        <div style={{ display: 'flex', width: 34, fontSize: 15, fontWeight: 900, color: GOLD_DEEP }}>{pad2(row.rank)}</div>
        <div style={{ display: 'flex', fontSize: 25, fontWeight: 900, color: PAPER, letterSpacing: -0.2 }}>
          {clamp(row.name, 15).toUpperCase()}
        </div>
        <div style={{ display: 'flex', marginLeft: 'auto', marginRight: 10 }}>
          <MoveMark row={row} />
        </div>
        <div style={{ display: 'flex', fontSize: 19, fontWeight: 900, color: GOLD }}>
          {row.rating.toFixed(2)}
        </div>
      </div>
      <div style={{ display: 'flex', marginTop: 1, marginLeft: 34, fontSize: 13, letterSpacing: 1.6, fontWeight: 700, color: GOLD_DEEP }}>
        {clamp(row.club ?? 'SANS CLUB', 24).toUpperCase()}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
      <div style={{ display: 'flex', fontSize: 11, letterSpacing: 3, fontWeight: 800, color: GOLD_DEEP }}>{label}</div>
      <div style={{ display: 'flex', marginTop: 3, fontSize: 26, fontWeight: 900, color: GOLD_PALE }}>{value}</div>
    </div>
  );
}

function TopPlayersCard({ season, scope, rows }: TopPlayersCardProps) {
  const half = Math.ceil(rows.length / 2);
  const columns = [rows.slice(0, half), rows.slice(half)];
  const ratings = rows.map((row) => row.rating);
  const best = ratings.length > 0 ? Math.max(...ratings) : 0;
  const average = ratings.length > 0 ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length : 0;
  const spread = ratings.length > 0 ? best - Math.min(...ratings) : 0;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        width: '100%',
        height: '100%',
        padding: '44px 46px 30px',
        fontFamily: 'sans-serif',
        color: PAPER,
      }}
    >
      <Marble />

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ display: 'flex', fontSize: 15, letterSpacing: 7, fontWeight: 800, color: GOLD_DEEP }}>
          {clamp(scope.toUpperCase(), 44)}
        </div>
        <div style={{ display: 'flex', marginTop: 12, fontSize: 54, fontWeight: 900, letterSpacing: 2, color: GOLD }}>
          LES VINGT MEILLEURES NOTES
        </div>
        <div style={{ display: 'flex', marginTop: 6, fontSize: 17, letterSpacing: 6, fontWeight: 700, color: 'rgba(246, 231, 184, 0.62)' }}>
          {clamp(season, 32).toUpperCase()}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, marginTop: 10 }}>
        <Medallion />
        <div style={{ display: 'flex', flex: 1, marginLeft: 26 }}>
          {columns.map((column, index) => (
            <div
              key={index}
              style={{ display: 'flex', flexDirection: 'column', width: '50%', marginLeft: index === 0 ? 0 : 26 }}
            >
              {column.map((row) => <Entry key={row.rank} row={row} />)}
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', borderTop: '1px solid rgba(216, 180, 90, 0.28)', paddingTop: 14 }}>
        <Stat label="MEILLEURE NOTE" value={best.toFixed(2)} />
        <Stat label="MOYENNE DU TOP 20" value={average.toFixed(2)} />
        <Stat label="ÉCART" value={spread.toFixed(2)} />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 }}>
        <div style={{ display: 'flex', fontSize: 14, letterSpacing: 3, fontWeight: 800, color: GOLD_DEEP }}>CSFMMPH</div>
        <div style={{ display: 'flex', fontSize: 14, letterSpacing: 2, fontWeight: 700, color: 'rgba(246, 231, 184, 0.55)' }}>
          {SITE_HOST}/csfmmph
        </div>
      </div>
    </div>
  );
}

export function topPlayersCardResponse(props: TopPlayersCardProps) {
  return new ImageResponse(<TopPlayersCard {...props} />, TOP_PLAYERS_CARD_SIZE);
}
