import { ImageResponse } from 'next/og';
import { CARD_PALETTE } from '@/lib/csfmmph/matchday-card';
import type { CompetitionAccent } from '@/lib/csfmmph/identity';
import {
  BRACKET_CARD_WIDTH,
  BRACKET_LAYOUT,
  CARD_LAYOUT,
  GROUP_CARD_LAYOUT,
  STANDINGS_CARD_WIDTH,
  STANDINGS_ROW_HEIGHT,
  bracketCardHeight,
  bracketSlotHeight,
  groupCardHeight,
  groupsCardHeight,
  standingsCardHeight,
  standingsCardSummary,
  standingsCardZoneLabel,
  type StandingsCardGroup,
  type StandingsCardGroups,
  type StandingsCardRound,
  type StandingsCardRow,
  type StandingsCardTie,
  type StandingsCardTieSide,
  type StandingsCardZone,
} from '@/lib/csfmmph/standings-card';
import { SITE_URL } from '@/lib/site';

const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '');

/** Or de la Ligue des Champions : les poules et le tableau sont dorés sur le site. */
const GOLD = '#f4d68a';
const GOLD_DEEP = '#b8862f';
const GOLD_SOFT = 'rgba(244, 214, 138, 0.45)';
const MUTED = '#7f90ae';

export type StandingsCardLegendEntry = { label: string; type: StandingsCardZone; color?: string };

export type StandingsCardProps = {
  championship: string;
  season: string;
  accent: CompetitionAccent;
  rows: StandingsCardRow[];
  legend?: StandingsCardLegendEntry[];
};

export type StandingsGroupsCardProps = {
  championship: string;
  season: string;
  accent: CompetitionAccent;
  groups: StandingsCardGroups;
};

export type StandingsBracketCardProps = {
  championship: string;
  season: string;
  accent: CompetitionAccent;
  rounds: StandingsCardRound[];
};

export type StandingsCardPayload =
  | ({ kind: 'table' } & StandingsCardProps)
  | ({ kind: 'groups' } & StandingsGroupsCardProps)
  | ({ kind: 'bracket' } & StandingsBracketCardProps);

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

function CardShell({
  accent,
  padding,
  children,
}: {
  accent: CompetitionAccent;
  padding: string;
  children: React.ReactNode;
}) {
  const palette = CARD_PALETTE[accent];
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        padding,
        // Deux couches : le halo d'accent, puis un fond opaque. Sans la couche
        // opaque, le haut de la carte restait translucide dans le PNG.
        background: `linear-gradient(158deg, ${palette.glow} 0%, rgba(4, 7, 13, 0) 46%), linear-gradient(180deg, #0b1526 0%, #060a13 62%, #04070d 100%)`,
        color: '#eef2ff',
        fontFamily: 'sans-serif',
      }}
    >
      {children}
    </div>
  );
}

function CardHeader({
  championship,
  season,
  accent,
  title,
  subtitle,
  legend,
  height = CARD_LAYOUT.header,
}: {
  championship: string;
  season: string;
  accent: CompetitionAccent;
  title: string;
  subtitle: string;
  legend?: StandingsCardLegendEntry[];
  height?: number;
}) {
  const palette = CARD_PALETTE[accent];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height, flexShrink: 0 }}>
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

      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 34 }}>
        <span style={{ fontSize: 72, fontWeight: 900, lineHeight: 1.04, color: '#ffffff' }}>{title}</span>
        <span style={{ fontSize: 22, color: '#93a4c4', marginTop: 12 }}>{subtitle}</span>
      </div>

      {legend && legend.length > 0 ? (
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
                  background: entry.color ?? (entry.type ? ZONE_COLORS[entry.type] : '#5f6f8d'),
                }}
              />
              <span style={{ fontSize: 17, color: '#93a4c4' }}>{clamp(standingsCardZoneLabel(entry.label), 34)}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function CardFooter({ accent, note }: { accent: CompetitionAccent; note: string }) {
  const palette = CARD_PALETTE[accent];
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        flexShrink: 0,
        marginTop: 24,
        paddingTop: 26,
        borderTop: '1px solid rgba(255, 255, 255, 0.1)',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <span style={{ fontSize: 22, fontWeight: 800, color: '#eef2ff' }}>{SITE_HOST}/csfmmph</span>
        <span style={{ fontSize: 18, color: MUTED, marginTop: 7 }}>{note}</span>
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
  );
}

/** Écusson du participant ; les initiales remplacent un logo absent. */
function Crest({ src, name, size = 34 }: { src: string | null; name: string; size?: number }) {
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
          border: '1px solid rgba(255, 255, 255, 0.16)',
          color: MUTED,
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
      style={{ width: size, height: size, borderRadius: 999, objectFit: 'contain' }}
    />
  );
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

export function StandingsTableCard({ championship, season, accent, rows, legend = [] }: StandingsCardProps) {
  const palette = CARD_PALETTE[accent];

  return (
    <CardShell accent={accent} padding="62px 68px 54px">
      <CardHeader
        championship={championship}
        season={season}
        accent={accent}
        title="Classement"
        subtitle={summaryLine(rows)}
        legend={legend}
      />

      <div style={{ display: 'flex', alignItems: 'center', marginTop: 26, paddingBottom: 12, borderBottom: '1px solid rgba(255, 255, 255, 0.12)' }}>
        <span style={{ display: 'flex', width: 5 }} />
        <span style={{ display: 'flex', width: 40, fontSize: 15, fontWeight: 800, letterSpacing: 1.4, color: MUTED }}>#</span>
        <span style={{ display: 'flex', width: 32 }} />
        <span style={{ display: 'flex', flex: 1, fontSize: 15, fontWeight: 800, letterSpacing: 1.4, color: MUTED }}>PLAYER</span>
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
              color: MUTED,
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
              {row.club ? <span style={{ fontSize: 14, color: MUTED, marginTop: 2 }}>{clamp(row.club, 26)}</span> : null}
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

      <CardFooter accent={accent} note="Classement officiel · résultats validés" />
    </CardShell>
  );
}

const GROUP_COLUMNS = [
  { key: 'played', label: 'J', width: 32 },
  { key: 'diff', label: 'DIFF', width: 46 },
  { key: 'points', label: 'PTS', width: 42 },
] as const;

/** Étoile de la Ligue des Champions : un SVG, la police par défaut n'a pas ★. */
function GroupStar() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" style={{ marginRight: 10 }}>
      <path
        d="M12 2.6 14.9 9l6.9.6-5.2 4.6 1.6 6.8L12 17.4 5.8 21l1.6-6.8L2.2 9.6 9.1 9 12 2.6Z"
        fill={GOLD}
      />
    </svg>
  );
}

function GroupRow({ row }: { row: StandingsCardGroup['rows'][number] }) {
  const badge = row.status === 'qualified'
    ? { background: `linear-gradient(160deg, ${GOLD}, ${GOLD_DEEP})`, color: '#1a1405', border: '1px solid transparent' }
    : row.status === 'rescued'
      ? { background: 'transparent', color: GOLD, border: `1px dashed ${GOLD}` }
      : { background: 'rgba(255, 255, 255, 0.07)', color: '#8ea0c0', border: '1px solid transparent' };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        height: GROUP_CARD_LAYOUT.row,
        opacity: row.status === 'out' ? 0.62 : 1,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 24,
          height: 24,
          borderRadius: 7,
          marginRight: 9,
          fontSize: 13,
          fontWeight: 800,
          ...badge,
        }}
      >
        {row.position}
      </div>
      <Crest src={row.logo} name={row.name} size={26} />
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, marginLeft: 9 }}>
        <span style={{ fontSize: 19, fontWeight: 800, color: row.status === 'qualified' ? '#ffe9b0' : '#e7eefb' }}>
          {clamp(row.name, 14)}
        </span>
        {row.club ? <span style={{ fontSize: 12, color: MUTED, marginTop: 1 }}>{clamp(row.club, 18)}</span> : null}
      </div>
      {GROUP_COLUMNS.map((column) => (
        <span
          key={column.key}
          style={{
            display: 'flex',
            width: column.width,
            justifyContent: 'flex-end',
            fontSize: 17,
            color: column.key === 'points' ? '#fff7e0' : '#b9c7e0',
            fontWeight: column.key === 'points' ? 800 : 400,
          }}
        >
          {column.key === 'diff' ? row.diff : String(row[column.key])}
        </span>
      ))}
    </div>
  );
}

function GroupCard({ group }: { group: StandingsCardGroup }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: groupCardHeight(group.rows.length),
        marginBottom: GROUP_CARD_LAYOUT.gap,
        padding: `${GROUP_CARD_LAYOUT.padTop}px 16px ${GROUP_CARD_LAYOUT.padBottom}px`,
        borderRadius: 18,
        border: '1px solid rgba(244, 214, 138, 0.18)',
        background: 'linear-gradient(170deg, rgba(255, 255, 255, 0.06), rgba(6, 10, 28, 0.92))',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', height: GROUP_CARD_LAYOUT.head }}>
        <GroupStar />
        <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: 3, color: '#f6e7bd' }}>
          {group.name.toUpperCase()}
        </span>
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          height: GROUP_CARD_LAYOUT.tableHead,
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <span style={{ display: 'flex', width: 33, fontSize: 11, fontWeight: 800, letterSpacing: 1.2, color: MUTED }}>#</span>
        <span style={{ display: 'flex', flex: 1, fontSize: 11, fontWeight: 800, letterSpacing: 1.2, color: MUTED }}>PLAYER</span>
        {GROUP_COLUMNS.map((column) => (
          <span
            key={column.key}
            style={{
              display: 'flex',
              width: column.width,
              justifyContent: 'flex-end',
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: 1,
              color: MUTED,
            }}
          >
            {column.label}
          </span>
        ))}
      </div>
      {group.rows.length === 0 ? (
        <span
          style={{
            display: 'flex',
            height: GROUP_CARD_LAYOUT.row,
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
            color: MUTED,
          }}
        >
          En attente des qualifiés
        </span>
      ) : (
        group.rows.map((row) => <GroupRow key={row.id} row={row} />)
      )}
    </div>
  );
}

export function StandingsGroupsCard({ championship, season, accent, groups }: StandingsGroupsCardProps) {
  const { groups: cards, qualifiersPerGroup, bestThirds } = groups;
  const half = Math.ceil(cards.length / 2);
  const columns = [cards.slice(0, half), cards.slice(half)];
  const tickets = cards.length * qualifiersPerGroup + bestThirds;
  const subtitle = [
    `${cards.length} groupes`,
    `${qualifiersPerGroup} qualifiés par groupe`,
    bestThirds > 0 ? `${bestThirds} meilleurs troisièmes` : null,
    `${tickets} billets`,
  ].filter(Boolean).join(' · ');

  const legend: StandingsCardLegendEntry[] = [
    { label: 'Qualifié direct', type: 'champion', color: GOLD },
    ...(bestThirds > 0 ? [{ label: 'Repêché', type: 'playoff' as const, color: GOLD_SOFT }] : []),
    { label: 'Éliminé', type: null, color: 'rgba(255, 255, 255, 0.3)' },
  ];

  return (
    <CardShell accent={accent} padding={`${CARD_LAYOUT.padTop}px ${CARD_LAYOUT.padX}px ${CARD_LAYOUT.padBottom}px`}>
      <CardHeader
        championship={championship}
        season={season}
        accent={accent}
        title={groups.phaseName}
        subtitle={subtitle}
        legend={legend}
      />

      <div style={{ display: 'flex', marginTop: CARD_LAYOUT.headerGap }}>
        {columns.map((column, index) => (
          <div
            key={index}
            style={{ display: 'flex', flexDirection: 'column', flex: 1, marginLeft: index === 0 ? 0 : 18 }}
          >
            {column.map((group) => <GroupCard key={group.name} group={group} />)}
          </div>
        ))}
      </div>

      <CardFooter accent={accent} note="Poules officielles · résultats validés" />
    </CardShell>
  );
}

function TieSideRow({ side }: { side: StandingsCardTieSide }) {
  const color = side.pending ? '#6b7a95' : side.winner ? '#ffe9b0' : '#dbe4f5';
  return (
    <div style={{ display: 'flex', alignItems: 'center', flex: 1 }}>
      <Crest src={side.logo} name={side.name} size={22} />
      <span style={{ flex: 1, marginLeft: 9, fontSize: 16, fontWeight: side.winner ? 800 : 600, color }}>
        {clamp(side.name, 18)}
      </span>
      <span style={{ fontSize: 19, fontWeight: 800, color: side.winner ? GOLD : '#b9c7e0' }}>
        {side.score === null ? '–' : side.score}
      </span>
      {side.penalties !== null ? (
        <span style={{ fontSize: 12, color: '#8ea0c0', marginLeft: 4 }}>({side.penalties})</span>
      ) : null}
    </div>
  );
}

function TieCard({ tie }: { tie: StandingsCardTie }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: BRACKET_LAYOUT.tie,
        padding: '9px 12px',
        borderRadius: 14,
        border: '1px solid rgba(244, 214, 138, 0.16)',
        background: 'linear-gradient(170deg, rgba(255, 255, 255, 0.055), rgba(6, 10, 28, 0.92))',
      }}
    >
      <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.6, color: GOLD_SOFT }}>
        {tie.twoLegged ? 'ALLER-RETOUR' : 'MATCH UNIQUE'}
      </span>
      <TieSideRow side={tie.home} />
      <TieSideRow side={tie.away} />
    </div>
  );
}

export function StandingsBracketCard({ championship, season, accent, rounds }: StandingsBracketCardProps) {
  const firstRound = rounds[0];
  const deepest = firstRound ? firstRound.ties.length : 0;
  const teams = deepest * 2;
  const twoLegged = rounds.some((round) => round.ties.some((tie) => tie.twoLegged));
  const subtitle = [
    `${rounds.length} tour${rounds.length > 1 ? 's' : ''}`,
    teams > 0 ? `${teams} équipes` : null,
    twoLegged ? 'aller-retour, finale à 1 match' : 'match unique',
  ].filter(Boolean).join(' · ');

  return (
    <CardShell accent={accent} padding={`${CARD_LAYOUT.padTop}px 56px ${CARD_LAYOUT.padBottom}px`}>
      <CardHeader
        championship={championship}
        season={season}
        accent={accent}
        title="Tableau final"
        subtitle={subtitle}
        height={BRACKET_LAYOUT.header}
      />

      <div style={{ display: 'flex', marginTop: BRACKET_LAYOUT.headerGap }}>
        {rounds.map((round, index) => (
          <div
            key={round.label}
            style={{ display: 'flex', flexDirection: 'column', flex: 1, marginLeft: index === 0 ? 0 : BRACKET_LAYOUT.gap }}
          >
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                height: BRACKET_LAYOUT.label,
                fontSize: 16,
                fontWeight: 800,
                letterSpacing: 2.4,
                color: GOLD,
              }}
            >
              {round.label.toUpperCase()}
            </span>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {round.ties.map((tie) => (
                // Chaque place occupe la hauteur de deux places du tour précédent :
                // les colonnes se répondent comme un vrai tableau.
                <div
                  key={tie.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    height: bracketSlotHeight(deepest, round.ties.length),
                  }}
                >
                  <TieCard tie={tie} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <CardFooter accent={accent} note="Tableau officiel · résultats validés" />
    </CardShell>
  );
}

export function standingsCardResponse(payload: StandingsCardPayload) {
  if (payload.kind === 'groups') {
    return new ImageResponse(<StandingsGroupsCard {...payload} />, {
      width: STANDINGS_CARD_WIDTH,
      height: groupsCardHeight(payload.groups.groups),
    });
  }
  if (payload.kind === 'bracket') {
    return new ImageResponse(<StandingsBracketCard {...payload} />, {
      width: BRACKET_CARD_WIDTH,
      height: bracketCardHeight(payload.rounds),
    });
  }
  return new ImageResponse(<StandingsTableCard {...payload} />, {
    width: STANDINGS_CARD_WIDTH,
    height: standingsCardHeight(payload.rows.length),
  });
}
