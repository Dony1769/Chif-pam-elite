'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, DoorOpen, Loader2, Plus, Swords, Users } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Pill, Reveal, SectionHeading } from '@/components/chifpam/ui';

type Team = {
  id: string;
  name: string;
  slug: string;
  color: string;
  owner_id: string;
  members: Array<{ user_id: string; username: string; role: string }>;
};

type Player = {
  user_id: string;
  username: string | null;
  level: number;
  points: number;
  wins: number;
};

export function SocialExperience({
  userId,
  teams,
  players,
}: {
  userId: string;
  teams: Team[];
  players: Player[];
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const myTeams = teams.filter((team) => team.members.some((member) => member.user_id === userId));
  const opponents = players.filter((player) => player.user_id !== userId).slice(0, 8);

  const run = async (key: string, action: () => Promise<{ error: { message: string } | null }>, success: string) => {
    setLoading(key);
    setError(null);
    setNotice(null);
    const result = await action();
    setLoading(null);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    setNotice(success);
    router.refresh();
  };

  const createTeam = () => {
    const clean = name.trim();
    if (clean.length < 3) {
      setError('Le nom doit contenir au moins 3 caractères.');
      return;
    }
    void run('create', async () => {
      const { error: rpcError } = await supabase.rpc('arena_team_create', { p_name: clean });
      return { error: rpcError };
    }, `Équipe « ${clean} » créée.`);
    setName('');
  };

  return (
    <div className="space-y-7">
      <section className="cpn-hero">
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><Users size={12} /> Communauté</p>
            <h1 className="cpn-h1 mt-3">Votre réseau,<br />vos équipes.</h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Créez une équipe, rejoignez un club et défiez les joueurs du classement.
              Les invitations et les résultats restent dans l’arène ChifPam.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Pill tone="accent"><Users size={11} /> {teams.length} équipes</Pill>
              <Pill><Swords size={11} /> {players.length} joueurs classés</Pill>
            </div>
          </div>
          <div className="cpn-card p-5">
            <p className="cpn-kicker">Créer une équipe</p>
            <div className="mt-3 flex gap-2">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Nom de l’équipe"
                maxLength={32}
                className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none placeholder:text-white/25"
              />
              <button type="button" onClick={createTeam} disabled={loading === 'create'} className="cpn-btn cpn-btn--primary">
                {loading === 'create' ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Créer
              </button>
            </div>
            <p className="cpn-small mt-2">3 à 32 caractères. Vous devenez propriétaire.</p>
          </div>
        </div>
      </section>

      {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}
      {notice ? <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/8 px-4 py-3 text-xs text-emerald-200">{notice}</p> : null}

      <div className="cpn-split">
        <Reveal>
          <SectionHeading kicker="Équipes" title="Les clubs de l’arène" />
          <div className="space-y-2">
            {teams.length === 0 ? (
              <div className="cpn-card cpn-card__pad text-center">
                <p className="text-sm font-bold text-white/70">Aucune équipe</p>
                <p className="cpn-small mt-1">Créez la première et invitez vos amis.</p>
              </div>
            ) : teams.map((team) => {
              const joined = team.members.some((member) => member.user_id === userId);
              return (
                <div key={team.id} className="cpn-card">
                  <div className="cpn-card__pad">
                    <div className="flex items-center gap-3">
                      <span className="grid size-10 place-items-center rounded-xl border border-white/10 bg-white/5 text-sm font-black" style={{ color: team.color }}>
                        {team.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">{team.name}</p>
                        <p className="text-[10px] text-white/40">{team.members.length} membre{team.members.length > 1 ? 's' : ''}</p>
                      </div>
                      {joined ? (
                        <button
                          type="button"
                          onClick={() => void run(`leave-${team.id}`, async () => {
                            const { error: rpcError } = await supabase.rpc('arena_team_leave', { p_team_id: team.id });
                            return { error: rpcError };
                          }, 'Vous avez quitté l’équipe.')}
                          disabled={loading === `leave-${team.id}`}
                          className="cpn-btn cpn-btn--sm"
                        >
                          <DoorOpen size={13} /> Quitter
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void run(`join-${team.id}`, async () => {
                            const { error: rpcError } = await supabase.rpc('arena_team_join', { p_team_id: team.id });
                            return { error: rpcError };
                          }, 'Vous avez rejoint l’équipe.')}
                          disabled={loading === `join-${team.id}`}
                          className="cpn-btn cpn-btn--sm cpn-btn--primary"
                        >
                          <Check size={13} /> Rejoindre
                        </button>
                      )}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {team.members.slice(0, 8).map((member) => (
                        <span key={member.user_id} className="cpn-pill">{member.username}{member.role === 'owner' ? ' · capitaine' : ''}</span>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Reveal>

        <div className="space-y-4">
          <Reveal delay={60}>
            <SectionHeading kicker="Mon réseau" title="Mes équipes" />
            <div className="cpn-card">
              <div className="cpn-card__pad">
                {myTeams.length === 0 ? (
                  <p className="py-3 text-center text-[11px] text-white/40">Vous n’avez pas encore d’équipe.</p>
                ) : (
                  <div className="space-y-2">
                    {myTeams.map((team) => (
                      <div key={team.id} className="flex items-center gap-2 rounded-xl border border-white/8 bg-white/3 px-3 py-2.5">
                        <span className="size-2 rounded-full" style={{ background: team.color }} />
                        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-white/75">{team.name}</span>
                        <Pill>{team.members.length}</Pill>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Reveal>

          <Reveal delay={100}>
            <SectionHeading kicker="Défis" title="Joueurs à défier" />
            <div className="cpn-card">
              <div className="cpn-card__pad space-y-1.5">
                {opponents.length === 0 ? (
                  <p className="py-3 text-center text-[11px] text-white/40">Aucun joueur à défier pour le moment.</p>
                ) : opponents.map((player) => (
                  <div key={player.user_id} className="flex items-center gap-2 rounded-xl px-1 py-1.5">
                    <span className="grid size-7 place-items-center rounded-lg bg-white/5 text-[9px] font-bold text-white/55">
                      {(player.username || 'CP').slice(0, 2).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-white/75">{player.username || 'Player'}</span>
                    <span className="text-[10px] text-white/35">{player.points} pts</span>
                    <button
                      type="button"
                      onClick={() => void run(`challenge-${player.user_id}`, async () => {
                        const { error: rpcError } = await supabase.rpc('arena_send_challenge', { p_opponent_id: player.user_id, p_mode: 'duel', p_stake_cp: 10 });
                        return { error: rpcError };
                      }, 'Défi envoyé.')}
                      disabled={loading === `challenge-${player.user_id}`}
                      className="rounded-lg border border-white/10 px-2 py-1 text-[9px] font-bold text-white/55 hover:text-white"
                    >
                      Défier
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </div>
  );
}
