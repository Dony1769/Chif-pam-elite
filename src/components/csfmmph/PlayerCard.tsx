/* eslint-disable @next/next/no-img-element -- Satori rend son propre arbre : <Image /> n'y existe pas. */
import { ImageResponse } from 'next/og';
import { csfEmblemDataUri } from '@/components/csfmmph/emblem-markup';
import { achievementIconDataUri, legendTrophyDataUri } from '@/lib/csfmmph/player-card-art';
import { PLAYER_CARD_SIZE, type PlayerCardData } from '@/lib/csfmmph/player-card';
import { SITE_URL } from '@/lib/site';

const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '');
const GOLD = '#f4d979';
const GOLD_LIGHT = '#fff4c9';
const INK = '#050a13';

function clamp(value: string | null | undefined, max: number) {
  const text = (value ?? '').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function Background() {
  return (
    <div style={{ display: 'flex', position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <div style={{ display: 'flex', position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: 'linear-gradient(135deg, #07172e 0%, #02060d 46%, #071326 100%)' }} />
      <div style={{ display: 'flex', position: 'absolute', top: -180, left: 380, width: 380, height: 1700, background: 'linear-gradient(180deg, rgba(44, 100, 198, 0.42), rgba(10, 31, 75, 0.05))', transform: 'rotate(24deg)' }} />
      <div style={{ display: 'flex', position: 'absolute', top: 560, left: -330, width: 760, height: 1100, background: 'linear-gradient(180deg, rgba(137, 27, 42, 0.36), rgba(80, 5, 19, 0))', transform: 'rotate(-34deg)' }} />
      <div style={{ display: 'flex', position: 'absolute', top: 410, left: 300, width: 600, height: 800, background: 'linear-gradient(180deg, rgba(244, 217, 121, 0.10), rgba(244, 217, 121, 0))', transform: 'rotate(-18deg)' }} />
      <div style={{ display: 'flex', position: 'absolute', left: 0, right: 0, bottom: 0, height: 330, background: 'linear-gradient(0deg, rgba(2, 6, 13, 0.94), rgba(2, 6, 13, 0))' }} />
      {Array.from({ length: 18 }, (_, index) => (
        <div
          key={`fleck-${index}`}
          style={{
            display: 'flex',
            position: 'absolute',
            top: 60 + ((index * 79) % 1010),
            left: 30 + ((index * 137) % 1010),
            width: index % 4 === 0 ? 9 : 5,
            height: index % 3 === 0 ? 24 : 14,
            borderRadius: 2,
            background: index % 5 === 0 ? 'rgba(255, 255, 255, 0.38)' : 'rgba(244, 217, 121, 0.46)',
            transform: `rotate(${index % 2 === 0 ? -28 : 22}deg)`,
          }}
        />
      ))}
    </div>
  );
}

function Header() {
  return (
    <div style={{ display: 'flex', position: 'absolute', top: 34, left: 44, right: 44, height: 160, alignItems: 'flex-start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
        <img src={csfEmblemDataUri(84)} width={84} height={94} alt="" />
        <div style={{ display: 'flex', marginTop: 4, fontSize: 12, fontWeight: 900, letterSpacing: 2.8, color: GOLD }}>CSFMMPH</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flex: 1, marginLeft: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <img src={achievementIconDataUri('crown')} width={62} height={62} alt="" />
          <div style={{ display: 'flex', marginLeft: 12, fontSize: 70, fontWeight: 900, letterSpacing: -2.5, lineHeight: 0.9, color: GOLD_LIGHT }}>CSFMMPH</div>
        </div>
        <div style={{ display: 'flex', marginTop: 8, fontSize: 17, fontWeight: 800, letterSpacing: 1.2, color: '#dce9ff', textAlign: 'right' }}>
          COMMUNAUTÉ SAKALAKAWÈL<br />DE FC MOBILE DES MEILLEURS PLAYERS D’HAÏTI
        </div>
        <div style={{ display: 'flex', alignItems: 'center', marginTop: 10 }}>
          {[0, 1, 2].map((index) => (
            <img key={index} src={achievementIconDataUri('star')} width={22} height={22} style={{ marginLeft: index === 0 ? 0 : 8 }} alt="" />
          ))}
          <div style={{ display: 'flex', width: 170, height: 2, marginLeft: 12, background: GOLD, opacity: 0.72 }} />
        </div>
      </div>
    </div>
  );
}

function Trophy() {
  return (
    <div style={{ display: 'flex', position: 'absolute', left: -8, top: 220, width: 560, height: 760 }}>
      <img src={legendTrophyDataUri()} width={560} height={760} alt="" />
    </div>
  );
}

function Achievements({ data }: { data: PlayerCardData }) {
  const count = Math.max(1, data.achievements.length);
  const boxHeight = count >= 6 ? 102 : count === 5 ? 116 : count === 4 ? 128 : 140;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', position: 'absolute', top: 220, right: 42, width: 430 }}>
      {data.achievements.map((achievement, index) => (
        <div
          key={`${achievement.code}-${achievement.competition}-${achievement.meta ?? index}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            height: boxHeight,
            marginTop: index === 0 ? 0 : 10,
            padding: '0 14px',
            border: '2px solid rgba(244, 217, 121, 0.72)',
            borderRadius: 12,
            background: 'linear-gradient(135deg, rgba(244, 217, 121, 0.20) 0%, rgba(12, 25, 45, 0.94) 38%, rgba(3, 8, 16, 0.96) 100%)',
            boxShadow: 'inset 0 1px 0 rgba(255, 244, 201, 0.25)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 66, height: 66, marginRight: 10, borderRadius: 33, border: '1px solid rgba(244, 217, 121, 0.42)', background: 'linear-gradient(145deg, rgba(244, 217, 121, 0.22), rgba(244, 217, 121, 0.03))' }}>
            <img src={achievementIconDataUri(achievement.icon)} width={48} height={48} alt="" />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <div style={{ display: 'flex', fontSize: achievement.label.length > 22 ? 17 : 21, fontWeight: 900, letterSpacing: 0.4, color: GOLD_LIGHT, lineHeight: 1.02 }}>
                {achievement.label}
              </div>
              {achievement.count > 1 ? (
                <div style={{ display: 'flex', marginLeft: 6, fontSize: 15, fontWeight: 900, color: GOLD }}>×{achievement.count}</div>
              ) : null}
            </div>
            <div style={{ display: 'flex', marginTop: 5, fontSize: 17, fontWeight: 800, color: '#ffffff', lineHeight: 1.1 }}>
              {clamp(achievement.competition, 28)}
            </div>
            {achievement.meta ? (
              <div style={{ display: 'flex', marginTop: 3, fontSize: 13, fontWeight: 700, color: 'rgba(220, 233, 255, 0.76)' }}>
                {clamp(achievement.meta, 32)}
              </div>
            ) : null}
          </div>
        </div>
      ))}
      {count < 5 ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            height: 676 - (count * boxHeight) - ((count - 1) * 10) - 10,
            marginTop: 10,
            padding: '0 20px',
            borderRadius: 12,
            border: '2px solid rgba(244, 217, 121, 0.34)',
            background: 'linear-gradient(135deg, rgba(13, 33, 63, 0.88), rgba(3, 8, 16, 0.96))',
          }}
        >
          <div style={{ display: 'flex', fontSize: 14, fontWeight: 900, letterSpacing: 3, color: GOLD }}>PALMARÈS</div>
          <div style={{ display: 'flex', marginTop: 10, fontSize: 31, fontWeight: 900, color: GOLD_LIGHT }}>
            {data.stats.distinctions} distinction{data.stats.distinctions > 1 ? 's' : ''}
          </div>
          <div style={{ display: 'flex', marginTop: 7, fontSize: 16, fontWeight: 700, color: '#dce9ff' }}>
            {data.stats.titles} titre{data.stats.titles > 1 ? 's' : ''} · {data.stats.finals} finale{data.stats.finals > 1 ? 's' : ''}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Identity({ data }: { data: PlayerCardData }) {
  const stats = data.stats;
  const name = data.identity.nickname.toUpperCase();
  const nameSize = name.length > 12 ? 52 : name.length > 9 ? 62 : 74;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', position: 'absolute', left: 46, bottom: 78, width: 620 }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        {data.identity.avatarUrl ? (
          <img
            src={data.identity.avatarUrl}
            width={84}
            height={84}
            alt=""
            style={{ borderRadius: 42, border: '3px solid rgba(244, 217, 121, 0.82)', objectFit: 'cover' }}
          />
        ) : null}
        <div style={{ display: 'flex', flexDirection: 'column', marginLeft: data.identity.avatarUrl ? 16 : 0, minWidth: 0 }}>
          <div style={{ display: 'flex', fontSize: 17, fontWeight: 900, letterSpacing: 5, color: GOLD }}>{data.headline}</div>
          <div style={{ display: 'flex', marginTop: 2, fontSize: nameSize, fontWeight: 900, letterSpacing: -3.2, lineHeight: 0.95, color: '#ffffff' }}>
            {clamp(name, 20)}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', marginTop: 8 }}>
            <div style={{ display: 'flex', fontSize: 18, fontWeight: 800, letterSpacing: 1.6, color: GOLD_LIGHT }}>{data.identity.code}</div>
            <div style={{ display: 'flex', width: 1, height: 18, marginLeft: 12, marginRight: 12, background: 'rgba(244, 217, 121, 0.55)' }} />
            {data.identity.clubLogoUrl ? (
              <img src={data.identity.clubLogoUrl} width={24} height={24} alt="" style={{ marginRight: 7, objectFit: 'contain' }} />
            ) : null}
            <div style={{ display: 'flex', fontSize: 18, fontWeight: 800, color: '#dce9ff' }}>{clamp(data.identity.club, 28)}</div>
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', marginTop: 18 }}>
        {[
          { value: String(stats.titles), label: 'TITRES' },
          { value: String(stats.played), label: 'MATCHS' },
          { value: String(stats.goals), label: 'BUTS' },
          { value: `${stats.winRate}%`, label: 'RÉUSSITE' },
        ].map((stat, index) => (
          <div key={stat.label} style={{ display: 'flex', flexDirection: 'column', marginLeft: index === 0 ? 0 : 18, minWidth: 104 }}>
            <div style={{ display: 'flex', fontSize: 34, fontWeight: 900, color: GOLD_LIGHT, lineHeight: 1 }}>{stat.value}</div>
            <div style={{ display: 'flex', marginTop: 4, fontSize: 11, fontWeight: 900, letterSpacing: 1.7, color: 'rgba(220, 233, 255, 0.68)' }}>{stat.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Footer({ data }: { data: PlayerCardData }) {
  return (
    <div style={{ display: 'flex', position: 'absolute', left: 46, right: 46, bottom: 24, alignItems: 'center', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', fontSize: 13, fontWeight: 700, letterSpacing: 1.3, color: 'rgba(220, 233, 255, 0.58)' }}>
        {clamp(data.seasonLabel, 32).toUpperCase()} · PLUS QU’UN JEU, UNE COMMUNAUTÉ !
      </div>
      <div style={{ display: 'flex', fontSize: 13, fontWeight: 800, letterSpacing: 1.3, color: GOLD }}>{SITE_HOST}/csfmmph</div>
    </div>
  );
}

export function PlayerCard({ data }: { data: PlayerCardData }) {
  return (
    <div style={{ display: 'flex', position: 'relative', width: '100%', height: '100%', overflow: 'hidden', fontFamily: 'sans-serif', color: INK, background: '#02060d' }}>
      <Background />
      <Header />
      <Trophy />
      <Achievements data={data} />
      <Identity data={data} />
      <Footer data={data} />
    </div>
  );
}

export function playerCardResponse(data: PlayerCardData) {
  return new ImageResponse(<PlayerCard data={data} />, PLAYER_CARD_SIZE);
}
