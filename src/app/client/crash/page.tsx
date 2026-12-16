"use client";

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { 
  Loader2, ChevronLeft, Target, Hammer, Coins, Zap, Trophy, History, ShieldCheck
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import gsap from 'gsap';
import { AnimatedCounter, ProgressBar } from '@/components/game/NeonGameShell';
import { GameTableShell } from '@/components/game/GameTableShell';
import { useAppFeedback } from '@/components/ui/AppFeedbackProvider';

// --- TYPES TYPÉS STRICTEMENT ---
type GameStatus = 'idle' | 'running' | 'crashed' | 'collected';

interface ProfileData {
  jetons_cp: number;
}

interface GameSettingData {
  is_active: boolean;
  maintenance_msg: string | null;
}

// Retours de la fonction RPC Supabase
interface RpcCreateGameResponse {
  success: boolean;
  message?: string;
  game_id?: string;
  balance?: number;
  started_at?: string;
}

interface RpcStatusResponse {
  status: 'running' | 'crashed' | 'collected';
  crashed: boolean;
  collected: boolean;
  multiplier: number;
  crash_point?: number;
  payout?: number;
}

interface RpcCashoutResponse {
  success: boolean;
  message?: string;
  crashed?: boolean;
  crash_point?: number;
  payout?: number;
  multiplier?: number;
  balance?: number;
}

// Helper Haptique sécurisé
const triggerHaptic = (pattern: number[] = [8, 20, 8]): void => {
  if (typeof window !== 'undefined' && 'navigator' in window && 'vibrate' in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignorer si bloqué ou non supporté par le navigateur
    }
  }
};

export default function CrashElite() {
  const { notify } = useAppFeedback();
  const router = useRouter();
  
  // --- ÉTATS ---
  const [bet, setBet] = useState<number>(100); 
  const [jetonsCP, setJetonsCP] = useState<number>(0); 
  const [autoCashout, setAutoCashout] = useState<number>(2.0);
  const [mult, setMult] = useState<number>(1.0); 
  const [status, setStatus] = useState<GameStatus>('idle');
  const [loading, setLoading] = useState<boolean>(false);
  const [gameId, setGameId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  // Historique & Stats de session
  const [history, setHistory] = useState<number[]>([]);
  const [sessionGains, setSessionGains] = useState<number>(0);
  const [lastPayout, setLastPayout] = useState<number>(0);

  const [isMaintenance, setIsMaintenance] = useState<boolean>(false);
  const [maintMsg, setMaintMsg] = useState<string>("");

  // REFS TECHNIQUE & SÉCURITÉ
  const multRef = useRef<number>(1.0);
  const requestRef = useRef<number | null>(null);
  const pollRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const gameBoxRef = useRef<HTMLDivElement>(null);
  
  const lockedBetRef = useRef<number>(0);
  const isProcessingRef = useRef<boolean>(false);

  // --- INITIALISATION ---
  useEffect(() => {
    let isMounted = true;

    const init = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || !isMounted) return;
        setUserId(user.id);

        // Charger le profil utilisateur
        const { data: profile } = await supabase
          .from('profiles')
          .select('jetons_cp')
          .eq('id', user.id)
          .single<ProfileData>();
          
        if (profile && isMounted) {
          setJetonsCP(Number(profile.jetons_cp) || 0);
        }
        
        // Charger l'état de maintenance du jeu
        const { data: setting } = await supabase
          .from('game_settings')
          .select('is_active, maintenance_msg')
          .eq('game_id', 'crash')
          .single<GameSettingData>();

        if (setting && !setting.is_active && isMounted) {
          setIsMaintenance(true);
          setMaintMsg(setting.maintenance_msg || "Maintenance en cours.");
        }

        // Charger l'historique public récent (RPC sans identité)
        const { data: recentGames } = await supabase.rpc('chifpam_crash_history', { p_limit: 6 });
        if (Array.isArray(recentGames) && recentGames.length > 0 && isMounted) {
          setHistory(recentGames.map((g: { crash_point: number }) => Number(g.crash_point || 1.0)));
        }
      } catch (error) {
        console.error("Erreur lors de l'initialisation du jeu:", error);
      }
    };

    init();

    return () => {
      isMounted = false;
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      if (pollRef.current) window.clearInterval(pollRef.current);
      if (gameBoxRef.current) gsap.killTweensOf(gameBoxRef.current);
    };
  }, []);


  // --- ANIMATION DE CRASH VISUEL ---
  const triggerCrashAnimation = useCallback(() => {
    if (!gameBoxRef.current) return;
    triggerHaptic([40, 60, 40, 80, 120]);
    
    const ctx = gsap.context(() => {
      gsap.to(".game-box", { 
        x: -12, duration: 0.03, repeat: 9, yoyo: true,
        onComplete: () => { gsap.set(".game-box", { x: 0 }); }
      });
      gsap.to(".crash-overlay", { opacity: 0.6, duration: 0.06, yoyo: true, repeat: 4 });
    }, gameBoxRef);

    return () => ctx.revert();
  }, []);

  // --- FONCTION ENCAISSER (CASHOUT) ---
  const collect = useCallback(async () => {
    if (status !== 'running' || !gameId || loading || isProcessingRef.current || !userId) return;

    isProcessingRef.current = true;
    setLoading(true);

    if (requestRef.current) {
      cancelAnimationFrame(requestRef.current);
      requestRef.current = null;
    }
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }

    try {
      // Le serveur recalcule le multiplicateur depuis son propre horodatage.
      const { data, error: rpcErr } = await supabase.rpc('chifpam_crash_cashout', {
        p_game_id: gameId
      });

      const result = data as RpcCashoutResponse | null;

      if (rpcErr) {
        throw new Error(rpcErr.message || "Erreur de validation de l'encaissement.");
      }

      if (!result?.success) {
        if (result?.crashed) {
          const crashPoint = Number(result.crash_point ?? multRef.current);
          setMult(crashPoint);
          multRef.current = crashPoint;
          setStatus('crashed');
          setHistory(prev => [crashPoint, ...prev].slice(0, 6));
          triggerCrashAnimation();
          notify(result.message || "Le vol a crashé avant l'encaissement.", 'warning');
          return;
        }
        throw new Error(result?.message || "Le vol a crashé avant l'encaissement.");
      }

      const payout = Number(result.payout ?? 0);
      const netGain = payout - lockedBetRef.current;
      const expected = Math.floor(lockedBetRef.current * Number(result.multiplier ?? 1));

      triggerHaptic([10, 30, 20, 60]);
      setJetonsCP(prev => Number(result.balance ?? (prev + payout)));
      setSessionGains(prev => prev + netGain);
      setLastPayout(payout);
      setMult(Number(result.multiplier ?? multRef.current));
      setStatus('collected');
      if (payout < expected) {
        notify('Gain plafonné : le budget de récompenses est épuisé. Seule la mise est rendue.', 'warning');
      } else if (netGain > 0) {
        notify(`+${netGain} CP encaissés.`, 'success');
      }

    } catch (e: unknown) {
      const errMessage = e instanceof Error ? e.message : "Erreur lors du retrait.";
      console.error(e);
      notify(errMessage, 'danger');
    } finally {
      setLoading(false);
      isProcessingRef.current = false;
    }
  }, [status, gameId, loading, userId, triggerCrashAnimation]);

  // --- ÉTAT SERVEUR (le crash n'est jamais décidé par le navigateur) ---
  const pollStatus = useCallback(async (id: string) => {
    const { data, error } = await supabase.rpc('chifpam_crash_status', { p_game_id: id });
    if (error) return;
    const result = data as RpcStatusResponse | null;
    if (!result) return;

    if (result.crashed) {
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
        requestRef.current = null;
      }
      const crashPoint = Number(result.crash_point ?? result.multiplier ?? 1);
      setMult(crashPoint);
      multRef.current = crashPoint;
      setStatus('crashed');
      setHistory(prev => [crashPoint, ...prev].slice(0, 6));
      triggerCrashAnimation();
    } else if (result.collected) {
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    } else if (typeof result.multiplier === 'number') {
      multRef.current = result.multiplier;
    }
  }, [triggerCrashAnimation]);

  // --- BOUCLE D'AFFICHAGE (le serveur reste l'arbitre) ---
  const gameLoop = useCallback((time: number) => {
    if (!startTimeRef.current) startTimeRef.current = time;
    const elapsed = (time - startTimeRef.current) / 1000;

    const currentMult = Math.max(1.0, Number((1.0 + Math.pow(elapsed / 2, 2.2)).toFixed(2)));

    if (autoCashout >= 1.01 && currentMult >= autoCashout) {
      setMult(autoCashout);
      multRef.current = autoCashout;
      collect();
    } else {
      multRef.current = currentMult;
      setMult(currentMult);
      requestRef.current = requestAnimationFrame(gameLoop);
    }
  }, [autoCashout, collect]);

  // --- DÉMARRER UNE PARTIE ---
  const start = async () => {
    if (isMaintenance || !userId || loading || status === 'running') return;
    
    const finalBet = Math.floor(bet);
    if (finalBet > jetonsCP || finalBet < 10) {
      notify("Mise invalide (minimum 10 CP).", 'warning');
      return;
    }

    triggerHaptic([15, 10]);
    setLoading(true);
    isProcessingRef.current = true;
    setStatus('idle');
    setLastPayout(0);
    setMult(1.0); 
    multRef.current = 1.0;
    startTimeRef.current = null;

    try {
      lockedBetRef.current = finalBet;

      // Appel RPC Supabase
      const { data, error: rpcErr } = await supabase.rpc('chifpam_crash_start', {
        p_bet: finalBet
      });

      const res = data as RpcCreateGameResponse | null;

      if (rpcErr || !res?.success || !res.game_id) {
        throw new Error(res?.message || "Erreur d'initialisation de la partie.");
      }

      setJetonsCP(Number(res.balance ?? Math.max(0, jetonsCP - finalBet)));
      setGameId(res.game_id);
      setMult(1.0);
      multRef.current = 1.0;
      startTimeRef.current = null;
      setStatus('running');
      isProcessingRef.current = false;
      setLoading(false);

      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(() => void pollStatus(res.game_id as string), 700);
      requestRef.current = requestAnimationFrame(gameLoop);

    } catch (error: unknown) {
      const errMessage = error instanceof Error ? error.message : "Erreur technique au lancement.";
      console.error(error);
      notify(errMessage, 'danger');
      setLoading(false);
      isProcessingRef.current = false;
    }
  };

  // --- RACCOURCIS DE MISE RAPIDE ---
  const handleQuickBet = (action: 'half' | 'double' | 'max' | number) => {
    if (status === 'running') return;
    triggerHaptic([5]);
    if (typeof action === 'number') {
      setBet(action);
    } else if (action === 'half') {
      setBet(prev => Math.max(10, Math.floor(prev / 2)));
    } else if (action === 'double') {
      setBet(prev => Math.min(jetonsCP, prev * 2));
    } else if (action === 'max') {
      setBet(Math.max(10, jetonsCP));
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'Space' && status === 'running') {
        event.preventDefault();
        void collect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [collect, status]);

  return (
    <GameTableShell game="crash" title="Signal Growth" accent="amber" className="arc2-game min-h-screen font-sans select-none">
      <div className="crash-overlay pointer-events-none fixed inset-0 z-50 bg-rose-600 opacity-0 transition-opacity" />

      <AnimatePresence>
        {isMaintenance && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-6 text-center backdrop-blur-xl"
          >
            <div className="arc2-panel arc2-panel__pad max-w-xs">
              <div className="mx-auto grid size-20 place-items-center rounded-3xl border border-amber-300/20 bg-amber-300/10 text-amber-200">
                <Hammer className="animate-bounce" size={34} />
              </div>
              <h2 className="arc2-title mt-5">Signal en pause.</h2>
              <p className="arc2-copy">{maintMsg}</p>
              <button onClick={() => router.push('/client/arcade')} className="arc2-action is-ghost mt-5">Retour à l’arcade</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="arc2-wrap arc2-rise">
        <header className="arc2-hud">
          <button onClick={() => router.push('/client/arcade')} className="arc2-hud__back" aria-label="Retour à l’arcade">
            <ChevronLeft size={20} />
          </button>
          <div className="arc2-hud__brand">
            <p>Night Circuit · Analyse</p>
            <strong>Signal Growth</strong>
          </div>
          <div className="arc2-hud__balance">
            <Coins size={13} />
            {Math.floor(jetonsCP).toLocaleString('fr-FR')} <small>CP</small>
          </div>
        </header>

        <section ref={gameBoxRef} className="arc2-stage game-box" aria-label="Terrain Signal Growth">
          <div className="arc2-stage__inner">
            <div className="arc2-stage__top">
              <span className="arc2-stage__label">Télémétrie · vol {status === 'running' ? 'actif' : status === 'crashed' ? 'rompu' : 'prêt'}</span>
              <span className={`arc2-live ${status === 'running' ? '' : 'opacity-50'}`}>{status === 'running' ? 'En vol' : 'Standby'}</span>
            </div>

            <div className="arc2-orbit">
              <span className="arc2-orbit__ring" aria-hidden="true" />
              <span className="arc2-orbit__ring" aria-hidden="true" />
              <span className="arc2-orbit__ring" aria-hidden="true" />
              <div
                className="arc2-orbit__beam"
                style={{ height: `${Math.max(18, Math.min((mult - 1) * 150, 230))}px` }}
                aria-hidden="true"
              />
              <div className="arc2-orbit__core">
                <div className={`arc2-multiplier ${status === 'crashed' ? 'is-crashed' : status === 'collected' ? 'is-win' : ''}`}>
                  {mult.toFixed(2)}<span className="text-[0.34em] align-top">x</span>
                </div>
                <div className="arc2-orbit__caption">
                  {status === 'running' ? `Auto-stop ${autoCashout.toFixed(2)}x · ${Math.floor(lockedBetRef.current * mult)} CP` : status === 'crashed' ? `Signal perdu à ${mult.toFixed(2)}x` : status === 'collected' ? 'Encaissement validé' : 'Prêt pour le prochain vol'}
                </div>
              </div>

              <AnimatePresence>
                {status === 'collected' && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    className="win-display absolute inset-0 z-20 grid place-items-center bg-[#03110d]/85 backdrop-blur-md"
                  >
                    <div className="text-center">
                      <p className="arc2-kicker is-lime">Encaissement confirmé</p>
                      <p className="mt-2 text-4xl font-black tracking-tighter text-[var(--arc2-lime)]">+{lastPayout.toLocaleString('fr-FR')}</p>
                      <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.2em] text-white/40">CP crédités</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="arc2-history" aria-label="Derniers signaux">
              <History size={13} className="shrink-0 text-white/30" />
              {history.length === 0 ? (
                <span className="arc2-history__chip">Aucun signal</span>
              ) : history.map((value, index) => (
                <span key={`${value}-${index}`} className={`arc2-history__chip ${value >= 2 ? 'is-high' : 'is-low'}`}>{value.toFixed(2)}x</span>
              ))}
            </div>
          </div>
        </section>

        <section className="arc2-console" aria-label="Console de mise">
          <div className="arc2-fields">
            <div className="arc2-field">
              <label><Coins size={10} /> Mise CP</label>
              <input
                type="number"
                value={bet}
                onChange={(event) => setBet(Math.max(0, Number(event.target.value)))}
                disabled={status === 'running'}
                className="arc2-input"
                aria-label="Mise en CP"
              />
            </div>
            <div className="arc2-field">
              <label><Target size={10} /> Auto-stop</label>
              <input
                type="number"
                step="0.1"
                value={autoCashout}
                onChange={(event) => setAutoCashout(Number(event.target.value))}
                disabled={status === 'running'}
                className="arc2-input"
                aria-label="Multiplicateur auto-stop"
              />
            </div>
          </div>

          {status !== 'running' && (
            <div className="arc2-quick">
              <button onClick={() => handleQuickBet(100)}>100</button>
              <button onClick={() => handleQuickBet(500)}>500</button>
              <button onClick={() => handleQuickBet('half')}>1/2</button>
              <button onClick={() => handleQuickBet('double')}>×2</button>
              <button onClick={() => handleQuickBet('max')} className="is-hot">MAX</button>
            </div>
          )}

          <div className="arc2-kpis">
            <div className="arc2-kpi"><span>Gain visé</span><strong className="is-lime">{Math.floor(bet * (status === 'running' ? mult : autoCashout)).toLocaleString('fr-FR')}</strong></div>
            <div className="arc2-kpi"><span>Session</span><strong className={sessionGains >= 0 ? 'is-lime' : 'is-pink'}>{sessionGains >= 0 ? '+' : ''}{sessionGains.toLocaleString('fr-FR')}</strong></div>
            <div className="arc2-kpi"><span>Vol</span><strong>{status === 'running' ? 'LIVE' : status === 'crashed' ? 'RUPT' : status === 'collected' ? 'SAFE' : 'PRÊT'}</strong></div>
          </div>

          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between text-[8px] font-bold uppercase tracking-[0.14em] text-white/30">
              <span className="flex items-center gap-1"><Zap size={9} /> Moteur de vol</span>
              <span>{Math.min(100, Math.round(((mult - 1) / 3) * 100))}%</span>
            </div>
            <div className="arc2-progress"><i style={{ width: `${Math.min(100, ((mult - 1) / 3) * 100)}%` }} /></div>
          </div>

          {status === 'running' ? (
            <button onClick={() => void collect()} disabled={loading || isProcessingRef.current} className="arc2-action">
              {loading ? <Loader2 className="animate-spin" size={18} /> : <><ShieldCheck size={17} /> Encaisser {Math.floor(lockedBetRef.current * mult).toLocaleString('fr-FR')} CP</>}
            </button>
          ) : (
            <button
              onClick={() => void start()}
              disabled={loading || isMaintenance || bet > jetonsCP || bet < 10}
              className="arc2-action"
            >
              {loading ? <Loader2 className="animate-spin" size={18} /> : bet > jetonsCP ? 'Solde insuffisant' : bet < 10 ? 'Mise minimum 10 CP' : status === 'crashed' ? 'Relancer le signal' : 'Lancer le signal'}
            </button>
          )}
          <button onClick={() => handleQuickBet('max')} disabled={status === 'running'} className="arc2-subaction">Tout miser · {Math.floor(jetonsCP).toLocaleString('fr-FR')} CP</button>
        </section>
      </div>
    </GameTableShell>
  );
}
