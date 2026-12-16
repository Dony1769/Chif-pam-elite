"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import { useRouter, useSearchParams } from 'next/navigation';
import { ShieldAlert, Unlock, Lock, ChevronLeft, Loader2, ServerOff, Coins, Sparkles, Delete } from 'lucide-react';
import { GameTableShell } from '@/components/game/GameTableShell';
import { useAppFeedback } from '@/components/ui/AppFeedbackProvider';
import { startCpGame, settleCpGame } from '@/lib/cp-game';

// --- INTERFACES & TYPES ---
interface ProfileLike {
  id?: string;
  jetons_cp?: number;
}

interface MaintenanceState {
  active: boolean;
  msg: string;
}

interface MathQuestionInternal {
  display: string;
  answerHash: string; // Hachage SHA-256 pour masquer la réponse dans l'état React
  rawAnswerLength: number;
}

// --- UTILITAIRES DE HACHAGE (SÉCURITÉ ANTI-INSPECTION) ---
async function hashAnswer(answer: number): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`salt_cp_calc_${answer.toString()}`);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

// --- UTILITAIRES EFFETS ET SON ---
const playSound = (type: 'beep' | 'error' | 'win' | 'lost') => {
  if (typeof window === 'undefined') return;
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    
    const audioContext = new AudioContextClass();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.connect(gain);
    gain.connect(audioContext.destination);

    const now = audioContext.currentTime;
    if (type === 'beep') {
      oscillator.frequency.setValueAtTime(880, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
      oscillator.start(now);
      oscillator.stop(now + 0.1);
    } else if (type === 'error') {
      oscillator.frequency.setValueAtTime(120, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
      oscillator.start(now);
      oscillator.stop(now + 0.35);
    } else if (type === 'win') {
      oscillator.frequency.setValueAtTime(523, now);
      oscillator.frequency.exponentialRampToValueAtTime(1046, now + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.45);
      oscillator.start(now);
      oscillator.stop(now + 0.45);
    }
  } catch {
    // AudioContext bloqué ou non supporté
  }
};

const triggerHaptic = () => {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    navigator.vibrate([14, 20, 14]);
  }
};

// --- LOGIQUE TEMPORELLE ET MULTIPLICATEURS ---
const getQuestionTimeMs = (questionNumber: number) => {
  const baseTimeMs = 4500;
  const reductionMs = (questionNumber - 1) * 450;
  return Math.max(1800, baseTimeMs - reductionMs);
};

const getNextMultiplier = (answered: number) => {
  const steps = [0.2, 0.4, 0.6, 0.8, 1.0, 1.25, 1.5, 2.0, 3.0, 4.0];
  return steps[Math.min(answered, steps.length - 1)] ?? 4.0;
};

// --- GÉNÉRATEUR SÉCURISÉ DE QUESTIONS ---
const generateMathQuestionSecure = async (questionsAnswered: number): Promise<MathQuestionInternal> => {
  const level = questionsAnswered < 3 ? 1 : questionsAnswered < 6 ? 2 : 3;
  let display = '';
  let answer = 0;

  if (level === 1) {
    const rand = Math.random();
    if (rand < 0.35) {
      const a = Math.floor(Math.random() * 25) + 5;
      const b = Math.floor(Math.random() * 25) + 5;
      display = `${a} + ${b}`;
      answer = a + b;
    } else if (rand < 0.70) {
      const a = Math.floor(Math.random() * 30) + 10;
      const b = Math.floor(Math.random() * 20) + 5;
      const left = Math.max(a, b);
      const right = Math.min(a, b);
      display = `${left} - ${right}`;
      answer = left - right;
    } else {
      const a = Math.floor(Math.random() * 10) + 2;
      const b = Math.floor(Math.random() * 10) + 2;
      display = `${a} × ${b}`;
      answer = a * b;
    }
  } else if (level === 2) {
    const rand = Math.random();
    if (rand < 0.35) {
      const a = Math.floor(Math.random() * 12) + 3;
      const b = Math.floor(Math.random() * 12) + 3;
      display = `${a} × ${b}`;
      answer = a * b;
    } else if (rand < 0.70) {
      const ans = Math.floor(Math.random() * 12) + 2;
      const divisor = Math.floor(Math.random() * 9) + 2;
      const dividend = ans * divisor;
      display = `${dividend} ÷ ${divisor}`;
      answer = ans;
    } else {
      const a = Math.floor(Math.random() * 90) + 20;
      const b = Math.floor(Math.random() * 90) + 20;
      display = `${a} + ${b}`;
      answer = a + b;
    }
  } else {
    const rand = Math.random();
    if (rand < 0.40) {
      const a = Math.floor(Math.random() * 20) + 2;
      const b = Math.floor(Math.random() * 8) + 2;
      const c = Math.floor(Math.random() * 8) + 2;
      display = `${a} + ${b} × ${c}`;
      answer = a + (b * c);
    } else if (rand < 0.70) {
      const a = Math.floor(Math.random() * 9) + 3;
      const b = Math.floor(Math.random() * 9) + 3;
      const c = Math.floor(Math.random() * 15) + 1;
      display = `${a} × ${b} - ${c}`;
      answer = (a * b) - c;
    } else {
      const ans = Math.floor(Math.random() * 25) + 5;
      const divisor = Math.floor(Math.random() * 12) + 3;
      const dividend = ans * divisor;
      display = `${dividend} ÷ ${divisor}`;
      answer = ans;
    }
  }

  const answerHash = await hashAnswer(answer);
  return {
    display,
    answerHash,
    rawAnswerLength: answer.toString().length,
  };
};

const EliteAvatar = ({ status, isScared }: { status: string; isScared: boolean }) => (
  <motion.div className="relative h-12 w-8" animate={status === 'lost' ? { rotate: 90, opacity: 0 } : {}}>
    <motion.div animate={isScared ? { x: [-1, 1, -1] } : {}} transition={{ repeat: Infinity, duration: 0.1 }} className="absolute left-1.5 top-3 z-10 h-7 w-5 rounded-lg border border-emerald-400/50 bg-emerald-600 shadow-[0_0_15px_rgba(16,185,129,0.4)]" />
    <div className="absolute left-2 top-0 h-3 w-3 rounded-full border border-black/20 bg-orange-200" />
    <motion.div animate={isScared ? { rotate: [40, 60] } : { rotate: 20 }} className="absolute left-0 top-4 h-4 w-1 origin-top rounded-full bg-emerald-700" />
    <motion.div animate={isScared ? { rotate: [-40, -60] } : { rotate: -20 }} className="absolute right-0 top-4 h-4 w-1 origin-top rounded-full bg-emerald-700" />
  </motion.div>
);

function QuickCalcGameContent() {
  const { notify } = useAppFeedback();
  const router = useRouter();
  const searchParams = useSearchParams();
  const challengeId = searchParams.get('challengeId');
  const challengeFee = searchParams.get('fee');

  const [profile, setProfile] = useState<ProfileLike | null>(null);
  const [maintenance, setMaintenance] = useState<MaintenanceState | null>(null);
  const [loadingCheck, setLoadingCheck] = useState(true);
  const [status, setStatus] = useState<'idle' | 'playing' | 'lost' | 'won' | 'maintenance' | 'loading'>('loading');
  const [betCP, setBetCP] = useState(10);
  const [question, setQuestion] = useState<MathQuestionInternal | null>(null);
  const [input, setInput] = useState('');
  const [multiplier, setMultiplier] = useState(0.2);
  const [loading, setLoading] = useState(false);
  const [gameId, setGameId] = useState<string | null>(null);
  const [questionsAnswered, setQuestionsAnswered] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState(4500);
  const [initialTime, setInitialTime] = useState(4500);
  const [shakeAnswer, setShakeAnswer] = useState(false);

  const lockedBetRef = useRef(0);
  const ticketRef = useRef<string | null>(null);
  const isProcessingRef = useRef(false);
  const lastTickTimeRef = useRef<number>(0);
  const gameStateRef = useRef({ multiplier: 0.2, gameId: null as string | null, questionsAnswered: 0 });

  useEffect(() => {
    gameStateRef.current = { multiplier, gameId, questionsAnswered };
  }, [multiplier, gameId, questionsAnswered]);

  const checkAccess = useCallback(async () => {
    try {
      const { data } = await supabase.from('game_settings').select('is_active, maintenance_msg').eq('game_id', 'vault').single();
      if (data && !data.is_active) {
        setMaintenance({ active: true, msg: data.maintenance_msg || 'Maintenance en cours.' });
        setStatus('maintenance');
      } else {
        setStatus('idle');
        if (challengeId && challengeFee) {
          setBetCP(Math.max(10, Number(challengeFee)));
        }
      }
    } catch {
      setStatus('idle');
    } finally {
      setLoadingCheck(false);
    }
  }, [challengeFee, challengeId]);

  const init = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: prof } = await supabase.from('profiles').select('id, jetons_cp').eq('id', user.id).single();
        setProfile(prof as ProfileLike | null);
      }
      await checkAccess();
    } catch {
      setStatus('idle');
      setLoadingCheck(false);
    }
  }, [checkAccess]);

  useEffect(() => {
    void init();
  }, [init]);

  const startGame = useCallback(async () => {
    const effectiveFee = challengeId ? Number(challengeFee) : Math.floor(betCP);
    
    if (effectiveFee < 10) {
      notify('Mise minimum : 10 CP', 'warning');
      return;
    }
    triggerHaptic();

    if (effectiveFee > (profile?.jetons_cp || 0)) {
      notify('Solde CP insuffisant', 'danger');
      return;
    }

    if (loading || status === 'playing') return;

    setLoading(true);
    isProcessingRef.current = false;

    try {
      lockedBetRef.current = effectiveFee;

      const ticket = await startCpGame('laser-vault', effectiveFee, 3, 'quick-calc');
      ticketRef.current = ticket.ticket_id;
      setProfile((prev) => prev ? { ...prev, jetons_cp: ticket.balance } : prev);

      const { data: game, error: gameErr } = await supabase
        .from('vault_games')
        .insert([{ user_id: profile?.id, mise_cp: effectiveFee, is_active: true, challenge_id: challengeId || null }])
        .select('id')
        .single();

      if (gameErr) throw gameErr;

      setGameId(game.id);
      setMultiplier(0.2);
      setQuestionsAnswered(0);
      setInput('');
      
      const firstQuestion = await generateMathQuestionSecure(0);
      const firstTimeMs = getQuestionTimeMs(1);
      
      setQuestion(firstQuestion);
      setTimeRemaining(firstTimeMs);
      setInitialTime(firstTimeMs);
      
      lastTickTimeRef.current = performance.now();
      setStatus('playing');
      playSound('beep');
    } catch (error: unknown) {
      notify(error instanceof Error ? error.message : 'Impossible de démarrer la partie', 'danger');
    } finally {
      setLoading(false);
    }
  }, [betCP, challengeFee, challengeId, loading, profile?.id, profile?.jetons_cp, status]);

  const finalizeGame = useCallback(async (reason: 'timeout' | 'quit') => {
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;

    const currentMult = gameStateRef.current.multiplier;
    const currentGameId = gameStateRef.current.gameId;
    const currentAnswered = gameStateRef.current.questionsAnswered;
    const secureBet = lockedBetRef.current;

    if (!currentGameId || !profile?.id) return;

    const finalScore = currentAnswered * 100;
    const gainFinal = Math.floor(secureBet * currentMult);

    try {
      if (challengeId) {
        await settleCpGame(ticketRef.current, 0);
        ticketRef.current = null;
        const { data: currentAttempt } = await supabase
          .from('challenge_attempts')
          .select('total_score, attempts_count')
          .eq('user_id', profile.id)
          .eq('challenge_id', challengeId)
          .single();

        const newTotalScore = (currentAttempt?.total_score || 0) + finalScore;
        const newAttemptsCount = (currentAttempt?.attempts_count || 0) + 1;

        await supabase
          .from('challenge_attempts')
          .update({
            total_score: newTotalScore,
            attempts_count: newAttemptsCount,
            last_attempt_at: new Date().toISOString(),
          })
          .eq('user_id', profile.id)
          .eq('challenge_id', challengeId);
      } else {
        try {
          const settled = await settleCpGame(ticketRef.current, gainFinal);
          ticketRef.current = null;
          if (settled) setProfile((prev) => prev ? { ...prev, jetons_cp: settled.balance } : prev);
        } catch (settleError) {
          console.error('Erreur encaissement Quick Calc:', settleError);
        }
      }

      await supabase.from('vault_games').update({ is_active: false, gain_cp: gainFinal }).eq('id', currentGameId);

      const isWinState = challengeId ? currentAnswered > 0 : gainFinal >= secureBet;
      setStatus(isWinState ? 'won' : 'lost');
      
      if (isWinState) {
        playSound('win');
      } else {
        playSound('error');
      }
    } catch (error) {
      console.error('Erreur de finalisation :', error);
    } finally {
      void init();
    }
  }, [challengeId, init, profile?.id]);

  // BOUCLE DU TIMER BASÉE SUR PERFORMANCE.NOW()
  useEffect(() => {
    if (status !== 'playing') return;

    lastTickTimeRef.current = performance.now();

    const timer = window.setInterval(() => {
      const now = performance.now();
      const delta = now - lastTickTimeRef.current;
      lastTickTimeRef.current = now;

      setTimeRemaining((prev) => {
        if (prev <= delta) {
          void finalizeGame('timeout');
          return 0;
        }
        return prev - delta;
      });
    }, 50);

    return () => window.clearInterval(timer);
  }, [finalizeGame, status]);

  // SAISIE ET VÉRIFICATION HACHÉE
  const handleInputKey = useCallback(async (value: string) => {
    if (status !== 'playing' || !question) return;

    if (value === 'DEL') {
      setInput((prev) => prev.slice(0, -1));
      return;
    }

    const nextInput = `${input}${value}`;

    if (nextInput.length > question.rawAnswerLength) {
      triggerHaptic();
      playSound('error');
      setShakeAnswer(true);
      window.setTimeout(() => setShakeAnswer(false), 350);
      setInput('');
      return;
    }

    setInput(nextInput);

    if (nextInput.length === question.rawAnswerLength) {
      const computedHash = await hashAnswer(Number(nextInput));
      
      if (computedHash === question.answerHash) {
        triggerHaptic();
        playSound('win');
        const nextCount = questionsAnswered + 1;
        setQuestionsAnswered(nextCount);
        setMultiplier(getNextMultiplier(nextCount));
        
        const nextTime = getQuestionTimeMs(nextCount + 1);
        const nextQuestion = await generateMathQuestionSecure(nextCount);
        
        setQuestion(nextQuestion);
        setTimeRemaining(nextTime);
        setInitialTime(nextTime);
        setInput('');
        lastTickTimeRef.current = performance.now();
      } else {
        triggerHaptic();
        playSound('error');
        setShakeAnswer(true);
        window.setTimeout(() => setShakeAnswer(false), 350);
        setInput('');
      }
    }
  }, [input, question, questionsAnswered, status]);

  const handleClear = useCallback(() => {
    if (status === 'playing') {
      setInput('');
    }
  }, [status]);

  const timePercent = useMemo(() => Math.max(0, (timeRemaining / initialTime) * 100), [initialTime, timeRemaining]);
  const isTimeWarning = timePercent < 25;

  if (loadingCheck || status === 'loading') {
    return (
      <div className="flex h-screen items-center justify-center bg-[#020617]">
        <Loader2 className="animate-spin text-emerald-500" size={40} />
      </div>
    );
  }

  return (
    <GameTableShell game="laser" title="Laser Vault" accent="cyan" className="arc2-game min-h-screen font-sans select-none">
      <div className="arc2-wrap arc2-rise">
        <header className="arc2-hud">
          <button onClick={() => router.push(challengeId ? `/client/rank?challengeId=${challengeId}` : '/client/arcade')} className="arc2-hud__back" aria-label="Retour">
            <ChevronLeft size={20} />
          </button>
          <div className="arc2-hud__brand">
            <p>Night Circuit · Réflexes</p>
            <strong>Laser Vault</strong>
          </div>
          <div className="arc2-hud__balance"><Coins size={13} /> {profile?.jetons_cp?.toLocaleString('fr-FR') || 0} <small>CP</small></div>
        </header>

        {status === 'maintenance' ? (
          <section className="arc2-stage">
            <div className="arc2-result">
              <div className="arc2-result__icon"><ServerOff size={28} /></div>
              <h2>Vault fermé.</h2>
              <p>{maintenance?.msg}</p>
            </div>
          </section>
        ) : status === 'idle' ? (
          <>
            <section className="arc2-stage">
              <div className="arc2-stage__inner">
                <div className="arc2-stage__top">
                  <span className="arc2-stage__label">Série de calcul · chrono 20 s</span>
                  <span className="arc2-live">Serveur</span>
                </div>
                <div className="py-8 text-center">
                  <div className="mx-auto grid size-16 place-items-center rounded-3xl border border-[rgba(116,231,255,.24)] bg-[rgba(116,231,255,.08)] text-[var(--arc2-cyan)]"><Unlock size={30} /></div>
                  <h1 className="arc2-title mt-5 text-4xl">Chaque bonne réponse<br />ouvre une porte.</h1>
                  <p className="arc2-copy mx-auto mt-3 max-w-sm">Le chrono se resserre. Une erreur ferme le vault. Le multiplicateur est validé côté serveur.</p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <span className="arc2-history__chip"><ShieldAlert size={10} className="mr-1 inline" /> 20 s</span>
                    <span className="arc2-history__chip is-high"><Sparkles size={10} className="mr-1 inline" /> Série ×</span>
                    <span className="arc2-history__chip"><Lock size={10} className="mr-1 inline" /> Vault</span>
                  </div>
                </div>
              </div>
            </section>
            <section className="arc2-console">
              {challengeId ? (
                <div className="arc2-kpis">
                  <div className="arc2-kpi"><span>Mode</span><strong>ARÈNE</strong></div>
                  <div className="arc2-kpi"><span>Frais</span><strong className="is-gold">{challengeFee} CP</strong></div>
                  <div className="arc2-kpi"><span>Score</span><strong className="is-lime">100 / bonne</strong></div>
                </div>
              ) : (
                <>
                  <div className="arc2-field">
                    <label><Coins size={10} /> Mise CP</label>
                    <input type="number" min={10} value={betCP} onChange={(event) => setBetCP(Math.max(10, Number(event.target.value)))} className="arc2-input" aria-label="Mise en CP" />
                  </div>
                  <div className="arc2-quick">
                    <button onClick={() => setBetCP((value) => Math.max(10, value - 10))}>−10</button>
                    <button onClick={() => setBetCP((value) => value + 10)}>+10</button>
                    <button onClick={() => setBetCP(100)}>100</button>
                    <button onClick={() => setBetCP(500)}>500</button>
                    <button onClick={() => setBetCP(Math.max(10, profile?.jetons_cp || 10))} className="is-hot">MAX</button>
                  </div>
                </>
              )}
              <button onClick={() => void startGame()} disabled={loading || (!challengeId && betCP < 10)} className="arc2-action">
                {loading ? <Loader2 className="animate-spin" size={18} /> : <><Unlock size={16} /> Ouvrir le vault</>}
              </button>
            </section>
          </>
        ) : (
          <>
            <section className="arc2-stage">
              <div className="arc2-stage__inner">
                <div className="arc2-stage__top">
                  <span className="arc2-stage__label">Porte {questionsAnswered + 1} · x{multiplier.toFixed(2)}</span>
                  <span className={`arc2-live ${isTimeWarning ? 'text-[#ff9aab]' : ''}`}>{(Math.max(0, timeRemaining) / 1000).toFixed(1)}s</span>
                </div>
                <div className="arc2-progress mt-3"><i style={{ width: `${timePercent}%`, background: isTimeWarning ? 'linear-gradient(90deg,#ff9a6b,#ff718b)' : undefined }} /></div>
                <div className="py-7 text-center">
                  <p className="arc2-kicker">Déverrouillez le calcul</p>
                  <p className="mt-3 text-4xl font-black tracking-tighter text-white">{question?.display}</p>
                  <motion.div animate={shakeAnswer ? { x: [0, -8, 8, -8, 0] } : { x: 0 }} className={`mx-auto mt-4 flex h-14 w-full max-w-[210px] items-center justify-center rounded-2xl border text-3xl font-black tracking-tighter ${shakeAnswer ? 'border-[rgba(255,113,139,.5)] bg-[rgba(255,113,139,.15)] text-[#ffc6d0]' : 'border-[rgba(116,231,255,.35)] bg-[rgba(116,231,255,.08)] text-[var(--arc2-cyan)]'}`}>
                    {input ? <span>{input}</span> : <motion.span animate={{ opacity: [1, 0.25, 1] }} transition={{ duration: 0.8, repeat: Infinity }}>_</motion.span>}
                  </motion.div>
                </div>
                <div className="arc2-kpis">
                  <div className="arc2-kpi"><span>Score</span><strong className="is-lime">{questionsAnswered}</strong></div>
                  <div className="arc2-kpi"><span>Multiplicateur</span><strong className="is-gold">x{multiplier.toFixed(2)}</strong></div>
                  <div className="arc2-kpi"><span>Gain estimé</span><strong>{Math.floor(betCP * multiplier)}</strong></div>
                </div>
              </div>
            </section>

            <section className="arc2-console">
              <div className="grid grid-cols-3 gap-1.5">
                {['7', '8', '9', '4', '5', '6', '1', '2', '3'].map((value) => (
                  <motion.button key={value} whileTap={{ scale: 0.92 }} onClick={() => void handleInputKey(value)} className="arc2-input h-12 text-xl">{value}</motion.button>
                ))}
                <motion.button whileTap={{ scale: 0.92 }} onClick={() => void handleInputKey('0')} className="arc2-input h-12 text-xl">0</motion.button>
                <motion.button whileTap={{ scale: 0.92 }} onClick={() => void handleInputKey('DEL')} className="arc2-input flex h-12 items-center justify-center text-[#ff9aab]"><Delete size={17} /></motion.button>
                <button onClick={handleClear} className="arc2-subaction m-0 h-12">CLR</button>
              </div>
              <p className="arc2-subaction">Le vault se ferme à la première erreur</p>
            </section>
          </>
        )}
      </div>

      <AnimatePresence>
        {(status === 'lost' || status === 'won') && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-[100] grid place-items-center bg-black/85 p-6 backdrop-blur-xl">
            <div className="arc2-panel w-full max-w-sm p-6 text-center">
              <div className={`mx-auto grid size-20 place-items-center rounded-3xl border ${status === 'won' ? 'border-[rgba(184,245,106,.25)] bg-[rgba(184,245,106,.08)] text-[var(--arc2-lime)]' : 'border-[rgba(255,113,139,.25)] bg-[rgba(255,113,139,.08)] text-[#ff9aab]'}`}>
                {status === 'won' ? <Unlock size={38} /> : <ShieldAlert size={38} />}
              </div>
              <h2 className="arc2-title mt-4 text-4xl">{challengeId ? 'Score transmis.' : status === 'won' ? 'Vault ouvert.' : 'Vault verrouillé.'}</h2>
              <p className="mt-2 text-2xl font-black text-[var(--arc2-lime)]">
                {challengeId ? `${questionsAnswered * 100} PTS` : `${Math.floor(betCP * multiplier)} CP`}
              </p>
              <button onClick={() => router.push(challengeId ? `/client/rank?challengeId=${challengeId}` : '/client/arcade')} className="arc2-action mt-5">
                {challengeId ? 'Voir le classement' : 'Retour à l’arcade'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </GameTableShell>
  );
}


// ENVELOPPE SUSPENSE POUR SURMONTER LES PROBLÈMES DE BUILD NEXT.JS
export default function LaserVaultPage() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center bg-[#020617]"><Loader2 className="animate-spin text-emerald-500" size={40} /></div>}>
      <QuickCalcGameContent />
    </Suspense>
  );
}
