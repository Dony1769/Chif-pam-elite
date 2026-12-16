"use client";

import React, { useState, useEffect, useCallback, Suspense, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import { useRouter, useSearchParams } from 'next/navigation';
import { 
  Fingerprint, 
  ShieldCheck, 
  ShieldX, 
  ChevronLeft, 
  Loader2, 
  Coins, 
  Zap, 
  Sparkles,
  AlertTriangle
} from 'lucide-react';
import { resolveGameEconomy } from '@/lib/game-economy';
import { AnimatedCounter, ProgressBar } from '@/components/game/NeonGameShell';
import { GameTableShell } from '@/components/game/GameTableShell';
import { useAppFeedback } from '@/components/ui/AppFeedbackProvider';
import { startCpGame, settleCpGame } from '@/lib/cp-game';

// --- TYPAGES TYPESCRIPT STRICTS ---
interface UserProfile {
  id: string;
  jetons_cp: number;
}

interface GameSettings {
  is_active: boolean;
  maintenance_msg: string | null;
}

interface BiometricGameRecord {
  id: string;
  user_id: string;
  mise_cp: number;
  is_active: boolean;
  gain_cp?: number;
}

type GameStatus = 
  | 'idle' 
  | 'showing' 
  | 'input' 
  | 'lost' 
  | 'won' 
  | 'loading' 
  | 'maintenance';

// --- GESTIONNAIRE AUDIO OPTIMISÉ ---
class SoundController {
  private static audioCtx: AudioContext | null = null;

  private static getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const AudioCtxClass = window.AudioContext || (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxClass) {
        this.audioCtx = new AudioCtxClass();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  public static play(type: 'click' | 'success' | 'fail' | 'cashout' | 'scan') {
    try {
      const ctx = this.getContext();
      if (!ctx) return;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      const now = ctx.currentTime;

      switch (type) {
        case 'click':
          osc.type = 'sine';
          osc.frequency.setValueAtTime(600, now);
          osc.frequency.exponentialRampToValueAtTime(880, now + 0.05);
          gain.gain.setValueAtTime(0.15, now);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.05);
          osc.start(now);
          osc.stop(now + 0.05);
          break;

        case 'scan':
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(300, now);
          osc.frequency.linearRampToValueAtTime(500, now + 0.1);
          gain.gain.setValueAtTime(0.1, now);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
          osc.start(now);
          osc.stop(now + 0.1);
          break;

        case 'success':
          osc.type = 'sine';
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.setValueAtTime(659.25, now + 0.08);
          osc.frequency.setValueAtTime(783.99, now + 0.16);
          gain.gain.setValueAtTime(0.2, now);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
          osc.start(now);
          osc.stop(now + 0.3);
          break;

        case 'fail':
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(180, now);
          osc.frequency.linearRampToValueAtTime(110, now + 0.3);
          gain.gain.setValueAtTime(0.3, now);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
          osc.start(now);
          osc.stop(now + 0.3);
          break;

        case 'cashout':
          osc.type = 'sine';
          osc.frequency.setValueAtTime(440, now);
          osc.frequency.exponentialRampToValueAtTime(880, now + 0.2);
          gain.gain.setValueAtTime(0.25, now);
          gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
          osc.start(now);
          osc.stop(now + 0.4);
          break;
      }
    } catch {
      // Ignorer si l'audio est bloqué par le navigateur
    }
  }
}

const triggerHapticFeedback = (pattern: number | number[] = [10, 30, 10]) => {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Vibration non supportée
    }
  }
};

function BiometricGameContent() {
  const { notify } = useAppFeedback();
  const router = useRouter();
  const searchParams = useSearchParams();
  const challengeId = searchParams.get('challengeId');
  const challengeFee = searchParams.get('fee');

  // --- ÉTATS COMPOSANT ---
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [status, setStatus] = useState<GameStatus>('loading');
  const [maintenanceMsg, setMaintenanceMsg] = useState<string>("Protocole de sécurité en cours...");
  
  const [betCP, setBetCP] = useState<number>(100);
  const [multiplier, setMultiplier] = useState<number>(0.5);
  const [gridSize, setGridSize] = useState<number>(5); // Difficulté : Démarrage direct sur grille 5x5
  const [pattern, setPattern] = useState<number[]>([]);
  const [userPattern, setUserPattern] = useState<number[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [gameId, setGameId] = useState<string | null>(null);
  
  // Temps d'affichage réduit à 650ms au lieu de 1000ms
  const [displayTime, setDisplayTime] = useState<number>(650); 
  // Temps de saisie réduit à 5 secondes au lieu de 10 secondes
  const [sessionTimer, setSessionTimer] = useState<number>(5); 
  const [sessionsSolved, setSessionsSolved] = useState<number>(0);
  const [combo, setCombo] = useState<number>(1);
  const [shakeGrid, setShakeGrid] = useState<boolean>(false);

  // --- REFS POUR ACCÈS ATOMIQUE ---
  const lockedBetRef = useRef<number>(0);
  const ticketRef = useRef<string | null>(null);
  const isProcessingRef = useRef<boolean>(false);
  const gameStateRef = useRef({ multiplier: 0.5, gameId: null as string | null, sessionsSolved: 0 });

  useEffect(() => {
    gameStateRef.current = { multiplier, gameId, sessionsSolved };
  }, [multiplier, gameId, sessionsSolved]);

  // VÉRIFICATION MAINTENANCE ET CHARGEMENT DU PROFIL
  const checkAccess = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('game_settings')
        .select('is_active, maintenance_msg')
        .eq('game_id', 'biometric')
        .maybeSingle<GameSettings>();

      if (data && !data.is_active) {
        setMaintenanceMsg(data.maintenance_msg || "Serveurs en maintenance.");
        setStatus('maintenance');
      } else { 
        setStatus('idle'); 
        if (challengeId && challengeFee) {
          const parsedFee = Math.max(25, Math.floor(Number(challengeFee)));
          setBetCP(isNaN(parsedFee) ? 100 : parsedFee);
        }
      }
    } catch {
      setStatus('idle'); 
    }
  }, [challengeId, challengeFee]);

  const init = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data } = await supabase
          .from('profiles')
          .select('id, jetons_cp')
          .eq('id', user.id)
          .single();
          
        if (data) {
          setProfile(data as UserProfile);
        }
      }
      await checkAccess();
    } catch (err) {
      console.error("Échec d'initialisation du profil :", err);
    }
  }, [checkAccess]);

  useEffect(() => { 
    void init(); 
  }, [init]);

  // --- GÉNÉRATION DES MOTIFS (DIFFICULTÉ ACCRUE) ---
  const generatePattern = useCallback((size: number) => {
    const cells = size * size;
    // Nombre de cases dans la séquence augmenté : taille + 2
    const count = Math.min(size + 2, cells); 
    const newPattern: number[] = [];
    
    while (newPattern.length < count) {
      const r = Math.floor(Math.random() * cells);
      if (!newPattern.includes(r)) newPattern.push(r);
    }
    
    setPattern(newPattern);
    setUserPattern([]);
    setSessionTimer(5); // Timer strict de 5 secondes
    setStatus('showing');
    SoundController.play('scan');
  }, []);

  // --- ÉCHEC DE PARTIE ---
  const handleFailure = useCallback(() => {
    if (isProcessingRef.current) return;
    triggerHapticFeedback([100, 50, 100]);
    SoundController.play('fail');
    setShakeGrid(true);
    setTimeout(() => setShakeGrid(false), 500);

    setCombo(1);
    setStatus('lost');
  }, []);

  // --- GESTION DES TIMERS ---
  useEffect(() => {
    let timeoutId: NodeJS.Timeout;
    let intervalId: NodeJS.Timeout;

    if (status === 'showing') {
      timeoutId = setTimeout(() => {
        setStatus('input');
      }, displayTime);
    }

    if (status === 'input') {
      intervalId = setInterval(() => {
        setSessionTimer((prev) => {
          if (prev <= 1) { 
            clearInterval(intervalId);
            handleFailure(); 
            return 0; 
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
    };
  }, [status, displayTime, handleFailure]);

  // --- DÉMARRAGE D'UNE NOUVELLE PARTIE ---
  const startGame = async () => {
    if (!profile || loading || isProcessingRef.current) return;
    
    const finalFee = challengeId ? Math.floor(Number(challengeFee)) : Math.floor(betCP);
    
    if (isNaN(finalFee) || finalFee < 25) { 
      notify("Mise minimum valide : 25 CP", 'warning');
      return; 
    }
    
    if (profile.jetons_cp < finalFee) {
      notify("Solde de CP insuffisant pour démarrer.", 'danger');
      return;
    }

    triggerHapticFeedback([20, 50, 20]);
    setLoading(true);
    isProcessingRef.current = true;

    try {
      lockedBetRef.current = finalFee;

      const ticket = await startCpGame('biometric', finalFee, 3, 'biometric');
      ticketRef.current = ticket.ticket_id;
      setProfile((prev) => prev ? { ...prev, jetons_cp: ticket.balance } : prev);

      const { data: game, error: gameErr } = await supabase
        .from('biometric_games')
        .insert([{ user_id: profile.id, mise_cp: finalFee, is_active: true }])
        .select()
        .single<BiometricGameRecord>();

      if (gameErr || !game) throw gameErr || new Error("Erreur de création de session.");

      setGameId(game.id);
      setMultiplier(0.5);
      setGridSize(5); // Démarrage en 5x5
      setSessionsSolved(0);
      setCombo(1);
      setDisplayTime(650); // Temps d'affichage initial rapide (650ms)
      
      isProcessingRef.current = false;
      generatePattern(5);
    } catch (e: unknown) { 
      const err = e as Error;
      notify(err.message || "Erreur de communication avec le serveur.", 'danger');
      isProcessingRef.current = false;
    } finally { 
      setLoading(false); 
    }
  };

  // --- CLIC SUR LES CASES DE LA GRILLE ---
  const handleCellClick = (idx: number) => {
    if (status !== 'input' || userPattern.includes(idx) || isProcessingRef.current) return;
    
    triggerHapticFeedback(15);
    const nextUserPattern = [...userPattern, idx];
    setUserPattern(nextUserPattern);

    if (!pattern.includes(idx)) { 
      handleFailure(); 
      return; 
    }
    
    SoundController.play('click');
    setCombo((prev) => prev + 1);

    if (nextUserPattern.length === pattern.length) {
      SoundController.play('success');
      const nextSolved = sessionsSolved + 1;
      setSessionsSolved(nextSolved);
      setMultiplier((prev) => parseFloat((prev + 0.15).toFixed(2)));
      
      // Passage à une grille 7x7 dès la 2ème victoire
      let nextGrid = gridSize;
      if (nextSolved >= 2 && gridSize === 5) nextGrid = 7;
      setGridSize(nextGrid);
      
      // Réduction plus rapide du temps d'affichage
      setDisplayTime((prev) => Math.max(200, prev - 80));
      setTimeout(() => generatePattern(nextGrid), 350);
    }
  };

  // --- FINALISATION ET CASH-OUT ---
  const finalizeGame = async (allowPartialRescue: boolean = false) => {
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;

    const currentActiveGameId = gameStateRef.current.gameId;
    if (!currentActiveGameId || !profile) {
      isProcessingRef.current = false;
      return;
    }

    setLoading(true);
    
    const secureBet = lockedBetRef.current;
    const currentMult = gameStateRef.current.multiplier;
    const currentSolved = gameStateRef.current.sessionsSolved;
    
    let gainFinal = 0;

    const economy = resolveGameEconomy({
      gameId: 'biometric',
      bet: secureBet,
      multiplier: currentMult,
      difficulty: 'difficile',
      currentStep: currentSolved,
      bonusMultiplier: 1,
      jackpotMultiplier: 1,
      specialEventMultiplier: 1
    });

    if (!allowPartialRescue && currentMult >= 1.0) {
      gainFinal = economy.payout;
    } else if (allowPartialRescue) {
      gainFinal = Math.floor(secureBet * currentMult);
    } else {
      gainFinal = 0;
    }

    try {
      if (challengeId) {
        await supabase.rpc('increment_challenge_score', {
          p_user_id: profile.id, 
          p_challenge_id: challengeId, 
          p_score: currentSolved * 10
        });
      } else {
        try {
          const settled = await settleCpGame(ticketRef.current, gainFinal);
          ticketRef.current = null;
          if (settled) setProfile((prev) => prev ? { ...prev, jetons_cp: settled.balance } : prev);
        } catch (settleError) {
          console.error('Erreur encaissement Biometric:', settleError);
        }
      }

      await supabase
        .from('biometric_games')
        .update({ is_active: false, gain_cp: gainFinal })
        .eq('id', currentActiveGameId);
      
      if (gainFinal > 0) SoundController.play('cashout');
      setStatus(gainFinal > 0 || (challengeId && currentSolved > 0) ? 'won' : 'lost');
    } catch (e) { 
      console.error("Erreur lors de la finalisation :", e); 
    } finally { 
      setLoading(false); 
      isProcessingRef.current = false;
      await init(); 
    }
  };

  const adjustBet = (amount: number | 'max' | 'double') => {
    triggerHapticFeedback(10);
    if (!profile) return;
    const currentBalance = profile.jetons_cp || 25;

    if (amount === 'max') {
      setBetCP(Math.max(25, currentBalance));
    } else if (amount === 'double') {
      setBetCP((prev) => Math.min(currentBalance, Math.max(25, prev * 2)));
    } else {
      setBetCP((prev) => Math.min(currentBalance, Math.max(25, prev + amount)));
    }
  };

  const difficultyLabel = gridSize <= 5 ? 'HARD-SCAN-01' : 'BIOLOCK-EXTREME';
  const progressionStage = Math.min(3, Math.floor(sessionsSolved / 2) + 1);
  const currentCalculatedGain = Math.floor(lockedBetRef.current * multiplier);

  if (status === 'maintenance') {
    return (
      <GameTableShell game="biometric" title="Biometric Lab" accent="amber" className="h-screen">
        <div className="flex h-screen items-center justify-center p-8 text-center text-amber-500 font-black uppercase italic tracking-wider flex-col gap-4">
          <AlertTriangle size={64} className="animate-bounce text-amber-400" />
          <p className="text-xl">{maintenanceMsg}</p>
        </div>
      </GameTableShell>
    );
  }

  return (
    <GameTableShell game="biometric" title="Biometric Lab" accent="emerald" className="arc2-game min-h-screen font-sans select-none">
      <div className="arc2-wrap arc2-rise">
        <header className="arc2-hud">
          <button onClick={() => router.push(challengeId ? '/client/challenges' : '/client/arcade')} className="arc2-hud__back" aria-label="Retour">
            <ChevronLeft size={20} />
          </button>
          <div className="arc2-hud__brand">
            <p>Night Circuit · Mémoire</p>
            <strong>Biometric Lab</strong>
          </div>
          <div className="arc2-hud__balance"><Coins size={13} /> {profile?.jetons_cp?.toLocaleString('fr-FR') || 0} <small>CP</small></div>
        </header>

        {status === 'idle' || status === 'loading' ? (
          <>
            <section className="arc2-stage">
              <div className="arc2-stage__inner">
                <div className="arc2-stage__top">
                  <span className="arc2-stage__label">Scan biométrique · grille 5 × 5</span>
                  <span className="arc2-live">Protocole</span>
                </div>
                <div className="py-8 text-center">
                  <div className="mx-auto grid size-20 place-items-center rounded-full border border-[rgba(184,245,106,.22)] bg-[rgba(184,245,106,.08)] text-[var(--arc2-lime)] shadow-[0_0_50px_rgba(184,245,106,.10)]">
                    {status === 'loading' ? <Loader2 className="animate-spin" size={34} /> : <Fingerprint size={40} />}
                  </div>
                  <h1 className="arc2-title mt-5 text-4xl">Mémorisez.<br />Reproduisez.</h1>
                  <p className="arc2-copy mx-auto mt-3 max-w-sm">Le serveur dessine un motif. Vous avez cinq secondes pour le répéter. Chaque scan réussi augmente le multiplicateur.</p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <span className="arc2-history__chip"><Zap size={10} className="mr-1 inline" /> 5 s</span>
                    <span className="arc2-history__chip is-high"><ShieldCheck size={10} className="mr-1 inline" /> Sans seconde chance</span>
                    <span className="arc2-history__chip"><Sparkles size={10} className="mr-1 inline" /> Combo ×</span>
                  </div>
                </div>
              </div>
            </section>

            <section className="arc2-console">
              <div className="arc2-field">
                <label><Coins size={10} /> {challengeId ? 'Frais de mission' : 'Mise CP'}</label>
                <input
                  type="number"
                  disabled={Boolean(challengeId)}
                  value={betCP}
                  onChange={(event) => setBetCP(Math.max(25, Math.floor(Number(event.target.value) || 0)))}
                  className="arc2-input"
                  aria-label="Mise en CP"
                />
              </div>
              {!challengeId && (
                <div className="arc2-quick">
                  <button onClick={() => adjustBet(-50)}>−50</button>
                  <button onClick={() => adjustBet(50)}>+50</button>
                  <button onClick={() => adjustBet('double')}>×2</button>
                  <button onClick={() => adjustBet('max')} className="is-hot">MAX</button>
                  <button onClick={() => setBetCP(100)}>100</button>
                </div>
              )}
              <div className="arc2-kpis">
                <div className="arc2-kpi"><span>Grille</span><strong className="is-lime">5×5</strong></div>
                <div className="arc2-kpi"><span>Timer</span><strong>5s</strong></div>
                <div className="arc2-kpi"><span>Mode</span><strong>{challengeId ? 'ARÈNE' : 'SOLO'}</strong></div>
              </div>
              <button onClick={() => void startGame()} disabled={loading} className="arc2-action">
                {loading ? <Loader2 className="animate-spin" size={18} /> : <><Fingerprint size={17} /> Lancer le scan</>}
              </button>
            </section>
          </>
        ) : (
          <>
            <section className="arc2-stage">
              <div className="arc2-stage__inner">
                <div className="arc2-stage__top">
                  <span className="arc2-stage__label">{difficultyLabel} · stage {progressionStage}</span>
                  <span className={`arc2-live ${sessionTimer <= 2 ? 'text-[#ff9aab]' : ''}`}>{sessionTimer}s</span>
                </div>
                <div className="arc2-progress mt-3"><i style={{ width: `${Math.max(0, Math.min(100, (sessionTimer / 5) * 100))}%`, background: sessionTimer <= 2 ? 'linear-gradient(90deg,#ff9a6b,#ff718b)' : undefined }} /></div>
                <div className="arc2-kpis mt-3">
                  <div className="arc2-kpi"><span>Multiplicateur</span><strong className="is-lime">x{multiplier.toFixed(2)}</strong></div>
                  <div className="arc2-kpi"><span>Scans</span><strong className="is-gold">{sessionsSolved}</strong></div>
                  <div className="arc2-kpi"><span>Combo</span><strong>x{combo}</strong></div>
                </div>

                <motion.div
                  animate={shakeGrid ? { x: [-10, 10, -10, 10, 0] } : {}}
                  transition={{ duration: 0.4 }}
                  className="relative mx-auto mt-4 rounded-[26px] border border-[rgba(116,231,255,.16)] bg-black/40 p-3 shadow-[0_0_40px_rgba(116,231,255,.08)]"
                >
                  <div
                    className="grid gap-2"
                    style={{ gridTemplateColumns: `repeat(${gridSize}, 1fr)`, width: 'min(78vw, 300px)', height: 'min(78vw, 300px)' }}
                  >
                    {Array.from({ length: gridSize * gridSize }).map((_, i) => {
                      const isPatternCell = pattern.includes(i);
                      const isUserSelected = userPattern.includes(i);
                      const isShowing = status === 'showing' && isPatternCell;
                      return (
                        <motion.button
                          key={i}
                          whileTap={{ scale: 0.92 }}
                          onClick={() => handleCellClick(i)}
                          aria-label={`Cellule ${i + 1}`}
                          className={`rounded-xl border-2 transition-all duration-150 ${isShowing ? 'border-[var(--arc2-lime)] bg-[var(--arc2-lime)] shadow-[0_0_20px_rgba(184,245,106,.6)]' : isUserSelected ? 'border-[var(--arc2-cyan)] bg-[rgba(116,231,255,.28)] shadow-[0_0_12px_rgba(116,231,255,.3)]' : 'border-white/10 bg-white/5 active:bg-[rgba(184,245,106,.14)]'}`}
                        />
                      );
                    })}
                  </div>
                </motion.div>

                <div className="mt-3 flex items-center justify-between text-[8px] font-bold uppercase tracking-[0.12em] text-white/30">
                  <span>Protocole {difficultyLabel}</span>
                  <span>Grille {gridSize}×{gridSize}</span>
                </div>
              </div>
            </section>

            <section className="arc2-console">
              {multiplier >= 1.0 ? (
                <button onClick={() => void finalizeGame(false)} disabled={loading} className="arc2-action">
                  {loading ? <Loader2 className="animate-spin" size={18} /> : <><Zap size={16} /> Encaisser {Math.floor(lockedBetRef.current * multiplier)} CP</>}
                </button>
              ) : (
                <p className="text-center text-[9px] font-bold uppercase tracking-[0.14em] text-white/35">Valeur de sécurité : {currentCalculatedGain} CP</p>
              )}
              <button onClick={() => void finalizeGame(true)} disabled={loading || currentCalculatedGain <= 0} className="arc2-subaction">Récupérer {currentCalculatedGain} CP et quitter</button>
            </section>
          </>
        )}
      </div>

      <AnimatePresence>
        {(status === 'lost' || status === 'won') && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-[100] grid place-items-center bg-black/85 p-6 backdrop-blur-xl">
            <div className="arc2-panel w-full max-w-sm p-6 text-center">
              <div className={`mx-auto grid size-20 place-items-center rounded-3xl border ${status === 'won' ? 'border-[rgba(184,245,106,.25)] bg-[rgba(184,245,106,.08)] text-[var(--arc2-lime)]' : 'border-[rgba(255,113,139,.25)] bg-[rgba(255,113,139,.08)] text-[#ff9aab]'}`}>
                {status === 'won' ? <ShieldCheck size={38} /> : <ShieldX size={38} />}
              </div>
              <h2 className="arc2-title mt-4 text-4xl">{status === 'won' ? 'Scan réussi.' : 'Scan échoué.'}</h2>
              <p className="mt-2 text-2xl font-black text-[var(--arc2-lime)]">{status === 'won' ? `${Math.floor(lockedBetRef.current * multiplier)} CP` : '0 CP'}</p>
              <div className="mt-5 grid gap-2">
                {status === 'lost' && currentCalculatedGain > 0 ? (
                  <button onClick={() => void finalizeGame(true)} className="arc2-action">Récupérer {currentCalculatedGain} CP</button>
                ) : null}
                <button onClick={() => setStatus('idle')} className="arc2-action is-ghost">Nouvelle tentative</button>
                <button onClick={() => router.push(challengeId ? '/client/challenges' : '/client/arcade')} className="arc2-subaction">Quitter</button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </GameTableShell>
  );
}


export default function BiometricHack() {
  return (
    <Suspense fallback={<div className="h-screen bg-slate-950 flex items-center justify-center"><Loader2 className="animate-spin text-emerald-400" size={48}/></div>}>
      <BiometricGameContent />
    </Suspense>
  );
}
