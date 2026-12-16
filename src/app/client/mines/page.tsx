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
    <GameTableShell game="mines" title="Mines Grid" accent="violet" className="arc2-game min-h-screen font-sans select-none">
      <div className="arc2-wrap arc2-rise">
        <header className="arc2-hud">
          <button onClick={() => router.push('/client/arcade')} className="arc2-hud__back" aria-label="Retour à l’arcade">
            <ChevronLeft size={20} />
          </button>
          <div className="arc2-hud__brand">
            <p>Night Circuit · Précision</p>
            <strong>Vault Grid</strong>
          </div>
          <div className="arc2-hud__balance"><Coins size={13} /> {Math.floor(jetonsCP).toLocaleString('fr-FR')} <small>CP</small></div>
        </header>

        <section className="arc2-stage" aria-label="Grille Vault">
          <div className="arc2-stage__inner">
            <div className="arc2-stage__top">
              <span className="arc2-stage__label">Coffre 5 × 5 · {mines} mines</span>
              <span className={`arc2-live ${status === 'playing' ? '' : 'opacity-50'}`}>{status === 'playing' ? 'En cours' : status === 'ended' ? 'Terminé' : 'Prêt'}</span>
            </div>

            <div className="arc2-kpis">
              <div className="arc2-kpi"><span>Multiplicateur</span><strong className="is-lime">{currentMult.toFixed(2)}x</strong></div>
              <div className="arc2-kpi"><span>Gain potentiel</span><strong>{Math.floor(serverPayout).toLocaleString('fr-FR')}</strong></div>
              <div className="arc2-kpi"><span>Temps</span><strong className={timeLeft <= 4 && status === 'playing' ? 'is-pink' : ''}>{status === 'playing' ? `${timeLeft}s` : '—'}</strong></div>
            </div>

            <div className="relative mt-3">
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
                    {effect.type === 'explosion' ? <div className="size-8 rounded-full border border-rose-300/70 bg-rose-400/25 shadow-[0_0_24px_rgba(255,113,139,.4)]" /> : <div className="grid size-8 place-items-center rounded-full bg-[rgba(184,245,106,.18)] text-[#d9ffb0]">✦</div>}
                  </motion.div>
                ))}
              </AnimatePresence>

              <div className="arc2-grid">
                {Array.from({ length: 25 }).map((_, i) => {
                  const mineAtEnd = status === 'ended' && revealedMinePositions.includes(i);
                  const safe = revealed.includes(i);
                  return (
                    <button
                      key={i}
                      onClick={() => void clickTile(i)}
                      disabled={status !== 'playing' || isProcessingRef.current}
                      className={`arc2-tile ${safe ? 'is-safe' : mineAtEnd ? 'is-mine' : status === 'ended' ? 'is-dim' : ''}`}
                      aria-label={`Case ${i + 1}`}
                    >
                      {safe ? <Gem size={17} /> : mineAtEnd ? <Bomb size={17} /> : <span className="text-[10px] font-black text-white/15">{String(i + 1).padStart(2, '0')}</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3">
              <div className="mb-1.5 flex items-center justify-between text-[8px] font-bold uppercase tracking-[0.14em] text-white/30">
                <span className="flex items-center gap-1"><ShieldAlert size={9} /> Survie {Math.round(safeProbability * 100)}%</span>
                <span>{riskLabel} · {riskPercent}% risque</span>
              </div>
              <div className="arc2-progress"><i style={{ width: `${Math.min(100, (revealed.length / Math.max(1, 25 - mines)) * 100)}%` }} /></div>
            </div>

            {cappedNotice ? <p className="arc2-toast">{cappedNotice}</p> : null}
          </div>
        </section>

        <section className="arc2-console" aria-label="Console Vault">
          <div className="arc2-segment" role="tablist" aria-label="Difficulté">
            {(['facile', 'intermédiaire', 'difficile'] as const).map((level) => (
              <button
                key={level}
                type="button"
                role="tab"
                aria-selected={difficulty === level}
                onClick={() => setDifficulty(level)}
                disabled={status === 'playing'}
                className={difficulty === level ? 'is-active' : ''}
              >
                {level === 'facile' ? 'Calme · 8' : level === 'intermédiaire' ? 'Risque · 12' : 'Extrême · 16'}
              </button>
            ))}
          </div>

          <div className="arc2-fields mt-2">
            <div className="arc2-field">
              <label><Coins size={10} /> Mise CP</label>
              <input
                type="number"
                value={bet}
                onChange={(event) => setBet(Math.max(25, Number(event.target.value)))}
                disabled={status === 'playing'}
                className="arc2-input"
                aria-label="Mise en CP"
              />
            </div>
            <div className="arc2-field">
              <label><TrendingUp size={10} /> Prochain palier</label>
              <div className="arc2-input flex items-center justify-center text-[var(--arc2-lime)]">{revealed.length}/{25 - mines}</div>
            </div>
          </div>

          <div className="arc2-kpis">
            <div className="arc2-kpi"><span>Cases sûres</span><strong className="is-lime">{revealed.length}</strong></div>
            <div className="arc2-kpi"><span>Combo</span><strong className="is-gold">{combo}</strong></div>
            <div className="arc2-kpi"><span>Mode</span><strong>{difficulty === 'facile' ? 'CALME' : difficulty === 'intermédiaire' ? 'RISQUE' : 'EXTRÊME'}</strong></div>
          </div>

          <button
            onClick={() => void (status === 'playing' ? cashout() : start())}
            disabled={loading || (status === 'playing' && revealed.length < 1) || (status !== 'playing' && (bet > jetonsCP || bet < 25))}
            className={`arc2-action ${status === 'playing' ? '' : ''}`}
          >
            {loading ? <Loader2 className="animate-spin" size={18} /> : status === 'playing' ? (
              revealed.length < 1 ? 'Révélez une case' : <><Lock size={16} /> Encaisser {Math.floor(serverPayout).toLocaleString('fr-FR')} CP</>
            ) : bet > jetonsCP ? 'Solde insuffisant' : bet < 25 ? 'Mise minimum 25 CP' : 'Ouvrir le coffre'}
          </button>

          {status === 'ended' ? (
            <button onClick={() => { setStatus('idle'); setRevealed([]); setTimeLeft(12); }} className="arc2-subaction">Nouvelle grille</button>
          ) : status === 'playing' ? (
            <button onClick={() => void cashout()} disabled={revealed.length < 1 || loading} className="arc2-subaction">Sécuriser maintenant</button>
          ) : (
            <p className="mt-2 text-center text-[8px] font-semibold uppercase tracking-[0.12em] text-white/25">Le serveur place les mines · 30 min maximum</p>
          )}
        </section>
      </div>
    </GameTableShell>
  );
}
