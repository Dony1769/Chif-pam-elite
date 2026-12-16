'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  Coins,
  Copy,
  Crown,
  DoorOpen,
  Loader2,
  Lock,
  Plus,
  Radio,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { ARENA_MODES } from '@/lib/chifpam/catalog';
import { ChapterHeading, Pill, Reveal, SectionHeading } from '@/components/chifpam/ui';
import { GameGlyph } from '@/components/chifpam/icons';

type Participant = {
  user_id: string;
  username: string | null;
  avatar_url: string | null;
  team: string | null;
  score: number;
  total_response_ms: number;
  joined_at: string;
};

type Question = {
  id: string;
  prompt: string;
  options: string[];
  index: number;
  total: number;
  started_at: string;
  ends_at: string;
};

type MatchResult = {
  refunded?: boolean;
  pot_cp?: number;
  ranking?: Participant[];
  winner_ids?: string[];
  payouts?: Record<string, number>;
};

type Match = {
  id: string;
  code: string;
  mode: string;
  stake_cp: number;
  status: string;
  visibility: string;
  host_id: string;
  capacity: number;
  question_count: number;
  current_index: number;
  current_started_at: string | null;
  expires_at: string;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  result: MatchResult | null;
};

type State = {
  match: Match;
  participants: Participant[];
  me: Participant | null;
  question: Question | null;
};

type OpenMatch = {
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

type LeaderRow = {
  user_id: string;
  username: string | null;
  avatar_url: string | null;
  matches: number;
  wins: number;
  win_rate: number;
  points: number;
  earnings: number;
};

type Challenge = {
  id: string;
  challenger_id: string;
  challenger: string | null;
  mode: string;
  stake_cp: number;
  created_at: string;
};

const MODE_LABEL: Record<string, string> = {
  duel: 'Duel 1v1',
  ffa3: 'Triangle 1v1v1',
  team2v2: 'Duo 2v2',
  team3v3: 'Trio 3v3',
};

const STATUS_LABEL: Record<string, string> = {
  lobby: 'Salon ouvert',
  live: 'En direct',
  completed: 'Terminé',
  cancelled: 'Annulé',
  settling: 'Règlement',
};

const STAKES = [0, 10, 25, 50, 100];

function initials(name?: string | null) {
  return (name || 'CP').slice(0, 2).toUpperCase();
}

function timeLeft(question: Question | null, now: number) {
  if (!question) return { seconds: 0, pct: 0 };
  const end = new Date(question.ends_at).getTime();
  const start = new Date(question.started_at).getTime();
  const total = Math.max(1, end - start);
  const remaining = Math.max(0, end - now);
  return { seconds: Math.ceil(remaining / 1000), pct: Math.min(100, (remaining / total) * 100) };
}

function relative(value: string) {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  return `il y a ${Math.round(minutes / 60)} h`;
}

export function ArenaExperience({
  userId,
  initialMatchId,
  initialChallengeId,
}: {
  userId: string;
  initialMatchId?: string;
  initialChallengeId?: string;
}) {
  const [state, setState] = useState<State | null>(null);
  const [openMatches, setOpenMatches] = useState<OpenMatch[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderRow[]>([]);
  const [incoming, setIncoming] = useState<Challenge[]>([]);
  const [mode, setMode] = useState('duel');
  const [stake, setStake] = useState(10);
  const [code, setCode] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [loading, setLoading] = useState(false);
  const [answerPending, setAnswerPending] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [answeredQuestion, setAnsweredQuestion] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const tickBusy = useRef(false);

  const applyState = useCallback((next: State | null) => {
    if (!next) return;
    setState(next);
    setError(null);
  }, []);

  const refreshLobby = useCallback(async () => {
    const [matchesResult, leaderResult, incomingResult] = await Promise.all([
      supabase.rpc('arena_open_matches', { p_limit: 12 }),
      supabase.rpc('arena_leaderboard', { p_limit: 8 }),
      supabase
        .from('arena_challenges')
        .select('id, challenger_id, mode, stake_cp, created_at')
        .eq('opponent_id', userId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(6),
    ]);

    setOpenMatches((matchesResult.data ?? []) as OpenMatch[]);
    setLeaderboard((leaderResult.data ?? []) as LeaderRow[]);

    const rows = (incomingResult.data ?? []) as Array<{
      id: string;
      challenger_id: string;
      mode: string;
      stake_cp: number;
      created_at: string;
    }>;
    const ids = [...new Set(rows.map((row) => row.challenger_id))];
    const names = new Map<string, string>();
    if (ids.length > 0) {
      const { data } = await supabase.from('profiles').select('id, username').in('id', ids);
      for (const profile of data ?? []) names.set(profile.id, profile.username ?? 'Player');
    }
    setIncoming(rows.map((row) => ({ ...row, challenger: names.get(row.challenger_id) ?? null })));
  }, [userId]);

  const loadMatch = useCallback(async (matchId: string) => {
    setLoading(true);
    const { data, error: rpcError } = await supabase.rpc('arena_match_state', { p_match_id: matchId });
    setLoading(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    applyState(data as State);
  }, [applyState]);

  useEffect(() => {
    void refreshLobby();
    if (initialMatchId) void loadMatch(initialMatchId);
  }, [initialMatchId, loadMatch, refreshLobby]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!initialChallengeId) return;
    setNotice('Un défi vous attend dans la liste des invitations.');
  }, [initialChallengeId]);

  const matchId = state?.match.id;
  const matchStatus = state?.match.status;

  useEffect(() => {
    if (!matchId || (matchStatus !== 'live' && matchStatus !== 'lobby')) return;
    const interval = window.setInterval(async () => {
      if (tickBusy.current) return;
      tickBusy.current = true;
      const { data } = await supabase.rpc('arena_tick', { p_match_id: matchId });
      if (data) applyState(data as State);
      tickBusy.current = false;
    }, 1500);
    return () => window.clearInterval(interval);
  }, [applyState, matchId, matchStatus]);

  const currentQuestionId = state?.question?.id ?? null;
  useEffect(() => {
    setPicked(null);
    setAnswerPending(false);
    setAnsweredQuestion(null);
  }, [currentQuestionId]);

  useEffect(() => {
    if (state?.match.status !== 'lobby') return;
    const interval = window.setInterval(() => void refreshLobby(), 5000);
    return () => window.clearInterval(interval);
  }, [refreshLobby, state?.match.status]);

  const createMatch = async (quick: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const rpc = quick ? 'arena_quick_match' : 'arena_create_match';
      const params = quick
        ? { p_mode: mode, p_stake_cp: stake }
        : { p_mode: mode, p_stake_cp: stake, p_visibility: visibility, p_team_size: mode === 'team2v2' ? 2 : null };
      const { data, error: rpcError } = await supabase.rpc(rpc, params);
      if (rpcError) throw new Error(rpcError.message);
      const created = data as { match_id?: string } | null;
      if (created?.match_id) {
        await loadMatch(created.match_id);
      } else {
        applyState(data as State);
      }
      setNotice(quick ? 'Recherche terminée : vous êtes dans un salon.' : 'Salon créé. Partagez le code avec vos amis.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible de créer la partie.');
    } finally {
      setLoading(false);
    }
  };

  const joinByCode = async (value: string) => {
    const clean = value.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('arena_join_code', { p_code: clean });
      if (rpcError) throw new Error(rpcError.message);
      applyState(data as State);
      setNotice('Vous avez rejoint le salon.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Code invalide.');
    } finally {
      setLoading(false);
    }
  };

  const submitAnswer = async (choice: number) => {
    if (!state?.question || answerPending || answeredQuestion === state.question.id) return;
    setAnswerPending(true);
    setPicked(choice);
    const { data, error: rpcError } = await supabase.rpc('arena_submit_answer', {
      p_match_id: state.match.id,
      p_question_id: state.question.id,
      p_choice: choice,
    });
    if (rpcError) {
      setError(rpcError.message);
      setAnswerPending(false);
      return;
    }
    setAnsweredQuestion(state.question.id);
    applyState(data as State);
  };

  const leaveMatch = async () => {
    if (!state) return;
    setLoading(true);
    await supabase.rpc('arena_forfeit', { p_match_id: state.match.id });
    setLoading(false);
    setState(null);
    setNotice('Vous avez quitté le salon.');
    void refreshLobby();
  };

  const respondChallenge = async (challengeId: string, accept: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('arena_respond_challenge', {
        p_challenge_id: challengeId,
        p_accept: accept,
      });
      if (rpcError) throw new Error(rpcError.message);
      setIncoming((rows) => rows.filter((row) => row.id !== challengeId));
      const payload = data as { status?: string; match_id?: string; message?: string };
      if (accept && payload.match_id) {
        await loadMatch(payload.match_id);
      } else {
        setNotice(payload.message || 'Défi refusé.');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible de répondre au défi.');
    } finally {
      setLoading(false);
    }
  };

  const sendChallenge = async (opponentId: string) => {
    setLoading(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('arena_send_challenge', {
        p_opponent_id: opponentId,
        p_mode: 'duel',
        p_stake_cp: stake,
      });
      if (rpcError) throw new Error(rpcError.message);
      setNotice('Défi envoyé. Votre adversaire le verra dans son arène.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Impossible d’envoyer le défi.');
    } finally {
      setLoading(false);
    }
  };

  const copyCode = async () => {
    if (!state) return;
    try {
      await navigator.clipboard.writeText(state.match.code);
      setNotice('Code copié.');
    } catch {
      setNotice(`Code : ${state.match.code}`);
    }
  };

  const timer = timeLeft(state?.question ?? null, now);
  const meAnswered = Boolean(state?.question && answeredQuestion === state.question.id);
  const isTeam = state?.match.mode.startsWith('team') ?? false;
  const teamA = state?.participants.filter((p) => p.team === 'A') ?? [];
  const teamB = state?.participants.filter((p) => p.team === 'B') ?? [];

  const ranking = useMemo(() => {
    if (!state) return [];
    return [...state.participants].sort((a, b) => b.score - a.score || a.total_response_ms - b.total_response_ms);
  }, [state]);

  if (state) {
    const result = state.match.result;
    return (
      <div className="cpn-editorial space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={() => { setState(null); void refreshLobby(); }} className="cpn-btn cpn-btn--sm">
            <ArrowLeft size={14} /> Quitter la vue
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="accent"><Radio size={11} /> {STATUS_LABEL[state.match.status] ?? state.match.status}</Pill>
            <Pill>{MODE_LABEL[state.match.mode] ?? state.match.mode}</Pill>
            <Pill tone="gold"><Coins size={11} /> {state.match.stake_cp} CP</Pill>
            <button type="button" onClick={copyCode} className="cpn-btn cpn-btn--sm"><Copy size={13} /> {state.match.code}</button>
          </div>
        </div>

        {state.match.status === 'lobby' ? (
          <div className="cpn-arena">
            <div className="cpn-card">
              <div className="cpn-card__pad">
                <p className="cpn-kicker cpn-kicker--accent"><Users size={12} /> Salon {state.match.visibility === 'private' ? 'privé' : 'public'}</p>
                <h2 className="cpn-h2 mt-2">En attente des joueurs</h2>
                <p className="cpn-lead mt-2">
                  {state.participants.length} / {state.match.capacity} joueurs. La partie démarre automatiquement
                  quand le salon est complet.
                </p>
                <div className="mt-5 grid gap-2 sm:grid-cols-2">
                  {state.participants.map((participant) => (
                    <div key={participant.user_id} className="cpn-scorerow">
                      <span className="cpn-avatar h-8 w-8 text-[10px]">
                        {participant.avatar_url ? <img src={participant.avatar_url} alt="" /> : initials(participant.username)}
                      </span>
                      <span className="cpn-scorerow__name">{participant.username || 'Player'}{participant.user_id === userId ? ' (vous)' : ''}</span>
                      {isTeam ? <Pill>{participant.team}</Pill> : null}
                    </div>
                  ))}
                  {Array.from({ length: Math.max(0, state.match.capacity - state.participants.length) }).map((_, index) => (
                    <div key={`empty-${index}`} className="cpn-scorerow opacity-45">
                      <span className="grid size-8 place-items-center rounded-lg border border-dashed border-white/15"><Users size={13} /></span>
                      <span className="cpn-scorerow__name">Place libre</span>
                    </div>
                  ))}
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  
                  <button type="button" onClick={leaveMatch} disabled={loading} className="cpn-btn">
                    <DoorOpen size={14} /> Quitter
                  </button>
                  <button type="button" onClick={() => void loadMatch(state.match.id)} className="cpn-btn">
                    <RefreshCw size={14} /> Actualiser
                  </button>
                </div>
              </div>
            </div>
            <div className="cpn-card">
              <div className="cpn-card__pad">
                <p className="cpn-kicker cpn-kicker--accent"><Sparkles size={12} /> Invitation</p>
                <p className="mt-2 text-sm font-bold">Partagez ce code</p>
                <button type="button" onClick={copyCode} className="mt-3 w-full rounded-2xl border border-white/12 bg-white/5 px-4 py-4 text-center font-mono text-2xl font-black tracking-[0.3em] text-white">
                  {state.match.code}
                </button>
                <p className="cpn-small mt-3">Vos amis ouvrent l’Arène puis collent ce code dans « Rejoindre ».</p>
              </div>
            </div>
          </div>
        ) : state.match.status === 'live' ? (
          <div className="cpn-arena">
            <div className="space-y-4">
              <div className="cpn-question">
                <div className="flex items-center justify-between gap-3">
                  <Pill tone="gold"><Zap size={11} /> Question {(state.match.current_index ?? 0) + 1} / {state.match.question_count}</Pill>
                  <span className={`inline-flex items-center gap-1.5 text-sm font-black tabular-nums ${timer.seconds <= 5 ? 'text-rose-300' : 'text-white/75'}`}>
                    <Clock3 size={14} /> {timer.seconds}s
                  </span>
                </div>
                <div className="cpn-timer mt-3">
                  <div className="cpn-timer__bar" style={{ width: `${timer.pct}%` }} />
                </div>
                <h2 className="cpn-question__text">{state.question?.prompt ?? 'Question en cours…'}</h2>
                <div className="cpn-answers">
                  {(state.question?.options ?? []).map((option, index) => (
                    <button
                      key={`${index}-${option}`}
                      type="button"
                      disabled={answerPending || meAnswered}
                      onClick={() => void submitAnswer(index)}
                      className={`cpn-answer ${picked === index ? 'is-picked' : ''}`}
                    >
                      <span className="cpn-answer__key">{String.fromCharCode(65 + index)}</span>
                      <span>{option}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-4 min-h-5 text-xs font-semibold text-white/45">
                  {meAnswered ? (
                    <span className="inline-flex items-center gap-2 text-emerald-200"><Check size={14} /> Réponse enregistrée. Attente des autres joueurs…</span>
                  ) : answerPending ? (
                    <span className="inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Envoi…</span>
                  ) : (
                    'Une seule réponse par question. Le temps est mesuré côté serveur.'
                  )}
                </div>
              </div>
              {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}
            </div>

            <div className="space-y-4">
              <div className="cpn-card">
                <div className="cpn-card__pad">
                  <p className="cpn-kicker cpn-kicker--accent"><Trophy size={12} /> Tableau de bord</p>
                  {isTeam ? (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {[['Équipe A', teamA], ['Équipe B', teamB]].map(([label, team]) => {
                        const rows = team as Participant[];
                        const total = rows.reduce((sum, row) => sum + row.score, 0);
                        return (
                          <div key={label as string} className="rounded-2xl border border-white/8 bg-white/3 p-3">
                            <div className="flex items-center justify-between">
                              <p className="text-[10px] font-black uppercase tracking-[0.14em] text-white/40">{label as string}</p>
                              <p className="text-sm font-black text-[var(--cpn-accent)]">{total}</p>
                            </div>
                            <div className="mt-2 space-y-1.5">
                              {rows.map((row) => (
                                <div key={row.user_id} className="flex items-center gap-2 text-[11px]">
                                  <span className="min-w-0 flex-1 truncate text-white/70">{row.username || 'Player'}</span>
                                  <span className="font-bold tabular-nums text-white/45">{row.score}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-3 space-y-1.5">
                      {ranking.map((row, index) => (
                        <div key={row.user_id} className={`cpn-scorerow ${row.user_id === userId ? 'is-me' : ''}`}>
                          <span className={`grid size-6 place-items-center rounded-md text-[10px] font-black ${index === 0 ? 'bg-amber-300/20 text-amber-200' : 'bg-white/5 text-white/45'}`}>{index + 1}</span>
                          <span className="cpn-scorerow__name">{row.username || 'Player'}</span>
                          <span className="cpn-scorerow__score">{row.score}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="cpn-card">
                <div className="cpn-card__pad">
                  <p className="cpn-kicker"><Shield size={12} /> Règles</p>
                  <p className="cpn-small mt-2">10 questions. Bonne réponse : +1 point. Le temps total départage les égalités. La cagnotte est réglée par le serveur à la fin.</p>
                  <button type="button" onClick={() => setState(null)} className="cpn-btn cpn-btn--sm mt-3"><DoorOpen size={13} /> Quitter la vue</button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="cpn-hero cpn-stage">
              <span className="cpn-stage__index">Fin / Résultat</span>
              <Trophy className="cpn-stage__watermark" aria-hidden="true" />
              <div className="cpn-hero__grid">
                <div>
                  <p className="cpn-kicker cpn-kicker--accent"><Trophy size={12} /> {result?.refunded ? 'Partie annulée' : 'Résultat officiel'}</p>
                  <h1 className="cpn-h1 mt-3">{result?.refunded ? 'Mise remboursée.' : <>Classement <span className="cpn-h1__accent">final.</span></>}</h1>
                  <p className="cpn-lead mt-3">
                    {result?.refunded
                      ? 'La partie n’a pas pu être réglée équitablement. Chaque mise a été rendue.'
                      : `Cagnotte réglée : ${result?.pot_cp ?? 0} CP. Les gains sont crédités sur votre portefeuille.`}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button type="button" onClick={() => void createMatch(false)} className="cpn-btn cpn-btn--gold"><RefreshCw size={14} /> Rejouer</button>
                    <button type="button" onClick={() => { setState(null); void refreshLobby(); }} className="cpn-btn">Retour au lobby</button>
                  </div>
                </div>
                <div className="cpn-card p-4">
                  <p className="cpn-kicker">Cagnotte</p>
                  <p className="mt-1 text-3xl font-black text-[var(--cpn-gold)]">{result?.pot_cp ?? 0} <span className="text-sm">CP</span></p>
                  <p className="cpn-small mt-2">{result?.refunded ? 'Remboursement intégral.' : 'Répartition validée côté serveur.'}</p>
                </div>
              </div>
            </div>

            <div className="cpn-grid cpn-grid--2">
              <div className="cpn-card">
                <div className="cpn-card__pad">
                  <SectionHeading kicker="Classement" title="La table finale" />
                  <div className="space-y-2">
                    {(result?.ranking ?? ranking).map((row, index) => {
                      const payout = result?.payouts?.[row.user_id] ?? 0;
                      return (
                        <div key={row.user_id} className={`cpn-scorerow ${row.user_id === userId ? 'is-me' : ''}`}>
                          <span className={`grid size-7 place-items-center rounded-lg text-[11px] font-black ${index === 0 ? 'bg-amber-300/20 text-amber-200' : 'bg-white/5 text-white/45'}`}>{index + 1}</span>
                          <span className="cpn-avatar h-8 w-8 text-[10px]">
                            {row.avatar_url ? <img src={row.avatar_url} alt="" /> : initials(row.username)}
                          </span>
                          <span className="cpn-scorerow__name">{row.username || 'Player'}</span>
                          <span className="ml-auto text-right">
                            <span className="block text-sm font-black tabular-nums">{row.score} pts</span>
                            <span className="block text-[9px] font-bold text-[var(--cpn-gold)]">+{payout} CP</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="cpn-card">
                <div className="cpn-card__pad">
                  <SectionHeading kicker="Détails" title="La partie" />
                  <div className="space-y-2 text-xs text-white/55">
                    <div className="flex justify-between"><span>Mode</span><span className="font-bold text-white/80">{MODE_LABEL[state.match.mode] ?? state.match.mode}</span></div>
                    <div className="flex justify-between"><span>Mise</span><span className="font-bold text-white/80">{state.match.stake_cp} CP</span></div>
                    <div className="flex justify-between"><span>Joueurs</span><span className="font-bold text-white/80">{state.participants.length}</span></div>
                    <div className="flex justify-between"><span>Code</span><span className="font-mono font-bold text-white/80">{state.match.code}</span></div>
                    <div className="flex justify-between"><span>Durée</span><span className="font-bold text-white/80">{state.match.started_at && state.match.ended_at ? `${Math.max(1, Math.round((new Date(state.match.ended_at).getTime() - new Date(state.match.started_at).getTime()) / 60000))} min` : '—'}</span></div>
                  </div>
                  <Link href="/client/leaderboard" className="cpn-btn cpn-btn--block cpn-btn--sm mt-4">Voir le classement global <ArrowRight size={13} /></Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="cpn-editorial space-y-7">
      <section className="cpn-hero cpn-stage">
        <span className="cpn-stage__index">01 / Arène</span>
        <Swords className="cpn-stage__watermark" aria-hidden="true" />
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><Swords size={12} /> Arène ChifPam</p>
            <h1 className="cpn-h1 mt-3">Défiez la communauté.<br /><span className="cpn-h1__accent">Pas le hasard.</span></h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Duels, triangles et équipes sur un quiz de 10 questions. Le serveur tire les questions,
              mesure le temps, calcule le classement et règle la cagnotte.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Pill tone="accent"><Radio size={11} /> {openMatches.length} salon{openMatches.length > 1 ? 's' : ''} ouvert{openMatches.length > 1 ? 's' : ''}</Pill>
              <Pill><Users size={11} /> Matchmaking automatique</Pill>
              <Pill tone="gold"><Shield size={11} /> Résultats serveur</Pill>
            </div>
          </div>
          <div className="cpn-card p-5">
            <p className="cpn-kicker">Créer une table</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {ARENA_MODES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  aria-pressed={mode === item.id}
                  className={`cpn-choice cpn-choice--mode ${mode === item.id ? 'is-active' : ''}`}
                >
                  <span className="cpn-choice__icon"><GameGlyph name={item.icon} size={17} /></span>
                  {item.title}
                </button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {STAKES.map((value) => (
                <button key={value} type="button" onClick={() => setStake(value)} aria-pressed={stake === value} className={`cpn-choice cpn-choice--stake ${stake === value ? 'is-active' : ''}`}>
                  {value === 0 ? 'Amical' : `${value} CP`}
                </button>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => setVisibility('public')} aria-pressed={visibility === 'public'} className={`cpn-choice cpn-choice--segment ${visibility === 'public' ? 'is-active' : ''}`}>Public</button>
              <button type="button" onClick={() => setVisibility('private')} aria-pressed={visibility === 'private'} className={`cpn-choice cpn-choice--segment ${visibility === 'private' ? 'is-active' : ''}`}><Lock size={11} /> Privé</button>
            </div>
            <div className="mt-3 grid gap-2">
              <button type="button" onClick={() => void createMatch(true)} disabled={loading} className="cpn-btn cpn-btn--gold cpn-btn--block">
                {loading ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />} Matchmaking rapide
              </button>
              <button type="button" onClick={() => void createMatch(false)} disabled={loading} className="cpn-btn cpn-btn--block">
                <Plus size={14} /> Créer le salon
              </button>
            </div>
          </div>
        </div>
      </section>

      {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}
      {notice ? <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/8 px-4 py-3 text-xs text-emerald-200">{notice}</p> : null}

      <ChapterHeading
        index="02"
        kicker="Lobby"
        title="Entrez dans la partie"
        description="Les salons ouverts d’abord, les invitations ensuite. Le reste attend dans la colonne."
      />
      <div className="cpn-arena">
        <div className="space-y-4">
          <Reveal>
            <div className="cpn-columnhead">
              <div>
                <p className="cpn-kicker">En direct</p>
                <h3 className="cpn-columnhead__title">Salons ouverts</h3>
              </div>
              <button type="button" onClick={() => void refreshLobby()} className="cpn-btn cpn-btn--sm"><RefreshCw size={13} /> Actualiser</button>
            </div>
            <div className="space-y-2">
              {openMatches.length === 0 ? (
                <div className="cpn-card cpn-quiet cpn-card__pad text-center">
                  <p className="text-sm font-bold text-white/70">Aucun salon ouvert</p>
                  <p className="cpn-small mt-1">Créez le premier ou lancez le matchmaking rapide.</p>
                </div>
              ) : (
                openMatches.map((match) => (
                  <div key={match.id} className="cpn-card">
                    <div className="cpn-card__pad flex flex-wrap items-center gap-3">
                      <span className="grid size-10 place-items-center rounded-xl border border-white/10 bg-amber-300/8 text-amber-200"><Swords size={17} /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold">{MODE_LABEL[match.mode] ?? match.mode} · {match.stake_cp} CP</p>
                        <p className="mt-0.5 text-[10px] text-white/40">Hôte {match.host || 'Player'} · {relative(match.created_at)}</p>
                      </div>
                      <Pill>{match.participants}/{match.capacity}</Pill>
                      <button type="button" onClick={() => void joinByCode(match.code)} disabled={loading} className="cpn-btn cpn-btn--sm cpn-btn--primary">
                        Rejoindre <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Reveal>

          <Reveal>
            <div className="cpn-columnhead">
              <div>
                <p className="cpn-kicker">Invitations</p>
                <h3 className="cpn-columnhead__title">Défis reçus</h3>
              </div>
            </div>
            {incoming.length === 0 ? (
              <div className="cpn-card cpn-quiet cpn-card__pad text-center">
                <p className="text-sm font-bold text-white/70">Aucune invitation</p>
                <p className="cpn-small mt-1">Défiez un joueur du classement ci-contre.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {incoming.map((challenge) => (
                  <div key={challenge.id} className="cpn-card">
                    <div className="cpn-card__pad flex flex-wrap items-center gap-3">
                      <span className="grid size-9 place-items-center rounded-xl border border-violet-300/20 bg-violet-300/10 text-violet-200"><Swords size={16} /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold">{challenge.challenger || 'Un player'} vous défie</p>
                        <p className="text-[10px] text-white/40">{MODE_LABEL[challenge.mode] ?? challenge.mode} · {challenge.stake_cp} CP · {relative(challenge.created_at)}</p>
                      </div>
                      <button type="button" onClick={() => void respondChallenge(challenge.id, true)} disabled={loading} className="cpn-btn cpn-btn--sm cpn-btn--primary"><Check size={13} /> Accepter</button>
                      <button type="button" onClick={() => void respondChallenge(challenge.id, false)} disabled={loading} className="cpn-btn cpn-btn--sm"><X size={13} /> Refuser</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Reveal>

          <Reveal>
            <div className="cpn-card cpn-quiet">
              <div className="cpn-card__pad">
                <p className="cpn-kicker cpn-kicker--accent"><DoorOpen size={12} /> Rejoindre par code</p>
                <div className="mt-3 flex gap-2">
                  <input
                    value={code}
                    onChange={(event) => setCode(event.target.value.toUpperCase())}
                    placeholder="CODE"
                    maxLength={6}
                    className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 font-mono text-sm font-bold tracking-[0.25em] text-white outline-none placeholder:text-white/25"
                  />
                  <button type="button" onClick={() => void joinByCode(code)} disabled={loading || code.length < 4} className="cpn-btn cpn-btn--primary">Entrer</button>
                </div>
                <p className="cpn-small mt-2">Un ami vous a donné un code ? Collez-le ici.</p>
              </div>
            </div>
          </Reveal>
        </div>

        <div className="space-y-4">
          <Reveal>
            <div className="cpn-card">
              <div className="cpn-card__pad">
                <div className="flex items-center justify-between">
                  <p className="cpn-kicker cpn-kicker--accent"><Trophy size={12} /> Classement arène</p>
                  <Link href="/client/leaderboard" className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--cpn-accent)]">Tout voir</Link>
                </div>
                <div className="mt-3 space-y-1.5">
                  {leaderboard.length === 0 ? (
                    <p className="py-4 text-center text-[11px] text-white/40">Les premiers duels ouvriront le classement.</p>
                  ) : (
                    leaderboard.map((row, index) => (
                      <div key={row.user_id} className="flex items-center gap-2 rounded-xl px-1 py-1.5">
                        <span className={`grid size-6 place-items-center rounded-md text-[10px] font-black ${index === 0 ? 'bg-amber-300/20 text-amber-200' : 'bg-white/5 text-white/45'}`}>{index + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-white/75">{row.username || 'Player'}</span>
                        <span className="text-[10px] font-bold tabular-nums text-white/45">{row.points} pts</span>
                        {row.user_id !== userId ? (
                          <button type="button" onClick={() => void sendChallenge(row.user_id)} disabled={loading} className="rounded-lg border border-white/10 px-2 py-1 text-[9px] font-bold text-white/55 hover:text-white">
                            Défier
                          </button>
                        ) : <Crown size={12} className="text-amber-200" />}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal>
            <div className="cpn-card cpn-quiet">
              <div className="cpn-card__pad">
                <p className="cpn-kicker"><Shield size={12} /> Comment ça marche</p>
                <div className="mt-3 space-y-2 text-[11px] leading-5 text-white/50">
                  <p><b className="text-white/75">1.</b> Choisissez un format et une mise.</p>
                  <p><b className="text-white/75">2.</b> Le salon se remplit, la partie démarre seule.</p>
                  <p><b className="text-white/75">3.</b> 10 questions, une réponse par question.</p>
                  <p><b className="text-white/75">4.</b> Le serveur classe, plafonne et crédite.</p>
                </div>
                <div className="mt-3 rounded-xl border border-amber-300/15 bg-amber-300/6 px-3 py-2 text-[10px] leading-4 text-amber-100/70">
                  Les mises sont des CP virtuels. Aucun retrait en argent réel n’est garanti par une partie.
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </div>
  );
}
