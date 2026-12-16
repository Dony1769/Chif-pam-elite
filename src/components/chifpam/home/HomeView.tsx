'use client';

import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  CalendarClock,
  ChevronRight,
  Coins,
  Flame,
  Gamepad2,
  Gift,
  LayoutGrid,
  Radio,
  ShoppingBag,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { GAME_CATALOG, QUICK_LINKS, type GameDef } from '@/lib/chifpam/catalog';
import { GameCard } from '@/components/chifpam/GameCard';
import { AnimatedNumber, Pill, Progress, Reveal, SectionHeading } from '@/components/chifpam/ui';

export type HomeProfile = {
  id: string;
  username: string | null;
  avatar_url: string | null;
  jetons_cp: number | null;
  balance: number | null;
  level: number | null;
  xp: number | null;
  login_streak: number | null;
  last_reward_claim: string | null;
  vip_status: string | null;
  vip_expiry: string | null;
};

export type HomeChallenge = {
  id: string;
  title: string;
  description: string | null;
  game_type: string;
  entry_fee_cp_base: number | null;
  prize_pool_cp: number | null;
  ends_at: string | null;
};

export type HomeNotification = {
  id: string;
  title: string;
  content: string | null;
  type: string | null;
  created_at: string;
  is_read: boolean | null;
};

export type ArenaRow = {
  user_id: string;
  username: string | null;
  avatar_url: string | null;
  matches: number;
  wins: number;
  win_rate: number;
  points: number;
  earnings: number;
};

export type OpenMatch = {
  id: string;
  code: string;
  mode: string;
  stake_cp: number;
  status: string;
  host_id: string;
  host: string | null;
  participants: number;
  capacity: number;
  created_at: string;
};

export type IncomingChallenge = {
  id: string;
  challenger_id: string;
  challenger: string | null;
  mode: string;
  stake_cp: number;
  created_at: string;
};

export type HomeMission = {
  id: string;
  title: string;
  sponsor: string;
  body: string;
  question: string;
  options: string[];
  reward_cp: number;
};

export type HomeBudget = {
  funded_cp: number;
  spent_cp: number;
  remaining_cp: number;
  updated_at: string | null;
};

type Props = {
  profile: HomeProfile;
  challenges: HomeChallenge[];
  notifications: HomeNotification[];
  leaderboard: ArenaRow[];
  openMatches: OpenMatch[];
  incoming: IncomingChallenge[];
  missions: HomeMission[];
  budget: HomeBudget;
};

function relative(value: string) {
  const date = new Date(value);
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  return `il y a ${days} j`;
}

const MODE_LABEL: Record<string, string> = {
  duel: 'Duel 1v1',
  ffa3: 'Triangle 1v1v1',
  team2: 'Duo 2v2',
  team3: 'Trio 3v3',
};

const FEATURED = GAME_CATALOG.filter((game) => game.featured);
const QUICK_GAMES: GameDef[] = GAME_CATALOG.filter((game) => !game.featured).slice(0, 4);

function quickIcon(label: string) {
  if (label === 'Arcade') return LayoutGrid;
  if (label === 'Arène') return Swords;
  if (label === 'Classements') return Trophy;
  if (label === 'Sponsors') return Sparkles;
  if (label === 'Marché') return ShoppingBag;
  return Wallet;
}

function dailyAvailable(last: string | null) {
  if (!last) return true;
  const claimed = new Date(last);
  const now = new Date();
  return claimed.toDateString() !== now.toDateString();
}

export function HomeView({ profile, challenges, notifications, leaderboard, openMatches, incoming, missions, budget }: Props) {
  const xp = profile.xp ?? 0;
  const level = profile.level ?? 1;
  const xpTarget = 500 + level * 250;
  const xpInLevel = xp % xpTarget;
  const canClaim = dailyAvailable(profile.last_reward_claim);
  const vip = profile.vip_status && profile.vip_status !== 'none';
  const rewardsOpen = budget.remaining_cp > 0;

  return (
    <div className="space-y-7">
      <section className="cpn-hero">
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent">
              <Radio size={12} /> Bonjour {profile.username || 'player'}
            </p>
            <h1 className="cpn-h1 mt-3">
              Votre prochaine
              <br />
              victoire commence ici.
            </h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Jeux instantanés, duels en direct, missions sponsorisées et classements communautaires.
              Choisissez votre terrain, ChifPam s’occupe du reste.
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link href="/client/arena" className="cpn-btn cpn-btn--gold">
                <Swords size={15} /> Entrer dans l’arène
                <span className="cpn-btn__shine" />
              </Link>
              <Link href="/client/arcade" className="cpn-btn">
                <Gamepad2 size={15} /> Explorer l’arcade
              </Link>
              <Link href="/client/sponsors" className="cpn-btn cpn-btn--ghost">
                <Sparkles size={15} /> Offres du jour
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Pill tone="accent"><Flame size={11} /> Série {profile.login_streak ?? 0} jour{(profile.login_streak ?? 0) > 1 ? 's' : ''}</Pill>
              {vip ? <Pill tone="gold"><Shield size={11} /> VIP {profile.vip_status}</Pill> : null}
              {canClaim ? (
                rewardsOpen ? (
                  <Link href="/client/rewards" className="cpn-pill cpn-pill--gold">
                    <Gift size={11} /> Récompense quotidienne disponible
                  </Link>
                ) : (
                  <span className="cpn-pill">
                    <Gift size={11} /> Récompense quotidienne · budget à réapprovisionner
                  </span>
                )
              ) : null}
            </div>
          </div>

          <div className="cpn-card p-5" data-accent="emerald">
            <div className="flex items-center gap-4">
              <div className="cpn-ring" style={{ ['--p' as string]: Math.min(100, (xpInLevel / xpTarget) * 100) }}>
                <span>{level}</span>
              </div>
              <div className="min-w-0">
                <p className="cpn-kicker">Progression</p>
                <p className="mt-1 text-sm font-bold">Niveau {level}</p>
                <p className="cpn-small mt-1">{xpInLevel.toLocaleString('fr-FR')} / {xpTarget.toLocaleString('fr-FR')} XP</p>
              </div>
            </div>
            <div className="mt-4">
              <Progress value={xpInLevel} max={xpTarget} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="cpn-stat">
                <span className="cpn-stat__label"><Coins size={11} /> Jetons CP</span>
                <span className="cpn-stat__value"><AnimatedNumber value={profile.jetons_cp ?? 0} /></span>
              </div>
              <div className="cpn-stat">
                <span className="cpn-stat__label"><Wallet size={11} /> Solde HTG</span>
                <span className="cpn-stat__value"><AnimatedNumber value={profile.balance ?? 0} /></span>
              </div>
            </div>
            <Link href="/client/finance" className="cpn-btn cpn-btn--block cpn-btn--sm mt-3">
              Gérer mon portefeuille <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </section>

      <Reveal>
        <div className="cpn-bento">
          {QUICK_LINKS.map((link, index) => {
            const Icon = quickIcon(link.label);
            return (
              <Link key={link.href} href={link.href} className={`cpn-card cpn-bento__tile group ${index < 2 ? 'cpn-bento__tile--wide' : ''}`}>
                <span className="cpn-bento__icon"><Icon size={18} /></span>
                <p className="text-[13px] font-bold text-white/88">{link.label}</p>
                <p className="mt-0.5 text-[10px] text-white/40">{link.hint}</p>
                <ChevronRight size={14} className="absolute bottom-4 right-4 text-white/25 transition group-hover:translate-x-1 group-hover:text-[var(--cpn-accent)]" />
              </Link>
            );
          })}
        </div>
      </Reveal>

      <div className="cpn-split">
        <Reveal>
          <SectionHeading
            kicker="Sélection ChifPam"
            title="Jeux en vedette"
            action={<Link href="/client/arcade" className="cpn-btn cpn-btn--sm">Tout l’arcade <ArrowRight size={13} /></Link>}
          />
          <div className="cpn-grid cpn-grid--2">
            {FEATURED.map((game) => <GameCard key={game.id} game={game} />)}
          </div>
        </Reveal>

        <div className="space-y-4">
          <Reveal delay={60}>
            <div className="cpn-card" data-accent="amber">
              <div className="cpn-card__pad">
                <div className="flex items-center justify-between">
                  <p className="cpn-kicker cpn-kicker--accent"><Swords size={12} /> Arène en direct</p>
                  <Link href="/client/arena" className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--cpn-accent)]">Ouvrir</Link>
                </div>
                <div className="mt-3 space-y-2">
                  {openMatches.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/10 px-4 py-5 text-center">
                      <p className="text-xs font-semibold text-white/70">Aucune table ouverte</p>
                      <p className="mt-1 text-[11px] text-white/40">Créez un duel et invitez la communauté.</p>
                    </div>
                  ) : (
                    openMatches.slice(0, 3).map((match) => (
                      <Link key={match.id} href={`/client/arena?match=${match.id}`} className="cpn-scorerow">
                        <span className="grid size-8 place-items-center rounded-lg bg-amber-300/10 text-amber-200"><Swords size={14} /></span>
                        <span className="min-w-0">
                          <span className="block truncate text-[11px] font-bold">{MODE_LABEL[match.mode] ?? match.mode}</span>
                          <span className="block text-[9px] text-white/40">{match.host || 'Hôte'} · {match.stake_cp} CP</span>
                        </span>
                        <span className="ml-auto text-[10px] font-bold text-amber-200">{match.participants}/{match.capacity}</span>
                      </Link>
                    ))
                  )}
                </div>
                <Link href="/client/arena" className="cpn-btn cpn-btn--block cpn-btn--sm mt-3">Créer ou rejoindre <ArrowRight size={13} /></Link>
              </div>
            </div>
          </Reveal>

          {incoming.length > 0 ? (
            <Reveal delay={100}>
              <div className="cpn-card" data-accent="violet">
                <div className="cpn-card__pad">
                  <p className="cpn-kicker cpn-kicker--accent"><Zap size={12} /> Défis reçus</p>
                  <div className="mt-3 space-y-2">
                    {incoming.slice(0, 2).map((challenge) => (
                      <Link key={challenge.id} href={`/client/arena?challenge=${challenge.id}`} className="cpn-scorerow">
                        <span className="grid size-8 place-items-center rounded-lg bg-violet-300/10 text-violet-200"><Swords size={14} /></span>
                        <span className="min-w-0">
                          <span className="block truncate text-[11px] font-bold">{challenge.challenger || 'Un player'}</span>
                          <span className="block text-[9px] text-white/40">{MODE_LABEL[challenge.mode] ?? challenge.mode} · {challenge.stake_cp} CP</span>
                        </span>
                        <span className="ml-auto text-[10px] font-bold text-violet-200">Répondre</span>
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            </Reveal>
          ) : null}

          <Reveal delay={140}>
            <div className="cpn-card">
              <div className="cpn-card__pad">
                <div className="flex items-center justify-between">
                  <p className="cpn-kicker cpn-kicker--accent"><Trophy size={12} /> Top arène</p>
                  <Link href="/client/leaderboard" className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--cpn-accent)]">Classement</Link>
                </div>
                <div className="mt-3 space-y-1.5">
                  {leaderboard.length === 0 ? (
                    <p className="py-4 text-center text-[11px] text-white/40">Le classement s’ouvre avec les premières parties.</p>
                  ) : (
                    leaderboard.slice(0, 5).map((row, index) => (
                      <div key={row.user_id} className="flex items-center gap-2.5 rounded-xl px-1 py-1.5">
                        <span className={`grid size-6 place-items-center rounded-md text-[10px] font-black ${index === 0 ? 'bg-amber-300/20 text-amber-200' : 'bg-white/5 text-white/45'}`}>{index + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-white/75">{row.username || 'Player'}</span>
                        <span className="text-[10px] font-bold tabular-nums text-white/50">{row.points} pts</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>

      <div className="cpn-split">
        <Reveal>
          <SectionHeading
            kicker="À venir"
            title="Défis & événements"
            action={<Link href="/client/challenges" className="cpn-btn cpn-btn--sm">Tous les défis <ArrowRight size={13} /></Link>}
          />
          <div className="space-y-2.5">
            {challenges.length === 0 ? (
              <div className="cpn-card cpn-card__pad text-center">
                <p className="text-sm font-bold text-white/75">Aucun défi ouvert</p>
                <p className="cpn-small mt-1">Les prochains défis apparaîtront ici dès leur publication.</p>
              </div>
            ) : (
              challenges.map((challenge) => (
                <Link key={challenge.id} href="/client/challenges" className="cpn-card block">
                  <div className="cpn-card__pad flex items-center gap-4">
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/5 text-[var(--cpn-accent)]">
                      <Trophy size={19} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{challenge.title}</p>
                      <p className="mt-1 line-clamp-1 text-[11px] text-white/45">{challenge.description || 'Défi communautaire'}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-black text-[var(--cpn-gold)]">{challenge.prize_pool_cp ?? 0} CP</p>
                      <p className="mt-0.5 text-[9px] text-white/35">Entrée {challenge.entry_fee_cp_base ?? 0} CP</p>
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
        </Reveal>

        <Reveal delay={80}>
          <SectionHeading
            kicker="Communauté"
            title="Fil d’activité"
            action={<Link href="/client/notifications" className="cpn-btn cpn-btn--sm"><Bell size={13} /> Tout voir</Link>}
          />
          <div className="cpn-card">
            <div className="cpn-card__pad">
              {notifications.length === 0 ? (
                <p className="py-6 text-center text-[11px] text-white/40">Votre fil est calme. Jouez une partie pour le lancer.</p>
              ) : (
                <div className="cpn-feed">
                  {notifications.map((item) => (
                    <div key={item.id} className="cpn-feed__item">
                      <span className="cpn-feed__icon"><Bell size={14} /></span>
                      <div className="cpn-feed__body">
                        <p className="cpn-feed__title">{item.title}</p>
                        <p className="cpn-feed__text">{item.content}</p>
                      </div>
                      <span className="cpn-feed__time">{relative(item.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Reveal>
      </div>

      <Reveal>
        <div className="cpn-sponsor">
          <div className="cpn-sponsor__grid">
            <div>
              <p className="cpn-kicker cpn-kicker--accent"><Sparkles size={12} /> Mission sponsorisée</p>
              <h2 className="cpn-h2 mt-2">Transformez une pause en CP.</h2>
              <p className="cpn-lead mt-2 max-w-lg">
                Répondez à une mission courte, vérifiée côté serveur. Les récompenses sont plafonnées à 3 CP
                et financées par le budget utilisateurs issu des revenus réels.
              </p>
              {!rewardsOpen ? (
                <p className="mt-2 rounded-xl border border-amber-300/20 bg-amber-300/10 px-3 py-2 text-[10px] font-semibold text-amber-200">
                  Cagnotte actuellement vide : les missions restent consultables, aucun CP ne sera crédité avant réapprovisionnement.
                </p>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/client/sponsors" className="cpn-btn cpn-btn--gold">Voir les missions <ArrowRight size={14} /></Link>
                <Link href="/client/sponsors" className="cpn-btn">Centre sponsors</Link>
              </div>
            </div>
            <div className="cpn-card p-4">
              {missions.length === 0 ? (
                <p className="text-xs text-white/50">Aucune mission active pour le moment.</p>
              ) : (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/35">{missions[0].sponsor}</p>
                  <p className="mt-2 text-sm font-bold">{missions[0].title}</p>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-white/45">{missions[0].body}</p>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="cpn-pill cpn-pill--gold">{rewardsOpen ? `+${missions[0].reward_cp} CP` : 'Récompense suspendue'}</span>
                    <Link href="/client/sponsors" className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--cpn-gold)]">{rewardsOpen ? 'Répondre' : 'Voir la cagnotte'}</Link>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </Reveal>

      <Reveal>
        <SectionHeading kicker="Pour varier" title="Autres terrains" action={<Link href="/client/arcade" className="cpn-btn cpn-btn--sm">Tout voir</Link>} />
        <div className="cpn-grid cpn-grid--4">
          {QUICK_GAMES.map((game) => <GameCard key={game.id} game={game} />)}
        </div>
      </Reveal>

      <Reveal>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="cpn-card cpn-card__pad">
            <p className="cpn-kicker"><Users size={12} /> Communauté</p>
            <p className="mt-2 text-sm font-bold">Un club, une équipe, une histoire.</p>
            <p className="cpn-small mt-1">Invitez vos amis et suivez vos rivaux.</p>
            <Link href="/client/social" className="cpn-btn cpn-btn--sm mt-3">Ouvrir <ArrowRight size={13} /></Link>
          </div>
          <div className="cpn-card cpn-card__pad">
            <p className="cpn-kicker"><CalendarClock size={12} /> Événements</p>
            <p className="mt-2 text-sm font-bold">Les rendez-vous ChifPam.</p>
            <p className="cpn-small mt-1">Tournois, saisons et temps forts.</p>
            <Link href="/client/challenges" className="cpn-btn cpn-btn--sm mt-3">Calendrier <ArrowRight size={13} /></Link>
          </div>
          <div className="cpn-card cpn-card__pad">
            <p className="cpn-kicker"><Shield size={12} /> Jeu responsable</p>
            <p className="mt-2 text-sm font-bold">Vos limites, votre rythme.</p>
            <p className="cpn-small mt-1">Fixez un budget CP avant de jouer.</p>
            <Link href="/client/help" className="cpn-btn cpn-btn--sm mt-3">Centre d’aide <ArrowRight size={13} /></Link>
          </div>
        </div>
      </Reveal>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4 text-[10px] text-white/30">
        <span className="inline-flex items-center gap-2"><Sparkles size={12} /> ChifPam Next · expérience 2026</span>
        <span className="inline-flex items-center gap-2"><Shield size={12} /> Les gains dépendent du jeu et du budget disponible.</span>
      </div>
    </div>
  );
}
