'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, Search, Swords, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Pill, Reveal, SectionHeading } from '@/components/chifpam/ui';

type Friend = {
  id: string;
  username: string;
  avatar_url: string | null;
  level: number;
  vip_status: string | null;
  matches: number;
  friendship_id: string;
  since: string | null;
};

type FriendRequest = {
  id: string;
  direction: 'incoming' | 'outgoing';
  other_id: string;
  other_name: string;
  other_avatar: string | null;
  other_level: number;
  created_at: string;
};

type SearchResult = {
  id: string;
  username: string;
  avatar_url: string | null;
  level: number;
  vip_status: string | null;
  matches: number;
  friendship_id: string | null;
  friendship_status: 'pending' | 'accepted' | 'declined' | null;
  friendship_direction: 'incoming' | 'outgoing' | null;
};

function initials(name: string) {
  return name.slice(0, 2).toUpperCase();
}

export function FriendsExperience() {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [friendsResult, requestsResult] = await Promise.all([
      supabase.rpc('chifpam_friend_list'),
      supabase.rpc('chifpam_friend_requests'),
    ]);
    setLoading(false);
    if (friendsResult.error || requestsResult.error) {
      setError(friendsResult.error?.message ?? requestsResult.error?.message ?? 'Chargement impossible');
      return;
    }
    setFriends((friendsResult.data ?? []) as Friend[]);
    setRequests((requestsResult.data ?? []) as FriendRequest[]);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (key: string, action: () => Promise<{ error: { message: string } | null }>, success: string) => {
    setBusy(key);
    setError(null);
    setMessage(null);
    const result = await action();
    setBusy(null);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    setMessage(success);
    await load();
  };

  const search = async () => {
    const clean = query.trim();
    if (clean.length < 2) {
      setError('Entrez au moins 2 caractères.');
      return;
    }
    setBusy('search');
    setError(null);
    setMessage(null);
    const { data, error: rpcError } = await supabase.rpc('chifpam_friend_search', { p_query: clean });
    setBusy(null);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setResults((data ?? []) as SearchResult[]);
  };

  const addFriend = (id: string) => {
    void run(`add-${id}`, async () => {
      const { error: rpcError } = await supabase.rpc('chifpam_friend_request', { p_addressee: id });
      return { error: rpcError };
    }, 'Demande envoyée.');
  };

  const respond = (id: string, accept: boolean) => {
    void run(`respond-${id}`, async () => {
      const { error: rpcError } = await supabase.rpc('chifpam_friend_respond', { p_friendship: id, p_accept: accept });
      return { error: rpcError };
    }, accept ? 'Demande acceptée.' : 'Demande refusée.');
  };

  const remove = (id: string) => {
    void run(`remove-${id}`, async () => {
      const { error: rpcError } = await supabase.rpc('chifpam_friend_remove', { p_friend: id });
      return { error: rpcError };
    }, 'Ami retiré.');
  };

  const challenge = (id: string) => {
    void run(`challenge-${id}`, async () => {
      const { error: rpcError } = await supabase.rpc('arena_send_challenge', {
        p_opponent: id,
        p_mode: 'duel',
        p_stake_cp: 0,
      });
      return { error: rpcError };
    }, 'Défi envoyé. Votre ami recevra une notification.');
  };

  const incoming = requests.filter((request) => request.direction === 'incoming');
  const outgoing = requests.filter((request) => request.direction === 'outgoing');

  return (
    <div className="space-y-7">
      <section className="cpn-hero">
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><Users size={12} /> Réseau ChifPam</p>
            <h1 className="cpn-h1 mt-3">Vos amis,<br />vos rivaux.</h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Ajoutez des joueurs, recevez leurs demandes et défiez-les directement.
              Les défis passent par l’Arène et les résultats sont validés côté serveur.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Pill tone="accent"><Users size={11} /> {friends.length} amis</Pill>
              <Pill><Swords size={11} /> Défi direct</Pill>
            </div>
          </div>
          <div className="cpn-card p-5">
            <p className="cpn-kicker">Trouver un joueur</p>
            <div className="mt-3 flex gap-2">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void search();
                }}
                placeholder="Pseudonyme…"
                maxLength={32}
                className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none placeholder:text-white/25"
              />
              <button type="button" onClick={() => void search()} disabled={busy === 'search'} className="cpn-btn cpn-btn--primary">
                {busy === 'search' ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />} Chercher
              </button>
            </div>
            <p className="cpn-small mt-2">2 caractères minimum. Les comptes bannis sont exclus.</p>
          </div>
        </div>
      </section>

      {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}
      {message ? <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/8 px-4 py-3 text-xs text-emerald-200">{message}</p> : null}

      {results.length > 0 ? (
        <Reveal>
          <SectionHeading kicker="Recherche" title="Joueurs trouvés" />
          <div className="grid gap-2 sm:grid-cols-2">
            {results.map((player) => {
              const status = player.friendship_status;
              const isFriend = status === 'accepted';
              const isPending = status === 'pending';
              return (
                <div key={player.id} className="cpn-card cpn-card__pad flex items-center gap-3">
                  <span className="cpn-avatar">{player.avatar_url ? <img src={player.avatar_url} alt="" /> : initials(player.username)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{player.username}</p>
                    <p className="cpn-small">Niveau {player.level} · {player.matches} parties</p>
                  </div>
                  {isFriend ? (
                    <Pill tone="accent"><Check size={11} /> Ami</Pill>
                  ) : isPending ? (
                    <Pill>{player.friendship_direction === 'incoming' ? 'À accepter' : 'En attente'}</Pill>
                  ) : (
                    <button type="button" onClick={() => addFriend(player.id)} disabled={busy === `add-${player.id}`} className="cpn-btn cpn-btn--ghost">
                      {busy === `add-${player.id}` ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />} Ajouter
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </Reveal>
      ) : null}

      <div className="cpn-split">
        <Reveal>
          <SectionHeading kicker="Demandes" title="À traiter" />
          <div className="space-y-2">
            {incoming.length === 0 ? (
              <div className="cpn-card cpn-card__pad text-center">
                <p className="text-sm font-bold text-white/70">Aucune demande reçue</p>
                <p className="cpn-small mt-1">Les nouvelles demandes apparaissent ici.</p>
              </div>
            ) : incoming.map((request) => (
              <div key={request.id} className="cpn-card cpn-card__pad flex items-center gap-3">
                <span className="cpn-avatar">{request.other_avatar ? <img src={request.other_avatar} alt="" /> : initials(request.other_name)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{request.other_name}</p>
                  <p className="cpn-small">Niveau {request.other_level}</p>
                </div>
                <button type="button" onClick={() => respond(request.id, true)} disabled={busy === `respond-${request.id}`} className="cpn-btn cpn-btn--primary" aria-label="Accepter">
                  {busy === `respond-${request.id}` ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                </button>
                <button type="button" onClick={() => respond(request.id, false)} disabled={busy === `respond-${request.id}`} className="cpn-btn cpn-btn--ghost" aria-label="Refuser">
                  <X size={13} />
                </button>
              </div>
            ))}
            {outgoing.length > 0 ? (
              <p className="cpn-small px-1">{outgoing.length} demande(s) envoyée(s) en attente.</p>
            ) : null}
          </div>
        </Reveal>

        <Reveal>
          <SectionHeading kicker="Mes amis" title="Le réseau" />
          <div className="space-y-2">
            {loading ? (
              <div className="cpn-card cpn-card__pad text-center"><Loader2 className="mx-auto animate-spin text-white/40" size={18} /></div>
            ) : friends.length === 0 ? (
              <div className="cpn-card cpn-card__pad text-center">
                <p className="text-sm font-bold text-white/70">Votre réseau est vide</p>
                <p className="cpn-small mt-1">Cherchez un joueur et envoyez une demande.</p>
              </div>
            ) : friends.map((friend) => (
              <div key={friend.friendship_id} className="cpn-card cpn-card__pad flex items-center gap-3">
                <span className="cpn-avatar">{friend.avatar_url ? <img src={friend.avatar_url} alt="" /> : initials(friend.username)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{friend.username}</p>
                  <p className="cpn-small">Niveau {friend.level} · {friend.matches} parties</p>
                </div>
                <button type="button" onClick={() => challenge(friend.id)} disabled={busy === `challenge-${friend.id}`} className="cpn-btn cpn-btn--primary" aria-label={`Défier ${friend.username}`}>
                  {busy === `challenge-${friend.id}` ? <Loader2 size={13} className="animate-spin" /> : <Swords size={13} />}
                </button>
                <button type="button" onClick={() => remove(friend.id)} disabled={busy === `remove-${friend.id}`} className="cpn-btn cpn-btn--ghost" aria-label={`Retirer ${friend.username}`}>
                  <UserMinus size={13} />
                </button>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </div>
  );
}
