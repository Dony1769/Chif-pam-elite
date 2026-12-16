import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Crown, Medal, Swords, Trophy, Users } from 'lucide-react';
import { supabaseServer } from '@/lib/server-supabase';
import { Pill, Reveal, SectionHeading } from '@/components/chifpam/ui';

export const metadata: Metadata = {
  title: 'Classements',
  description: 'Classement de l’Arène ChifPam : duels, points, victoires et équipes.',
};

export const dynamic = 'force-dynamic';

type Row = {
  user_id: string;
  username: string | null;
  avatar_url: string | null;
  level: number;
  matches: number;
  wins: number;
  win_rate: number;
  points: number;
  earnings: number;
};

type Team = {
  id: string;
  name: string;
  slug: string;
  color: string;
  owner_id: string;
  members: Array<{ user_id: string; username: string; role: string }>;
};

type History = {
  id: string;
  mode: string;
  status: string;
  stake_cp: number;
  created_at: string;
  ended_at: string | null;
  my_score: number;
  my_payout: number;
  won: boolean;
};

const MODE_LABEL: Record<string, string> = {
  duel: 'Duel 1v1',
  ffa3: 'Triangle',
  team2v2: 'Duo 2v2',
  team3v3: 'Trio 3v3',
};

function initials(name?: string | null) {
  return (name || 'CP').slice(0, 2).toUpperCase();
}

export default async function LeaderboardPage() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/connexion');

  const [leaderResult, teamResult, historyResult] = await Promise.all([
    supabase.rpc('arena_leaderboard', { p_limit: 50 }),
    supabase.rpc('arena_team_list'),
    supabase.rpc('arena_history', { p_limit: 8 }),
  ]);

  const rows = (leaderResult.data ?? []) as Row[];
  const teams = (teamResult.data ?? []) as Team[];
  const history = (historyResult.data ?? []) as History[];
  const top = rows.slice(0, 3);
  const myRank = rows.findIndex((row) => row.user_id === user.id);

  return (
    <div className="space-y-7">
      <section className="cpn-hero">
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><Trophy size={12} /> Classements ChifPam</p>
            <h1 className="cpn-h1 mt-3">Les noms qui<br />comptent.</h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Points d’arène, victoires, taux de réussite et gains CP. Le classement est calculé
              uniquement sur des parties terminées et réglées par le serveur.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Pill tone="accent"><Swords size={11} /> {rows.length} joueurs classés</Pill>
              <Pill><Users size={11} /> {teams.length} équipes</Pill>
              {myRank >= 0 ? <Pill tone="gold"><Crown size={11} /> Votre rang : #{myRank + 1}</Pill> : null}
            </div>
          </div>
          <div className="cpn-card p-5">
            <p className="cpn-kicker">Votre position</p>
            {myRank >= 0 ? (
              <>
                <p className="mt-2 text-4xl font-black text-[var(--cpn-gold)]">#{myRank + 1}</p>
                <p className="cpn-small mt-1">{rows[myRank].points} points · {rows[myRank].wins} victoires · {rows[myRank].win_rate}%</p>
              </>
            ) : (
              <>
                <p className="mt-2 text-lg font-bold">Pas encore classé</p>
                <p className="cpn-small mt-1">Jouez votre premier duel pour entrer dans le tableau.</p>
              </>
            )}
            <Link href="/client/arena" className="cpn-btn cpn-btn--gold cpn-btn--block mt-4">Entrer dans l’arène <ArrowRight size={14} /></Link>
          </div>
        </div>
      </section>

      {top.length > 0 ? (
        <Reveal>
          <div className="cpn-grid cpn-grid--3">
            {top.map((row, index) => (
              <div key={row.user_id} className={`cpn-card ${index === 0 ? 'ring-1 ring-amber-300/25' : ''}`}>
                <div className="cpn-card__pad text-center">
                  <span className={`mx-auto grid size-14 place-items-center rounded-2xl border text-lg font-black ${
                    index === 0 ? 'border-amber-300/30 bg-amber-300/12 text-amber-200'
                    : index === 1 ? 'border-slate-200/25 bg-slate-200/10 text-slate-100'
                    : 'border-orange-300/25 bg-orange-300/10 text-orange-200'
                  }`}>
                    {row.avatar_url ? <img src={row.avatar_url} alt="" className="size-full rounded-2xl object-cover" /> : initials(row.username)}
                  </span>
                  <p className="mt-3 text-sm font-bold">{row.username || 'Player'}</p>
                  <p className="mt-0.5 text-[10px] uppercase tracking-[0.14em] text-white/35">Niveau {row.level}</p>
                  <div className="mt-3 flex items-center justify-center gap-2">
                    <Pill tone={index === 0 ? 'gold' : 'default'}><Medal size={11} /> #{index + 1}</Pill>
                    <Pill>{row.points} pts</Pill>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]">
                    <div className="rounded-xl border border-white/8 bg-white/3 py-2">
                      <span className="block text-white/35">Victoires</span>
                      <span className="font-bold text-white/75">{row.wins}</span>
                    </div>
                    <div className="rounded-xl border border-white/8 bg-white/3 py-2">
                      <span className="block text-white/35">Gains</span>
                      <span className="font-bold text-[var(--cpn-gold)]">{row.earnings} CP</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Reveal>
      ) : null}

      <Reveal>
        <SectionHeading kicker="Arène" title="Classement complet" action={<Link href="/client/arena" className="cpn-btn cpn-btn--sm">Défier <ArrowRight size={13} /></Link>} />
        <div className="cpn-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="cpn-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Joueur</th>
                  <th>Parties</th>
                  <th>Victoires</th>
                  <th>Réussite</th>
                  <th>Points</th>
                  <th>Gains</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={7} className="py-10 text-center text-white/40">Aucune partie terminée pour le moment.</td></tr>
                ) : rows.map((row, index) => (
                  <tr key={row.user_id} className={row.user_id === user.id ? 'bg-emerald-300/5' : ''}>
                    <td className="font-black text-white/45">{index + 1}</td>
                    <td>
                      <span className="flex items-center gap-2">
                        <span className="grid size-7 place-items-center rounded-lg bg-white/5 text-[9px] font-bold text-white/60">
                          {row.avatar_url ? <img src={row.avatar_url} alt="" className="size-full rounded-lg object-cover" /> : initials(row.username)}
                        </span>
                        <span className="font-semibold text-white/80">{row.username || 'Player'}</span>
                        {row.user_id === user.id ? <Pill tone="accent">Vous</Pill> : null}
                      </span>
                    </td>
                    <td>{row.matches}</td>
                    <td>{row.wins}</td>
                    <td>{row.win_rate}%</td>
                    <td className="font-bold text-white/80">{row.points}</td>
                    <td className="font-bold text-[var(--cpn-gold)]">{row.earnings} CP</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Reveal>

      <div className="cpn-split">
        <Reveal>
          <SectionHeading kicker="Équipes" title="Les clubs de l’arène" />
          <div className="space-y-2">
            {teams.length === 0 ? (
              <div className="cpn-card cpn-card__pad text-center">
                <p className="text-sm font-bold text-white/70">Aucune équipe</p>
                <p className="cpn-small mt-1">Les équipes se créent depuis l’arène.</p>
              </div>
            ) : teams.slice(0, 8).map((team) => (
              <div key={team.id} className="cpn-card">
                <div className="cpn-card__pad flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl border border-white/10 bg-white/5 text-sm font-black" style={{ color: team.color }}>
                    {team.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{team.name}</p>
                    <p className="text-[10px] text-white/40">{team.members.length} membre{team.members.length > 1 ? 's' : ''}</p>
                  </div>
                  <Pill><Users size={11} /> {team.members.length}</Pill>
                </div>
              </div>
            ))}
          </div>
        </Reveal>

        <Reveal delay={80}>
          <SectionHeading kicker="Mon parcours" title="Dernières parties" />
          <div className="space-y-2">
            {history.length === 0 ? (
              <div className="cpn-card cpn-card__pad text-center">
                <p className="text-sm font-bold text-white/70">Aucune partie terminée</p>
                <p className="cpn-small mt-1">Votre historique apparaîtra ici.</p>
              </div>
            ) : history.map((row) => (
              <div key={row.id} className="cpn-card">
                <div className="cpn-card__pad flex items-center gap-3">
                  <span className={`grid size-9 place-items-center rounded-xl border ${row.won ? 'border-emerald-300/25 bg-emerald-300/10 text-emerald-200' : 'border-white/10 bg-white/5 text-white/45'}`}>
                    {row.won ? <Trophy size={15} /> : <Swords size={15} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold">{MODE_LABEL[row.mode] ?? row.mode} · {row.stake_cp} CP</p>
                    <p className="mt-0.5 text-[10px] text-white/35">{row.my_score} pts · {new Date(row.created_at).toLocaleDateString('fr-FR')}</p>
                  </div>
                  <span className={`text-xs font-black ${row.my_payout > 0 ? 'text-[var(--cpn-gold)]' : 'text-white/35'}`}>
                    {row.my_payout > 0 ? `+${row.my_payout} CP` : '—'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </div>
  );
}
