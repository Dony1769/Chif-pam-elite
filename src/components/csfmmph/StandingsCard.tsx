import { ImageResponse } from 'next/og';
import { CARD_PALETTE } from '@/lib/csfmmph/matchday-card';
import type { CompetitionAccent } from '@/lib/csfmmph/identity';
import {
  STANDINGS_CARD_WIDTH,
  STANDINGS_ROW_HEIGHT,
  standingsCardHeight,
  standingsCardSummary,
  standingsCardZoneLabel,
  type StandingsCardRow,
  type StandingsCardZone,
} from '@/lib/csfmmph/standings-card';
import { SITE_URL } from '@/lib/site';

const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '');

export type StandingsCardLegendEntry = { label: string; type: StandingsCardZone };

export type StandingsCardProps = {
  championship: string;
  season: string;
  accent: CompetitionAccent;
  rows: StandingsCardRow[];
  legend?: StandingsCardLegendEntry[];
};

const ZONE_COLORS: Record<Exclude<StandingsCardZone, null>, string> = {
  champion: '#d8b45a',
  direct: '#2fd6a5',
  playoff: '#59b6ff',
};

function clamp(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function summaryLine(rows: StandingsCardRow[]) {
  const { players, matchdays } = standingsCardSummary(rows);
  return `${players} player${players > 1 ? 's' : ''} · ${matchdays} journée${matchdays > 1 ? 's' : ''} jouée${matchdays > 1 ? 's' : ''}`;
}

const COLUMNS: Array<{ key: string; label: string; width: number }> = [
  { key: 'played', label: 'J', width: 46 },
  { key: 'wins', label: 'V', width: 46 },
  { key: 'draws', label: 'N', width: 46 },
  { key: 'losses', label: 'D', width: 46 },
  { key: 'goalsFor', label: 'BP', width: 52 },
  { key: 'goalsAgainst', label: 'BC', width: 52 },
  { key: 'diff', label: 'Diff', width: 70 },
];

function Crest({ src, name }: { src: string | null; name: string }) {
  if (!src) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 34,
          height: 34,
          borderRadius: 999,
          border: '1px solid rgba(255, 255, 255, 0.16)',
          color: '#7f90ae',
          fontSize: 11,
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
      width={34}
      height={34}
      style={{ width: 34, height: 34, borderRadius: 999, objectFit: 'contain' }}
    />
  );
}

export function StandingsCard({ championship, season, accent, rows, legend = [] }: StandingsCardProps) {
  const palette = CARD_PALETTE[accent];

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

      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 36 }}>
        <span style={{ fontSize: 78, fontWeight: 900, lineHeight: 1.04, color: '#ffffff' }}>Classement</span>
        <span style={{ fontSize: 23, color: '#93a4c4', marginTop: 12 }}>{summaryLine(rows)}</span>
      </div>

      {legend.length > 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', marginTop: 18, maxWidth: '100%' }}>
          {legend.map((entry) => (
            <div key={entry.label} style={{ display: 'flex', alignItems: 'center', marginRight: 24, marginBottom: 6 }}>
              <div
                style={{
                  display: 'flex',
                  width: 12,
                  height: 12,
                  borderRadius: 999,
                  marginRight: 8,
                  background: entry.type ? ZONE_COLORS[entry.type] : '#5f6f8d',
                }}
              />
              <span style={{ fontSize: 17, color: '#93a4c4' }}>{clamp(standingsCardZoneLabel(entry.label), 34)}</span>
            </div>
          ))}
        </div>
      ) : null}

      <div style={{ display: 'flex', alignItems: 'center', marginTop: 26, paddingBottom: 12, borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
        <span style={{ display: 'flex', width: 5 }} />
        <span style={{ display: 'flex', width: 40, fontSize: 15, fontWeight: 800, letterSpacing: 1.4, color: '#7f90ae' }}>#</span>
        <span style={{ display: 'flex', width: 32 }} />
        <span style={{ display: 'flex', flex: 1, fontSize: 15, fontWeight: 800, letterSpacing: 1.4, color: '#7f90ae' }}>PLAYER</span>
        {COLUMNS.map((column) => (
          <span
            key={column.key}
            style={{
              display: 'flex',
              width: column.width,
              justifyContent: 'flex-end',
              fontSize: 15,
              fontWeight: 800,
              letterSpacing: 1.2,
              color: '#7f90ae',
            }}
          >
            {column.label}
          </span>
        ))}
        <span
          style={{
            display: 'flex',
            width: 76,
            justifyContent: 'flex-end',
            fontSize: 15,
            fontWeight: 800,
            letterSpacing: 1.2,
            color: palette.accent,
          }}
        >
          PTS
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
        {rows.map((row, index) => (
          <div
            key={row.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              height: STANDINGS_ROW_HEIGHT,
              background: index % 2 === 0 ? 'rgba(255, 255, 255, 0.035)' : 'transparent',
            }}
          >
            <div
              style={{
                display: 'flex',
                width: 5,
                height: 34,
                borderRadius: 999,
                marginRight: 0,
                background: row.zone ? ZONE_COLORS[row.zone] : 'transparent',
              }}
            />
            <span
              style={{
                display: 'flex',
                width: 40,
                fontSize: 20,
                fontWeight: 800,
                color: row.zone === 'champion' ? ZONE_COLORS.champion : '#8ea0c0',
              }}
            >
              {row.position}
            </span>
            <div style={{ display: 'flex', width: 32, alignItems: 'center' }}>
              <Crest src={row.logo} name={row.name} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, marginLeft: 12 }}>
              <span style={{ fontSize: 24, fontWeight: 700, color: row.zone === 'champion' ? '#ffe9b0' : '#e7eefb' }}>
                {clamp(row.name, 22)}
              </span>
              {row.club ? <span style={{ fontSize: 14, color: '#7f90ae', marginTop: 2 }}>{clamp(row.club, 26)}</span> : null}
            </div>
            {COLUMNS.map((column) => (
              <span
                key={column.key}
                style={{
                  display: 'flex',
                  width: column.width,
                  justifyContent: 'flex-end',
                  fontSize: 19,
                  color: '#b9c7e0',
                }}
              >
                {column.key === 'diff' ? row.diff : String(row[column.key as keyof StandingsCardRow])}
              </span>
            ))}
            <span
              style={{
                display: 'flex',
                width: 76,
                justifyContent: 'flex-end',
                fontSize: 26,
                fontWeight: 900,
                color: '#ffffff',
              }}
            >
              {row.points}
            </span>
          </div>
        ))}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          marginTop: 24,
          paddingTop: 26,
          borderTop: '1px solid rgba(255, 255, 255, 0.1)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 22, fontWeight: 800, color: '#eef2ff' }}>{SITE_HOST}/csfmmph</span>
          <span style={{ fontSize: 18, color: '#7f90ae', marginTop: 7 }}>Classement officiel · résultats validés</span>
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

export function standingsCardResponse(props: StandingsCardProps) {
  return new ImageResponse(<StandingsCard {...props} />, {
    width: STANDINGS_CARD_WIDTH,
    height: standingsCardHeight(props.rows.length),
  });
}
