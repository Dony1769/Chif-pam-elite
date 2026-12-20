/* eslint-disable @next/next/no-img-element -- Satori rend son propre arbre : <Image /> n'y existe pas. */
import { ImageResponse } from 'next/og';
import { CARD_PALETTE } from '@/lib/csfmmph/matchday-card';
import { csfEmblemDataUri } from '@/components/csfmmph/emblem-markup';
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

/** Hauteur de chaque ligne, en pourcentage de la hauteur du terrain. */
const LINE_TOP: Record<XiCardRow['role'], string> = {
  ATT: '6%',
  MID: '27%',
  DEF: '58%',
  GK: '81%',
};

const LINES: Array<XiCardRow['role']> = ['ATT', 'MID', 'DEF', 'GK'];

const LINE_WHITE = 'rgba(255, 255, 255, 0.52)';
const GRASS_DARK = '#0b3d22';
const GRASS_LIGHT = '#0d4826';

function clamp(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function initials(name: string) {
  const parts = name.split(/[\s_-]+/).filter(Boolean);
  return (parts[0]?.[0] ?? '?').toUpperCase() + (parts[1]?.[0] ?? '').toUpperCase();
}

function Player({ row }: { row: XiCardRow }) {
  const empty = !row.name;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 196 }}>
      <div style={{ display: 'flex', position: 'relative' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 88,
            height: 88,
            borderRadius: 44,
            border: empty ? '2px dashed rgba(255, 255, 255, 0.45)' : '2px solid rgba(255, 255, 255, 0.82)',
            background: 'rgba(3, 9, 18, 0.66)',
            boxShadow: '0 10px 22px rgba(0, 0, 0, 0.45)',
          }}
        >
          {row.logoUrl ? (
            <img src={row.logoUrl} alt="" width={62} height={62} style={{ objectFit: 'contain' }} />
          ) : (
            <div style={{ display: 'flex', fontSize: empty ? 30 : 26, fontWeight: 900, color: empty ? 'rgba(255,255,255,0.55)' : '#f4f7fc' }}>
              {empty ? '—' : initials(row.name as string)}
            </div>
          )}
        </div>
        {row.rating !== null ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'absolute',
              top: -8,
              right: -8,
              width: 46,
              height: 32,
              borderRadius: 9,
              background: CARD_PALETTE.gold.accent,
              color: '#05080f',
              fontSize: 17,
              fontWeight: 900,
            }}
          >
            {row.rating.toFixed(1)}
          </div>
        ) : null}
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          marginTop: 9,
          padding: '5px 12px',
          borderRadius: 8,
          background: 'rgba(4, 10, 20, 0.88)',
          border: '1px solid rgba(255, 255, 255, 0.14)',
        }}
      >
        <div style={{ display: 'flex', fontSize: 19, fontWeight: 800, color: empty ? 'rgba(255,255,255,0.6)' : '#f7f9fd' }}>
          {empty ? 'Poste libre' : clamp(row.name as string, 16)}
        </div>
        <div style={{ display: 'flex', fontSize: 12, color: '#9fb0c9', marginTop: 1 }}>
          {empty ? row.label : clamp(row.club ?? 'Sans club', 20)}
        </div>
      </div>
    </div>
  );
}

/** Les lignes blanches du terrain, posées au-dessus du gazon. */
function PitchLines() {
  const box = (top: number | string, height: number, width: number, side: 'top' | 'bottom') => (
    <div
      key={`${side}-box-${width}`}
      style={{
        display: 'flex',
        position: 'absolute',
        // Satori casse sur une propriété de style laissée à `undefined` :
        // la clé doit exister ou ne pas être écrite du tout.
        ...(side === 'top' ? { top } : { bottom: top }),
        left: '50%',
        marginLeft: -width / 2,
        width,
        height,
        border: `3px solid ${LINE_WHITE}`,
      }}
    />
  );

  return (
    <div style={{ display: 'flex', position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          top: 20,
          left: 20,
          right: 20,
          bottom: 20,
          border: `3px solid ${LINE_WHITE}`,
        }}
      />
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          top: '50%',
          left: 20,
          right: 20,
          height: 3,
          background: LINE_WHITE,
        }}
      />
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: 168,
          height: 168,
          marginLeft: -84,
          marginTop: -84,
          borderRadius: 84,
          border: `3px solid ${LINE_WHITE}`,
        }}
      />
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: 10,
          height: 10,
          marginLeft: -5,
          marginTop: -5,
          borderRadius: 5,
          background: LINE_WHITE,
        }}
      />
      {box(20, 132, 520, 'top')}
      {box(20, 54, 240, 'top')}
      {box(20, 132, 520, 'bottom')}
      {box(20, 54, 240, 'bottom')}
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          top: 118,
          left: '50%',
          width: 9,
          height: 9,
          marginLeft: -4,
          borderRadius: 5,
          background: LINE_WHITE,
        }}
      />
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          bottom: 118,
          left: '50%',
          width: 9,
          height: 9,
          marginLeft: -4,
          borderRadius: 5,
          background: LINE_WHITE,
        }}
      />
    </div>
  );
}

function SeasonXiCard({ season, leagues, rows }: SeasonXiCardProps) {
  const palette = CARD_PALETTE.gold;
  const filled = xiCardFilled(rows);
  const best = rows.reduce<number | null>(
    (top, row) => (row.rating !== null && (top === null || row.rating > top) ? row.rating : top),
    null,
  );

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        background: 'linear-gradient(180deg, #040a15 0%, #071223 55%, #04080f 100%)',
        color: '#f4f7fc',
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', padding: '34px 44px 20px' }}>
        <img src={csfEmblemDataUri(92)} alt="" width={92} height={103} />
        <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 20 }}>
          <div style={{ display: 'flex', fontSize: 14, letterSpacing: 5, fontWeight: 800, color: palette.accent }}>
            CSFMMPH · LES CINQ LIGUES RÉUNIES
          </div>
          <div style={{ display: 'flex', marginTop: 6, fontSize: 54, fontWeight: 900, letterSpacing: -1.4 }}>
            Onze de la saison
          </div>
          <div style={{ display: 'flex', marginTop: 6, fontSize: 18, color: '#9fb0c9' }}>
            {clamp(season, 34)} · {filled}/{rows.length} joueurs
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', marginLeft: 'auto' }}>
          <div style={{ display: 'flex', fontSize: 40, fontWeight: 900, color: palette.accent, lineHeight: 1 }}>4-3-3</div>
          <div style={{ display: 'flex', marginTop: 6, fontSize: 12, letterSpacing: 3, fontWeight: 800, color: '#8496b0' }}>
            FORMATION
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          position: 'relative',
          flex: 1,
          margin: '0 34px',
          borderRadius: 16,
          border: '1px solid rgba(255, 255, 255, 0.12)',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          {Array.from({ length: 9 }, (_, index) => (
            <div
              key={index}
              style={{ display: 'flex', flex: 1, background: index % 2 === 0 ? GRASS_DARK : GRASS_LIGHT }}
            />
          ))}
        </div>
        <div
          style={{
            display: 'flex',
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.10) 0%, rgba(255, 255, 255, 0.02) 34%, rgba(0, 0, 0, 0.34) 100%)',
          }}
        />
        <PitchLines />

        {LINES.map((role) => {
          const line = rows.filter((row) => row.role === role);
          if (line.length === 0) return null;
          return (
            <div
              key={role}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                position: 'absolute',
                top: LINE_TOP[role],
                left: 34,
                right: 34,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-around', width: '100%' }}>
                {line.map((row) => <Player key={row.slotId} row={row} />)}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', padding: '18px 44px 24px' }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div style={{ display: 'flex', fontSize: 13, letterSpacing: 2, color: '#8fa0ba' }}>
            {clamp(leagues.join(' · '), 96)}
          </div>
          {best !== null ? (
            <div style={{ display: 'flex', marginLeft: 'auto', fontSize: 13, letterSpacing: 2, color: '#8fa0ba' }}>
              MEILLEURE NOTE {best.toFixed(1)}
            </div>
          ) : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
          <div style={{ display: 'flex', fontSize: 15, color: '#8496b0' }}>
            Notes des matchs validés · onze type des cinq championnats
          </div>
          <div style={{ display: 'flex', fontSize: 15, color: '#8496b0' }}>{SITE_HOST}/csfmmph</div>
        </div>
      </div>
    </div>
  );
}

export function seasonXiCardResponse(props: SeasonXiCardProps) {
  return new ImageResponse(<SeasonXiCard {...props} />, SEASON_XI_CARD_SIZE);
}
