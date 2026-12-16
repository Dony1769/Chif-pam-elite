"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { motion, AnimatePresence } from 'framer-motion';
import { Gem, Bomb, Coins, Loader2, ChevronLeft, Zap, TrendingUp, ShieldAlert, Lock, Clock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { AnimatedCounter, ProgressBar } from '@/components/game/NeonGameShell';
import { GameTableShell } from '@/components/game/GameTableShell';

// --- HELPER HAPTIQUE SÉCURISÉ ---
const triggerHaptic = (): void => {
  if (typeof window !== 'undefined' && 'navigator' in window && 'vibrate' in navigator) {
    try {
      navigator.vibrate([10, 25, 10]);
    } catch {
      // Non supporté sur ce navigateur
    }
  }
};

type DifficultyLevel = 'facile' | 'intermédiaire' | 'difficile';

interface ParticleEffect {
  id: number;
  x: number;
  y: number;
  type: 'spark' | 'explosion';
}

export default function MinesElite() {
  const router = useRouter();

  // --- ÉTATS DU JEU ---
  const [bet, setBet] = useState<number>(100);
  const [jetonsCP, setJetonsCP] = useState<number>(0); 
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('intermédiaire');
  
  // Nombre de mines durci (Facile: 8, Intermédiaire: 12, Difficile: 16)
  const [mines, setMines] = useState<number>(12);
  const [status, setStatus] = useState<'idle' | 'playing' | 'ended'>('idle');
  const [revealed, setRevealed] = useState<number[]>([]);
  
  const [revealedMinePositions, setRevealedMinePositions] = useState<number[]>([]);
  const [serverMultiplier, setServerMultiplier] = useState<number>(1);
  const [serverPayout, setServerPayout] = useState<number>(0);
  const [cappedNotice, setCappedNotice] = useState<string | null>(null);

  const [loading, setLoading] = useState<boolean>(false);
  
  // Minuteur durci : 12 secondes
  const [timeLeft, setTimeLeft] = useState<number>(12);
  const [userId, setUserId] = useState<string | null>(null);
  const [combo, setCombo] = useState<number>(0);
  const [effects, setEffects] = useState<ParticleEffect[]>([]);

  // --- SYSTEME & MAINTENANCE ---
  const [isMounted, setIsMounted] = useState<boolean>(false);
  const [isMaintenance, setIsMaintenance] = useState<boolean>(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState<string>('');
  const [checkingSystem, setCheckingSystem] = useState<boolean>(true);
  const [initError, setInitError] = useState<string | null>(null);

  // --- REFS CRITIQUES DE SÉCURITÉ ---
  const lockedBetRef = useRef<number>(0);
  const ticketRef = useRef<string | null>(null);
  const isProcessingRef = useRef<boolean>(false);
  const lastTickTimeRef = useRef<number>(0);

  // Hydratation
  useEffect(() => {
    setIsMounted(true);
    return () => {
      setIsMounted(false);
    };
  }, []);

  // Synchronisation des mines selon le nouveau niveau de difficulté
  useEffect(() => {
    const counts: Record<DifficultyLevel, number> = { 
      facile: 8,          // Était 5
      intermédiaire: 12,  // Était 8
      difficile: 16       // Était 11
    };
    setMines(counts[difficulty]);
  }, [difficulty]);

  // Initialisation et chargement du profil
  useEffect(() => {
    let active = true;

    const initSystem = async (): Promise<void> => {
      try {
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError || !authData?.user) {
          if (active) router.push('/connexion');
          return;
        }

        if (active) setUserId(authData.user.id);

        const { data: profileData, error: profileErr } = await supabase
          .from('profiles')
          .select('jetons_cp')
          .eq('id', authData.user.id)
          .maybeSingle();

        if (profileErr) console.warn('Erreur chargement profil:', profileErr.message);
        if (active && profileData) {
          setJetonsCP(profileData.jetons_cp ?? 0);
        }

        const { data: settingsData, error: settingsErr } = await supabase
          .from('game_settings')
          .select('is_active, maintenance_msg')
          .eq('game_id', 'mines')
          .maybeSingle();

        if (settingsErr) console.warn('Erreur game_settings:', settingsErr.message);
        if (active && settingsData && settingsData.is_active === false) {
          setIsMaintenance(true);
          setMaintenanceMsg(settingsData.maintenance_msg || 'Maintenance en cours...');
        }

      } catch (err: unknown) {
        if (active) {
          const error = err as Error;
          console.error('Erreur init Mines:', error);
          setInitError(error?.message || 'Erreur lors de la connexion au service.');
        }
      } finally {
        if (active) setCheckingSystem(false);
      }
    };

    void initSystem();

    return () => {
      active = false;
    };
  }, [router]);


  const forfeit = useCallback(async (): Promise<void> => {
    if (!ticketRef.current) return;
    const { data, error } = await supabase.rpc('chifpam_mines_forfeit', { p_ticket_id: ticketRef.current });
    if (error) {
      setInitError(error.message);
      setTimeout(() => setInitError(null), 4000);
      return;
    }
    ticketRef.current = null;
    setJetonsCP(data?.balance ?? 0);
    setRevealedMinePositions(data?.positions ?? []);
    setRevealed([]);
    setServerMultiplier(0);
    setServerPayout(0);
    setStatus('ended');
  }, []);

  // Timer très strict de 12 secondes
  useEffect(() => {
    if (status !== 'playing') return;

    lastTickTimeRef.current = performance.now();

    const timer = setInterval(() => {
      const now = performance.now();
      const delta = Math.floor((now - lastTickTimeRef.current) / 1000);

      if (delta >= 1) {
        lastTickTimeRef.current = now;
        setTimeLeft(prev => {
          if (prev <= 1) {
            void forfeit();
            return 0;
          }
          return prev - 1;
        });
      }
    }, 250);

    return () => clearInterval(timer);
  }, [forfeit, status]);

  const addEffect = (type: 'spark' | 'explosion', index: number): void => {
    const row = Math.floor(index / 5);
    const col = index % 5;
    const x = col * 20 + 10;
    const y = row * 20 + 10;
    const id = Date.now() + Math.random();
    
    setEffects(prev => [...prev, { id, x, y, type }]);
    
    setTimeout(() => {
      if (isMounted) {
        setEffects(prev => prev.filter(effect => effect.id !== id));
      }
    }, 900);
  };

  const start = async (): Promise<void> => {
    if (isProcessingRef.current || isMaintenance || !userId || loading) return;
    triggerHaptic();

    const finalBet = Math.floor(bet);
    if (finalBet < 25 || finalBet > jetonsCP) return; // Seuil minimal relevé à 25 CP

    setLoading(true);
    isProcessingRef.current = true;

    try {
      lockedBetRef.current = finalBet;

      const { data, error } = await supabase.rpc('chifpam_mines_start', {
        p_bet: finalBet,
        p_mines: mines,
      });
      if (error) throw error;
      ticketRef.current = data.ticket_id;
      setJetonsCP(data.balance ?? 0);
      setRevealedMinePositions([]);
      setRevealed([]);
      setServerMultiplier(1);
      setServerPayout(finalBet);
      setCappedNotice(null);
      setCombo(0);
      setEffects([]);
      setTimeLeft(12);
      setStatus('playing');

    } catch (err: unknown) {
      const error = err as Error;
      console.error('Start game error:', error);
      setInitError(error?.message || 'Impossible de démarrer la partie.');
      setTimeout(() => setInitError(null), 4000);
    } finally {
      setLoading(false);
      isProcessingRef.current = false;
    }
  };

  const clickTile = async (i: number): Promise<void> => {
    if (status !== 'playing' || revealed.includes(i) || isProcessingRef.current) return;
    triggerHaptic();

    if (!ticketRef.current) return;
    isProcessingRef.current = true;
    try {
      const { data, error } = await supabase.rpc('chifpam_mines_reveal', {
        p_ticket_id: ticketRef.current,
        p_cell: i,
      });
      if (error) {
        setInitError(error.message);
        setTimeout(() => setInitError(null), 4000);
        return;
      }
      if (data?.closed) {
        setStatus('ended');
        setJetonsCP(data.balance ?? 0);
        setRevealedMinePositions(data.positions ?? []);
        setRevealed(data.revealed ?? []);
        ticketRef.current = null;
        return;
      }
      if (data?.hit) {
        addEffect('explosion', i);
        setCombo(0);
        setRevealedMinePositions(data.positions ?? []);
        setRevealed(data.revealed ?? []);
        setJetonsCP(data.balance ?? 0);
        setServerMultiplier(0);
        setServerPayout(0);
        setStatus('ended');
        ticketRef.current = null;
        return;
      }
      addEffect('spark', i);
      setCombo(prev => prev + 1);
      setRevealed(data.revealed ?? []);
      setServerMultiplier(Number(data.multiplier ?? 1));
      setServerPayout(Number(data.payout_cp ?? 0));
      setJetonsCP(data.balance ?? 0);
    } finally {
      isProcessingRef.current = false;
    }
  };

  const cashout = async (): Promise<void> => {
    if (status !== 'playing' || revealed.length < 1 || loading || !ticketRef.current) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('chifpam_mines_cashout', { p_ticket_id: ticketRef.current });
      if (error) {
        setInitError(error.message);
        setTimeout(() => setInitError(null), 4000);
        return;
      }
      ticketRef.current = null;
      setJetonsCP(data.balance ?? 0);
      setRevealedMinePositions(data.positions ?? []);
      setRevealed(data.revealed ?? []);
      setServerMultiplier(Number(data.multiplier ?? 0));
      setServerPayout(Number(data.payout_cp ?? 0));
      const computed = Number(data.computed_payout_cp ?? data.payout_cp ?? 0);
      const credited = Number(data.payout_cp ?? 0);
      setCappedNotice(
        computed > credited
          ? `Gain plafonné par la cagnotte : ${credited} CP crédités sur ${computed} CP calculés.`
          : null,
      );
      setStatus('ended');
    } finally {
      setLoading(false);
    }
  };

  const currentMult = serverMultiplier;
  const remainingSafe = Math.max(0, 25 - mines - revealed.length);
  const remainingTiles = Math.max(1, 25 - revealed.length);
  const safeProbability = remainingSafe / remainingTiles;
  const riskPercent = Math.min(100, Math.round((mines / remainingTiles) * 100));
  const riskLabel = riskPercent >= 55 ? 'Extrême' : riskPercent >= 35 ? 'Élevé' : 'Moyen';


  if (!isMounted || checkingSystem) {
    return (
      <div className="min-h-screen bg-[#050508] flex items-center justify-center p-4">
        <Loader2 className="text-violet-500 animate-spin" size={36} />
      </div>
    );
  }

  if (initError) {
    return (
      <div className="min-h-screen bg-[#050508] text-white p-4 flex flex-col items-center justify-center text-center font-black italic uppercase relative overflow-hidden">
        <div className="relative z-10 bg-[#0a0a0f] border border-red-500/20 p-6 sm:p-8 rounded-3xl shadow-2xl max-w-sm w-full">
          <ShieldAlert size={36} className="mx-auto text-red-500 mb-3" />
          <h1 className="text-xl sm:text-2xl text-red-500 mb-2">ERREUR SYSTÈME</h1>
          <p className="text-[10px] sm:text-xs text-slate-400 mb-6 italic">{initError}</p>
          <button onClick={() => window.location.reload()} className="w-full py-3 bg-white/5 border border-white/10 rounded-xl text-[10px] tracking-widest text-white hover:bg-white/10 transition-colors">
            RÉESSAYER
          </button>
        </div>
      </div>
    );
  }

  if (isMaintenance) {
    return (
      <div className="min-h-screen bg-[#050508] text-white p-4 flex flex-col items-center justify-center text-center font-black italic uppercase relative overflow-hidden">
        <div className="relative z-10 bg-[#0a0a0f] border border-amber-500/20 p-6 sm:p-8 rounded-3xl shadow-2xl max-w-sm w-full">
          <ShieldAlert size={36} className="mx-auto text-amber-500 mb-3" />
          <h1 className="text-xl sm:text-2xl text-amber-500 mb-2">MAINTENANCE</h1>
          <p className="text-[10px] sm:text-xs text-slate-400 mb-6 italic">{maintenanceMsg}</p>
          <button onClick={() => router.push('/client/list')} className="w-full py-3 bg-white/5 border border-white/10 rounded-xl text-[10px] tracking-widest text-white hover:bg-white/10 transition-colors">
            RETOUR
          </button>
        </div>
      </div>
    );
  }

  return (
    <GameTableShell game="mines" title="Mines Grid" accent="violet" className="min-h-screen px-3 sm:px-4 py-3 font-black italic uppercase flex flex-col items-center select-none pb-16">

      {/* BARRE SUPÉRIEURE */}
      <div className="mb-4 flex w-full max-w-md items-center justify-between gap-2">
        <button 
          onClick={() => router.push('/client/list')} 
          className="rounded-xl border border-violet-400/20 bg-violet-400/10 p-2.5 text-violet-200 shadow-[0_0_15px_rgba(167,139,250,0.15)] active:scale-95 transition-transform"
          aria-label="Retour"
        >
          <ChevronLeft size={20} />
        </button>
        
        <div className="flex items-center gap-1.5 rounded-full border border-violet-400/20 bg-violet-500/10 px-3 py-1.5 backdrop-blur-md">
          <Coins size={14} className="text-violet-300" />
          <span className="text-xs sm:text-sm font-black tracking-tighter text-violet-200">
            {Math.floor(jetonsCP).toLocaleString()} CP
          </span>
        </div>
      </div>

      <div className="w-full max-w-md space-y-3.5">
        
        {/* NIVEAU DE DIFFICULTÉ SÉLECTEUR */}
        <div className="flex gap-1.5 rounded-xl border border-white/10 bg-white/5 p-1 backdrop-blur-xl">
          {(['facile', 'intermédiaire', 'difficile'] as const).map((level) => (
            <button
              key={level}
              onClick={() => setDifficulty(level)}
              disabled={status === 'playing'}
              className={`flex-1 rounded-lg py-2 text-[9px] sm:text-[10px] transition-all ${
                difficulty === level 
                  ? 'bg-gradient-to-r from-violet-500 to-fuchsia-500 text-black shadow-[0_0_15px_rgba(167,139,250,0.25)]' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {level} ({level === 'facile' ? '8M' : level === 'intermédiaire' ? '12M' : '16M'})
            </button>
          ))}
        </div>

        {/* HUD - TABLEAU DE BORD EN PARALLELE DU JEU */}
        {status === 'playing' && (
          <div className="grid grid-cols-2 gap-2 animate-in fade-in zoom-in duration-200">
            <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-center backdrop-blur-xl">
              <p className="mb-0.5 flex items-center justify-center gap-1 text-[7px] sm:text-[8px] text-slate-400">
                <TrendingUp size={9}/> MULTIPLICATEUR (NIV. {revealed.length + 1})
              </p>
              <p className={`text-sm sm:text-base font-bold ${currentMult <= 1.0 ? 'text-emerald-300' : 'text-amber-300'}`}>
                <AnimatedCounter value={Number(currentMult.toFixed(2))} suffix="X" accent={currentMult <= 1.0 ? 'emerald' : 'amber'} />
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-center backdrop-blur-xl">
              <p className="mb-0.5 flex items-center justify-center gap-1 text-[7px] sm:text-[8px] text-slate-400">
                <Zap size={9}/> GAIN POTENTIEL
              </p>
              <p className="text-sm sm:text-base font-bold text-white">
                <AnimatedCounter value={Math.floor(serverPayout)} />
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-center backdrop-blur-xl">
              <p className="mb-0.5 flex items-center justify-center gap-1 text-[7px] sm:text-[8px] text-slate-400">
                <ShieldAlert size={9}/> RISQUE
              </p>
              <p className={`text-xs sm:text-sm font-bold ${riskLabel === 'Extrême' || riskLabel === 'Élevé' ? 'text-rose-400' : 'text-amber-300'}`}>
                {riskLabel} · {riskPercent}%
              </p>
            </div>

            <div className={`rounded-xl border p-2.5 text-center transition-all ${timeLeft <= 4 ? 'animate-pulse border-rose-500 bg-rose-500/20' : 'border-white/10 bg-white/5'}`}>
              <p className="text-[7px] sm:text-[8px] text-slate-400 mb-0.5 flex items-center justify-center gap-1">
                <Clock size={9}/> TEMPS
              </p>
              <p className={`text-xs sm:text-sm font-bold ${timeLeft <= 4 ? 'text-rose-500' : 'text-white'}`}>{timeLeft}S</p>
            </div>

            <div className="col-span-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-center backdrop-blur-xl">
              <div className="mb-1 flex items-center justify-between text-[7px] sm:text-[8px] uppercase tracking-wider text-slate-400">
                <span>Chance de Survie</span>
                <span className="text-violet-300">{Math.round(safeProbability * 100)}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full border border-white/10 bg-white/10">
                <motion.div 
                  initial={{ width: 0 }} 
                  animate={{ width: `${Math.round(safeProbability * 100)}%` }} 
                  transition={{ duration: 0.35 }} 
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-500" 
                />
              </div>
            </div>
          </div>
        )}

        {/* ZONE DE MISE & ACTION */}
        <div className="relative z-10 space-y-3 rounded-3xl border border-white/10 bg-slate-950/60 p-4 shadow-[0_0_30px_rgba(167,139,250,0.1)]">
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5">
            <Coins className="text-emerald-500" size={18} />
            <input 
              type="number" 
              value={bet} 
              onChange={(e) => setBet(Math.max(25, Number(e.target.value)))}
              disabled={status === 'playing'}
              className="bg-transparent flex-1 outline-none text-lg sm:text-xl text-emerald-500 font-bold placeholder-emerald-900 disabled:opacity-50"
            />
          </div>

          <ProgressBar value={Math.min(100, (revealed.length / Math.max(1, 25 - mines)) * 100)} max={100} label="Progression Sans Mine" accent="violet" />

          <button 
            onClick={status === 'playing' ? cashout : start}
            disabled={loading || (status === 'playing' && revealed.length < 1) || (status !== 'playing' && (bet > jetonsCP || bet < 25))}
            className={`flex w-full flex-col items-center justify-center rounded-2xl py-3.5 sm:py-4 text-lg sm:text-xl font-black shadow-lg transition-all active:scale-95 ${
              status === 'playing' 
              ? (revealed.length < 1 ? 'cursor-not-allowed bg-slate-800 text-slate-500' : 'bg-gradient-to-r from-amber-400 to-orange-500 text-black shadow-amber-500/20') 
              : 'bg-gradient-to-r from-violet-500 to-fuchsia-500 text-black shadow-violet-500/20'
            }`}
          >
            {loading ? <Loader2 className="animate-spin" size={22} /> : status === 'playing' ? (
              <>
                <span>ENCAISSER</span>
                {currentMult > 1.0 ? (
                  <span className="text-[9px] bg-black/20 px-2 py-0.5 rounded text-white flex items-center gap-1 mt-0.5">
                    <ShieldAlert size={9}/> DANGER
                  </span>
                ) : (
                  <span className="text-[9px] bg-black/20 px-2 py-0.5 rounded text-white flex items-center gap-1 mt-0.5">
                    <Lock size={9}/> SÉCURISÉ
                  </span>
                )}
              </>
            ) : (bet > jetonsCP ? "SOLDE INSUFFISANT" : bet < 25 ? "MIN. 25 CP" : "JOUER")}
          </button>
        </div>

        {/* GRILLE DU JEU 5x5 */}
        <div className="relative w-full aspect-square">
          <AnimatePresence>
            {effects.map(effect => (
              <motion.div
                key={effect.id}
                initial={{ opacity: 0, scale: 0.4 }}
                animate={{ opacity: [0, 1, 0], scale: [0.4, 1.25, 1.4], y: [0, -6, 12] }}
                exit={{ opacity: 0, scale: 0.2 }}
                transition={{ duration: 0.9, ease: 'easeOut' }}
                className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${effect.x}%`, top: `${effect.y}%` }}
              >
                {effect.type === 'explosion' ? (
                  <div className="relative flex h-8 w-8 items-center justify-center">
                    <div className="absolute inset-0 rounded-full border border-rose-400/70" />
                    <div className="absolute h-5 w-5 rounded-full bg-rose-500/40 blur-xl" />
                    <div className="absolute h-3 w-3 rounded-full bg-amber-300/80" />
                  </div>
                ) : (
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400/20 text-base text-emerald-300 shadow-[0_0_15px_rgba(52,211,153,0.35)]">✦</div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>

          <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5 h-full w-full">
            {Array.from({ length: 25 }).map((_, i) => {
              const isMineRevealedAtEnd = status === 'ended' && revealedMinePositions.includes(i);

              return (
                <button
                  key={i}
                  onClick={() => void clickTile(i)}
                  disabled={status !== 'playing' || isProcessingRef.current}
                  className={`relative aspect-square overflow-hidden rounded-xl sm:rounded-2xl border transition-all flex items-center justify-center ${
                    revealed.includes(i) 
                    ? 'border-emerald-400/40 bg-emerald-500/10 shadow-[0_0_12px_rgba(16,185,129,0.2)]' 
                    : isMineRevealedAtEnd
                    ? 'z-20 scale-105 border-rose-400 bg-rose-600 shadow-md shadow-rose-500/50'
                    : 'border-white/10 bg-white/5 active:bg-white/10'
                  }`}
                >
                  {revealed.includes(i) && (
                    <Gem className="text-emerald-400 w-5 h-5 sm:w-7 sm:h-7 animate-in zoom-in duration-300" />
                  )}
                  {isMineRevealedAtEnd && (
                    <Bomb className="text-white w-5 h-5 sm:w-7 sm:h-7 animate-in bounce-in duration-500" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* FIN DE PARTIE - REJOUER */}
        {status === 'ended' && (
          <div className="w-full animate-in fade-in slide-in-from-bottom-2 duration-300">
            {cappedNotice ? (
              <p className="mb-2 rounded-xl border border-amber-300/20 bg-amber-300/10 px-3 py-2 text-[10px] font-semibold text-amber-200">
                {cappedNotice}
              </p>
            ) : null}
            <button 
              onClick={() => { setStatus('idle'); setRevealed([]); setTimeLeft(12); }}
              className="w-full py-4 bg-gradient-to-r from-violet-500 to-fuchsia-500 text-black border border-violet-400/30 rounded-xl text-xs font-black tracking-widest transition-all shadow-[0_0_20px_rgba(167,139,250,0.3)] active:scale-95"
            >
              REJOUER UNE PARTIE
            </button>
          </div>
        )}
      </div>
    </GameTableShell>
  );
}
