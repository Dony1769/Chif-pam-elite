/* eslint-disable @next/next/no-img-element -- Satori rend son propre arbre : <Image /> n'y existe pas. */
import { ImageResponse } from 'next/og';
import { csfEmblemDataUri } from '@/components/csfmmph/emblem-markup';
import {
  SEASON_XI_CARD_SIZE,
  roleCode,
  xiCardFilled,
  type XiCardRow,
} from '@/lib/csfmmph/season-cards';
import { SITE_URL } from '@/lib/site';

const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '');

export type SeasonXiCardProps = {
  season: string;
  rows: XiCardRow[];
  bench: XiCardRow[];
};

const LINES: Array<XiCardRow['role']> = ['ATT', 'MID', 'DEF', 'GK'];

/** Hauteur de chaque ligne, en pourcentage de la hauteur du terrain. */
const LINE_TOP: Record<XiCardRow['role'], string> = {
  ATT: '7%',
  MID: '28%',
  DEF: '59%',
  GK: '82%',
};

const INK = '#1d1303';
const GOLD_LIGHT = '#f8ecc4';
const GOLD = '#e0bf63';
const LINE = 'rgba(48, 32, 4, 0.58)';

function clamp(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value;
}

function initials(name: string) {
  const parts = name.split(/[\s_-]+/).filter(Boolean);
  return (parts[0]?.[0] ?? '?').toUpperCase() + (parts[1]?.[0] ?? '').toUpperCase();
}

/** La matière d'abord : rayures obliques et veinures, posées au-dessus du fond. */
function Texture() {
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
          background: 'linear-gradient(150deg, #fae487 0%, #f2d463 38%, #e3c148 70%, #d2ab33 100%)',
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
          background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0.16) 26%, rgba(255, 255, 255, 0) 52%)',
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
          background: 'linear-gradient(315deg, rgba(112, 78, 12, 0.40) 0%, rgba(112, 78, 12, 0.10) 32%, rgba(112, 78, 12, 0) 60%)',
        }}
      />
      {Array.from({ length: 26 }, (_, index) => (
        <div
          key={`light-${index}`}
          style={{
            display: 'flex',
            position: 'absolute',
            top: -240 + index * 62,
            left: -200,
            width: 1600,
            height: index % 4 === 0 ? 7 : index % 2 === 0 ? 4 : 2,
            background: index % 2 === 0 ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.07)',
            transform: 'rotate(-15deg)',
          }}
        />
      ))}
      {Array.from({ length: 13 }, (_, index) => (
        <div
          key={`dark-${index}`}
          style={{
            display: 'flex',
            position: 'absolute',
            top: -160 + index * 124,
            left: -200,
            width: 1600,
            height: index % 3 === 0 ? 5 : 2,
            background: 'rgba(96, 66, 10, 0.16)',
            transform: 'rotate(-15deg)',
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
          background: 'linear-gradient(180deg, rgba(86, 58, 8, 0) 62%, rgba(86, 58, 8, 0.26) 100%)',
        }}
      />
    </div>
  );
}

function Player({ row, drop = 0 }: { row: XiCardRow; drop?: number }) {
  const empty = !row.name;
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        width: 200,
        ...(drop ? { marginTop: drop } : {}),
      }}
    >
      <div style={{ display: 'flex', position: 'relative' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 96,
            height: 96,
            borderRadius: 48,
            border: empty ? `3px dashed rgba(58, 40, 6, 0.45)` : `3px solid ${INK}`,
            background: empty ? 'rgba(255, 255, 255, 0.18)' : GOLD_LIGHT,
            boxShadow: '0 10px 18px rgba(52, 34, 4, 0.35)',
          }}
        >
          {row.logoUrl ? (
            <img src={row.logoUrl} alt="" width={66} height={66} style={{ objectFit: 'contain' }} />
          ) : (
            <div style={{ display: 'flex', fontSize: empty ? 34 : 28, fontWeight: 900, color: 'rgba(29, 19, 3, 0.55)' }}>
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
              top: -6,
              right: -12,
              width: 50,
              height: 30,
              borderRadius: 6,
              background: INK,
              color: GOLD,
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
          alignItems: 'center',
          marginTop: 8,
          height: 36,
          padding: '0 10px 0 0',
          borderRadius: 5,
          background: 'rgba(24, 16, 3, 0.94)',
          border: '1px solid rgba(29, 19, 3, 0.6)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: 36,
            padding: '0 9px',
            background: GOLD_LIGHT,
            color: INK,
            fontSize: 14,
            fontWeight: 900,
            letterSpacing: 1,
          }}
        >
          {empty ? '—' : roleCode(row.label)}
        </div>
        <div
          style={{
            display: 'flex',
            marginLeft: 9,
            fontSize: 19,
            fontWeight: 900,
            color: empty ? 'rgba(248, 236, 196, 0.6)' : '#ffffff',
            letterSpacing: 0.4,
          }}
        >
          {empty ? 'Libre' : clamp(row.name as string, 14).toUpperCase()}
        </div>
      </div>
      <div style={{ display: 'flex', marginTop: 4, fontSize: 12, color: 'rgba(40, 27, 4, 0.72)', fontWeight: 700 }}>
        {empty ? row.label : clamp(row.club ?? 'Sans club', 22)}
      </div>
    </div>
  );
}

function PitchLines() {
  const box = (height: number, width: number, side: 'top' | 'bottom') => (
    <div
      key={`${side}-${width}`}
      style={{
        display: 'flex',
        position: 'absolute',
        ...(side === 'top' ? { top: 22 } : { bottom: 22 }),
        left: '50%',
        marginLeft: -width / 2,
        width,
        height,
        border: `3px solid ${LINE}`,
      }}
    />
  );

  return (
    <div style={{ display: 'flex', position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <div style={{ display: 'flex', position: 'absolute', top: 22, left: 22, right: 22, bottom: 22, border: `3px solid ${LINE}` }} />
      <div style={{ display: 'flex', position: 'absolute', top: '50%', left: 22, right: 22, height: 3, background: LINE }} />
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
          border: `3px solid ${LINE}`,
        }}
      />
      {box(130, 520, 'top')}
      {box(54, 240, 'top')}
      {box(130, 520, 'bottom')}
      {box(54, 240, 'bottom')}
    </div>
  );
}


/** Pastille du banc : code de poste, nom, club et note, sur une seule ligne. */
function BenchCell({ row, first }: { row: XiCardRow; first: boolean }) {
  const empty = !row.name;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        flex: 1,
        height: 54,
        borderRadius: 8,
        border: empty ? '1px dashed rgba(58, 40, 6, 0.45)' : '1px solid rgba(29, 19, 3, 0.6)',
        background: empty ? 'rgba(255, 255, 255, 0.16)' : 'rgba(24, 16, 3, 0.94)',
        overflow: 'hidden',
        ...(first ? {} : { marginLeft: 8 }),
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 34,
          height: 54,
          background: empty ? 'rgba(248, 236, 196, 0.42)' : GOLD_LIGHT,
          color: INK,
          fontSize: 13,
          fontWeight: 900,
          letterSpacing: 1,
        }}
      >
        {roleCode(row.label)}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, marginLeft: 8, marginRight: 6 }}>
        <div
          style={{
            display: 'flex',
            fontSize: 16,
            fontWeight: 900,
            letterSpacing: 0.3,
            color: empty ? 'rgba(248, 236, 196, 0.55)' : '#ffffff',
          }}
        >
          {empty ? 'LIBRE' : clamp(row.name as string, 11).toUpperCase()}
        </div>
        <div style={{ display: 'flex', fontSize: 11, fontWeight: 700, color: 'rgba(248, 236, 196, 0.62)' }}>
          {empty ? row.label : clamp(row.club ?? 'Sans club', 15)}
        </div>
      </div>
      {row.rating !== null ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 32,
            height: 24,
            marginRight: 8,
            borderRadius: 5,
            background: 'rgba(248, 236, 196, 0.16)',
            color: GOLD,
            fontSize: 13,
            fontWeight: 900,
          }}
        >
          {row.rating.toFixed(1)}
        </div>
      ) : null}
    </div>
  );
}

function SeasonXiCard({ season, rows, bench }: SeasonXiCardProps) {
  const filled = xiCardFilled(rows);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        width: '100%',
        height: '100%',
        padding: '34px 36px 26px',
        fontFamily: 'sans-serif',
        color: INK,
      }}
    >
      <Texture />

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ display: 'flex', fontSize: 15, letterSpacing: 6, fontWeight: 900, color: 'rgba(29, 19, 3, 0.72)' }}>
          CSFMMPH · LES CINQ LIGUES RÉUNIES
        </div>
        <div style={{ display: 'flex', marginTop: 8, fontSize: 86, fontWeight: 900, letterSpacing: -2.5, lineHeight: 1 }}>
          ONZE DE LA SAISON
        </div>
        <div style={{ display: 'flex', marginTop: 12, width: 820, height: 12, background: INK }} />
        <div style={{ display: 'flex', marginTop: 10, fontSize: 17, fontWeight: 800, letterSpacing: 3, color: 'rgba(29, 19, 3, 0.78)' }}>
          {clamp(season, 34).toUpperCase().replace(/^CSFMMPH\s+/, '')} · {filled}/{rows.length} · 4-3-3 · +{bench.filter((row) => row.name).length} remplaçants
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          position: 'relative',
          flex: 1,
          marginTop: 20,
          borderRadius: 14,
          border: `2px solid rgba(58, 40, 6, 0.35)`,
          background: 'rgba(96, 66, 10, 0.13)',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          {Array.from({ length: 9 }, (_, index) => (
            <div key={index} style={{ display: 'flex', flex: 1, background: index % 2 === 0 ? 'rgba(255, 255, 255, 0.05)' : 'rgba(60, 40, 6, 0.05)' }} />
          ))}
        </div>
        <PitchLines />

        {LINES.map((role) => {
          const line = rows.filter((row) => row.role === role);
          if (line.length === 0) return null;
          return (
            <div
              key={role}
              style={{
                display: 'flex',
                position: 'absolute',
                top: LINE_TOP[role],
                left: 26,
                right: 26,
                justifyContent: 'space-around',
              }}
            >
              {line.map((row) => (
                <Player key={row.slotId} row={row} drop={row.label === 'Milieu axial' ? 26 : 0} />
              ))}
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', fontSize: 12, letterSpacing: 4, fontWeight: 900, color: 'rgba(29, 19, 3, 0.82)' }}>
            LE BANC
          </div>
          <div style={{ display: 'flex', fontSize: 10, letterSpacing: 2, fontWeight: 800, color: 'rgba(29, 19, 3, 0.6)' }}>
            6 DE MOYENNE MINIMUM
          </div>
        </div>
        <div style={{ display: 'flex', marginTop: 6 }}>
          {bench.map((row, index) => (
            <BenchCell key={row.slotId} row={row} first={index === 0} />
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <img src={csfEmblemDataUri(40)} alt="" width={40} height={45} />
          <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 10 }}>
            <div style={{ display: 'flex', fontSize: 20, fontWeight: 900, letterSpacing: 3 }}>CSFMMPH</div>
            <div style={{ display: 'flex', fontSize: 11, letterSpacing: 2, fontWeight: 700, color: 'rgba(29, 19, 3, 0.7)' }}>
              COMMUNAUTÉ SAKALAKAWÈL
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', fontSize: 15, fontWeight: 800, color: 'rgba(29, 19, 3, 0.8)' }}>
          {SITE_HOST}/csfmmph
        </div>
      </div>
    </div>
  );
}

export function seasonXiCardResponse(props: SeasonXiCardProps) {
  return new ImageResponse(<SeasonXiCard {...props} />, SEASON_XI_CARD_SIZE);
}
