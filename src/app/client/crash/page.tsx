"use client";

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { 
  Loader2, ChevronLeft, Target, Hammer, Coins, Zap, Trophy, History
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

  return (
    <GameTableShell game="crash" title="Signal Growth" accent="amber" className="min-h-screen p-4 font-sans select-none">
      <div className="crash-overlay fixed inset-0 bg-rose-600 opacity-0 pointer-events-none z-50 transition-opacity" />

      {/* OVERLAY MAINTENANCE */}
      <AnimatePresence>
        {isMaintenance && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-xl flex items-center justify-center p-6 text-center"
          >
            <div className="max-w-xs space-y-6">
              <div className="w-24 h-24 bg-amber-500/10 border border-amber-500/20 rounded-full flex items-center justify-center mx-auto shadow-[0_0_50px_rgba(245,158,11,0.2)]">
                <Hammer className="text-amber-500 animate-bounce" size={40} />
              </div>
              <h2 className="text-3xl font-black italic uppercase tracking-tighter">Crash en <span className="text-amber-500">Pause</span></h2>
              <p className="text-slate-400 text-xs font-bold leading-relaxed italic">"{maintMsg}"</p>
              <button 
                onClick={() => router.push('/client/home')} 
                className="w-full py-4 bg-white/5 border border-white/10 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-white/10 transition-all active:scale-95"
              >
                Retour à l'accueil
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ENTÊTE AVEC RETOUR ET SOLDE */}
      <div className="mb-4 flex w-full max-w-lg items-center justify-between mx-auto">
        <button 
          onClick={() => router.push('/client/list')} 
          className="rounded-2xl border border-amber-400/20 bg-amber-400/10 p-3 text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.16)] active:scale-90 transition-all"
        >
          <ChevronLeft size={22} />
        </button>

        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-mono text-slate-300">
          <Trophy size={14} className="text-amber-400" />
          <span>{sessionGains >= 0 ? `+${sessionGains}` : sessionGains} CP</span>
        </div>
        
        <div className="flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-500/10 px-4 py-2 shadow-[0_0_20px_rgba(245,158,11,0.1)]">
            <Coins size={16} className="text-amber-300" />
            <span className="font-black tracking-tighter text-amber-200">{Math.floor(jetonsCP).toLocaleString()} CP</span>
        </div>
      </div>

      <main className="w-full max-w-lg space-y-4 mx-auto">
        
        {/* BANDEAU HISTORIQUE DES DERNIERS CRASHS */}
        <div className="flex items-center gap-2 overflow-x-auto py-1 px-2 bg-slate-950/60 border border-white/5 rounded-2xl no-scrollbar">
          <History size={14} className="text-slate-500 shrink-0 ml-1" />
          <div className="flex items-center gap-1.5">
            {history.length === 0 ? (
              <span className="px-2 text-[10px] text-slate-500">Aucun crash récent</span>
            ) : history.map((val, idx) => (
              <span 
                key={idx} 
                className={`text-[11px] font-black px-2.5 py-1 rounded-lg border ${
                  val >= 2.0 
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' 
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                }`}
              >
                {val.toFixed(2)}x
              </span>
            ))}
          </div>
        </div>

        {/* ZONE DE JEU */}
        <div 
          ref={gameBoxRef} 
          className="game-box relative flex h-80 flex-col items-center justify-center overflow-hidden rounded-[2.5rem] border border-amber-400/20 bg-slate-950/80 shadow-[0_0_60px_rgba(245,158,11,0.14)]"
        >
          <div 
            className="absolute inset-0 opacity-15" 
            style={{ 
              backgroundImage: 'linear-gradient(#f59e0b 1px, transparent 1px), linear-gradient(90deg, #f59e0b 1px, transparent 1px)', 
              backgroundSize: '30px 30px' 
            }} 
          />

          <div className="absolute bottom-4 w-full flex justify-center items-end pointer-events-none">
             <motion.div 
               style={{ height: `${Math.min((mult - 1.0) * 120, 240)}px` }} 
               className="w-2 bg-gradient-to-t from-amber-500 via-rose-500 to-red-600 rounded-t-full relative flex justify-center"
             >
                <div className="absolute -top-3 w-6 h-6 bg-amber-400 rounded-full blur-[2px] shadow-[0_0_15px_#f59e0b] flex items-center justify-center">
                   <div className="w-2 h-2 bg-white rounded-full" />
                </div>
             </motion.div>
          </div>

          <div className="relative z-10 flex flex-col items-center">
            <span className={`text-7xl font-black tracking-tighter ${status === 'crashed' ? 'text-rose-500' : 'text-amber-300'}`}>
              <AnimatedCounter value={Number(mult.toFixed(2))} suffix="x" className="text-7xl" accent="amber" />
            </span>
            
            {status === 'running' && (
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.3em] text-amber-400 animate-pulse mt-2">
                <Zap size={12} /> Vol Haute Difficulté...
              </div>
            )}

            {status === 'crashed' && (
              <div className="text-xs font-black uppercase tracking-widest text-rose-500 bg-rose-500/10 px-3 py-1 rounded-full border border-rose-500/20 mt-2">
                CRASH À {mult.toFixed(2)}x
              </div>
            )}
          </div>

          <AnimatePresence>
            {status === 'collected' && (
              <motion.div 
                initial={{ scale: 0.8, opacity: 0 }} 
                animate={{ scale: 1, opacity: 1 }} 
                exit={{ scale: 0.8, opacity: 0 }}
                className="win-display absolute inset-0 bg-emerald-950/80 backdrop-blur-md flex flex-col items-center justify-center z-20"
              >
                <div className="text-emerald-400 font-bold text-xs uppercase tracking-widest mb-1">Encaisse Réussie !</div>
                <div className="bg-gradient-to-r from-emerald-400 to-teal-300 text-black px-8 py-4 rounded-full font-black text-3xl shadow-[0_0_40px_rgba(16,185,129,0.5)]">
                   +{Math.floor(lockedBetRef.current * mult)} CP
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* PANNEAU DE CONTRÔLE */}
        <div className="relative z-10 space-y-4 rounded-[2.5rem] border border-white/10 bg-slate-950/70 p-5 shadow-[0_0_40px_rgba(245,158,11,0.08)]">
          
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                <Coins size={10} className="text-amber-400" /> Mise (CP)
              </label>
              <input 
                type="number" 
                value={bet} 
                onChange={e => setBet(Math.max(0, Number(e.target.value)))} 
                disabled={status === 'running'} 
                className="w-full bg-black/60 p-3.5 rounded-2xl border border-white/10 outline-none text-lg font-black text-center focus:border-amber-500/50 transition-colors disabled:opacity-50" 
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                <Target size={10} className="text-emerald-400" /> Auto-Stop (x)
              </label>
              <input 
                type="number" 
                step="0.1" 
                value={autoCashout} 
                onChange={e => setAutoCashout(Number(e.target.value))} 
                disabled={status === 'running'} 
                className="w-full bg-black/60 p-3.5 rounded-2xl border border-white/10 outline-none text-lg font-black text-center focus:border-emerald-500/50 transition-colors disabled:opacity-50" 
              />
            </div>
          </div>

          {status !== 'running' && (
            <div className="grid grid-cols-5 gap-1.5 pt-1">
              <button onClick={() => handleQuickBet(100)} className="py-1.5 rounded-xl bg-white/5 border border-white/10 text-[10px] font-bold text-slate-300 hover:bg-white/10 active:scale-95 transition-all">100</button>
              <button onClick={() => handleQuickBet(500)} className="py-1.5 rounded-xl bg-white/5 border border-white/10 text-[10px] font-bold text-slate-300 hover:bg-white/10 active:scale-95 transition-all">500</button>
              <button onClick={() => handleQuickBet('half')} className="py-1.5 rounded-xl bg-white/5 border border-white/10 text-[10px] font-bold text-slate-300 hover:bg-white/10 active:scale-95 transition-all">1/2</button>
              <button onClick={() => handleQuickBet('double')} className="py-1.5 rounded-xl bg-white/5 border border-white/10 text-[10px] font-bold text-amber-400 hover:bg-white/10 active:scale-95 transition-all">x2</button>
              <button onClick={() => handleQuickBet('max')} className="py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/30 text-[10px] font-black text-amber-300 hover:bg-amber-500/30 active:scale-95 transition-all">MAX</button>
            </div>
          )}

          <ProgressBar 
            value={Math.min(100, ((mult - 1.0) / 3.0) * 100)} 
            max={100} 
            label="Moteur de vol" 
            accent="amber" 
          />

          {status === 'running' ? (
            <button 
              onClick={() => collect()} 
              disabled={loading || isProcessingRef.current} 
              className="flex w-full items-center justify-center gap-2 rounded-[2rem] bg-gradient-to-r from-amber-400 via-emerald-400 to-emerald-500 py-5 text-2xl font-black text-black shadow-[0_0_35px_rgba(16,185,129,0.4)] transition-all active:scale-95 disabled:opacity-80"
            >
              {loading ? <Loader2 className="animate-spin" /> : `ENCAISSER @ ${Math.floor(lockedBetRef.current * mult)} CP`}
            </button>
          ) : (
            <button 
              onClick={start} 
              disabled={loading || isMaintenance || bet > jetonsCP || bet < 10} 
              className={`w-full rounded-[2rem] py-5 text-2xl font-black shadow-lg transition-all active:scale-95 ${
                bet > jetonsCP 
                  ? 'bg-slate-800 text-slate-500 border border-white/5 cursor-not-allowed' 
                  : status === 'crashed' 
                  ? 'bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow-[0_0_25px_rgba(244,63,94,0.3)]' 
                  : 'bg-gradient-to-r from-amber-400 to-emerald-400 text-black shadow-[0_0_25px_rgba(245,158,11,0.25)]'
              }`}
            >
              {loading ? (
                <Loader2 className="animate-spin mx-auto" />
              ) : bet > jetonsCP ? (
                "SOLDE INSUFFISANT"
              ) : status === 'crashed' ? (
                "REJOUER"
              ) : (
                "LANCER LE VOL"
              )}
            </button>
          )}
        </div>
      </main>
    </GameTableShell>
  );
}
