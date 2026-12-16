"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { 
  ChevronLeft, 
  XCircle, 
  Trophy, 
  Play, 
  Volume2, 
  VolumeX, 
  Coins, 
  Sparkles,
  Zap,
  ArrowUp
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { AnimatedCounter } from '@/components/game/NeonGameShell';
import { GameTableShell } from '@/components/game/GameTableShell';

// --- TYPES ET INTERFACES ---
interface Coords {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface GlassShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  rotation: number;
  rotationSpeed: number;
  color: string;
}

type GameDifficulty = 'facile' | 'intermediaire' | 'difficile';

// Configuration avec difficulté accrue
const CONFIG: Record<GameDifficulty, { rows: number; cols: number; step: number; label: string }> = {
  facile: { rows: 6, cols: 2, step: 0.2, label: 'Facile (2 Voies)' },
  intermediaire: { rows: 8, cols: 3, step: 0.35, label: 'Moyen (3 Voies)' },
  difficile: { rows: 10, cols: 4, step: 0.6, label: 'Hard (4 Voies)' }
};

const SOUNDS = {
  theme: "https://assets.mixkit.co/active_storage/sfx/2324/2324-preview.mp3",
  jump: "https://assets.mixkit.co/active_storage/sfx/2571/2571-preview.mp3",
  break: "https://assets.mixkit.co/active_storage/sfx/1126/1126-preview.mp3",
  win: "https://assets.mixkit.co/active_storage/sfx/2019/2019-preview.mp3",
  doll: "https://www.myinstants.com/media/sounds/squid-game-red-light-green-light-sound.mp3"
};

const triggerHaptic = () => {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    navigator.vibrate([15, 20, 15]);
  }
};

export default function GlassEliteFinal() {
  const [status, setStatus] = useState<'intro' | 'walking_in' | 'idle' | 'playing' | 'won' | 'lost' | 'loading' | 'maintenance'>('intro');
  const [maintenanceMsg, setMaintenanceMsg] = useState('SERVICE MOMENTANÉMENT INDISPONIBLE');
  
  const [difficulty, setDifficulty] = useState<GameDifficulty>('intermediaire');
  const [bet, setBet] = useState<number>(10);
  const [jetonsCP, setJetonsCP] = useState<number>(0);
  const [gameId, setGameId] = useState<string | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const [muted, setMuted] = useState<boolean>(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number>(10);
  const [lastWinAmount, setLastWinAmount] = useState<number>(0);
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const avatarPos = useRef({ x: 0, y: 0, targetX: 0, targetY: 0, jumpT: 1, walkY: 0, walkCycle: 0 });
  const requestRef = useRef<number | null>(null);
  const audioRefs = useRef<{ [key: string]: HTMLAudioElement }>({});
  const shardsRef = useRef<GlassShard[]>([]);
  const shakeRef = useRef({ intensity: 0, timer: 0 });

  // REFS DE SÉCURITÉ
  const lockedBetRef = useRef<number>(0);
  const isProcessingRef = useRef<boolean>(false);

  const currentMult = 1 + (history.length * CONFIG[difficulty].step);
  const currentWin = Math.floor(lockedBetRef.current * currentMult);

  // --- INITIALISATION SYSTEME ET UTILISATEUR ---
  const init = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setUserId(user.id);
        const { data } = await supabase.from('profiles').select('jetons_cp').eq('id', user.id).single();
        if (data) setJetonsCP(data.jetons_cp);
      }

      const { data } = await supabase
        .from('game_settings')
        .select('is_active, maintenance_msg')
        .eq('game_id', 'glass')
        .single();

      if (data && !data.is_active) {
        setMaintenanceMsg(data.maintenance_msg || 'SERVICE MOMENTANÉMENT INDISPONIBLE');
        setStatus('maintenance');
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    Object.entries(SOUNDS).forEach(([key, url]) => {
      audioRefs.current[key] = new Audio(url);
    });

    init().then((isMaintained) => {
      if (!isMaintained) {
        const introTimer = setTimeout(() => setStatus('walking_in'), 2000);
        return () => clearTimeout(introTimer);
      }
    });
  }, [init]);

  // --- GESTION DE TEMPS PAR TOUR ---
  useEffect(() => {
    let timer: number | undefined;
    if (status === 'playing') {
      setCountdown(10);
      timer = window.setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            handleTimeOut();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      setCountdown(10);
    }

    return () => {
      if (timer) clearInterval(timer);
    };
  }, [status, history]);

  const handleTimeOut = async () => {
    if (status !== 'playing' || isProcessingRef.current) return;
    isProcessingRef.current = true;
    playSound('break');
    setStatus('lost');
    
    if (gameId) {
      try {
        await supabase.rpc('fail_glass_game', { p_game_id: gameId });
      } catch (err) {
        console.error("Erreur d'abandon sur délai expiré:", err);
      }
    }
    isProcessingRef.current = false;
  };

  // --- CONTRÔLE SONORE ---
  useEffect(() => {
    const theme = audioRefs.current.theme;
    if (status === 'playing' && !muted && theme) {
      theme.loop = true;
      theme.currentTime = 0;
      theme.volume = 0.2;
      theme.play().catch(() => {});
    } else if (theme) {
      theme.pause();
      theme.currentTime = 0;
    }
  }, [status, muted]);

  const playSound = (key: keyof typeof SOUNDS) => {
    if (muted) return;
    const s = audioRefs.current[key]?.cloneNode() as HTMLAudioElement;
    if (s) {
      s.volume = 0.4;
      s.play().catch(() => {});
    }
  };

  // --- CALCUL DES COORDONNÉES GRAPHIQUES ---
  const getCoords = useCallback((row: number, col: number): Coords => {
    const cvs = canvasRef.current;
    if (!cvs) return { x: 0, y: 0, w: 0, h: 0 };
    const maxCols = CONFIG[difficulty].cols;
    const maxRows = CONFIG[difficulty].rows;
    
    const TILE_W = Math.min(cvs.width / (maxCols + 1.2), 65);
    const TILE_H = 34;
    const TILE_GAP = 12;
    const centerX = cvs.width / 2;
    const totalHeight = (maxRows + 1) * (TILE_H + TILE_GAP);
    const startY = (cvs.height / 2) + (totalHeight / 2) - 30;

    return {
      x: centerX + (col - (maxCols - 1) / 2) * (TILE_W + TILE_GAP),
      y: startY - row * (TILE_H + TILE_GAP),
      w: TILE_W,
      h: TILE_H
    };
  }, [difficulty]);

  const syncAvatar = useCallback(() => {
    const coords = getCoords(history.length, history[history.length - 1] ?? 0.5);
    avatarPos.current = {
      ...avatarPos.current,
      x: coords.x,
      y: coords.y,
      targetX: coords.x,
      targetY: coords.y,
      jumpT: 1
    };
  }, [history, getCoords]);

  // --- LOGIQUE D'ANIMATION ET BOUCLE CANVAS ---
  const updateLogic = () => {
    const p = avatarPos.current;
    const cvs = canvasRef.current;
    
    if (status === 'walking_in' && cvs) {
      const startPos = getCoords(0, 0.5);
      if (p.walkY === 0) p.walkY = cvs.height + 40;
      if (p.walkY > startPos.y) {
        p.walkY -= 3.5;
        p.walkCycle += 0.25;
        p.x = startPos.x;
        p.y = p.walkY;
      } else {
        setStatus('idle');
        p.walkCycle = 0;
        p.y = startPos.y;
      }
    }

    if (status === 'playing' && p.jumpT < 1) {
      p.jumpT += 0.06;
      if (p.jumpT > 1) p.jumpT = 1;
      p.x += (p.targetX - p.x) * 0.25;
      p.y += (p.targetY - p.y) * 0.25;
    }

    if (shakeRef.current.timer > 0) {
      shakeRef.current.timer--;
      if (shakeRef.current.timer === 0) shakeRef.current.intensity = 0;
    }

    shardsRef.current.forEach(s => {
      s.x += s.vx;
      s.y += s.vy;
      s.vy += 0.2;
      s.life -= 0.02;
      s.rotation += s.rotationSpeed;
    });
    shardsRef.current = shardsRef.current.filter(s => s.life > 0);
  };

  const spawnGlassShards = (x: number, y: number) => {
    for (let i = 0; i < 22; i++) {
      shardsRef.current.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 8,
        vy: -Math.random() * 5,
        life: 1,
        size: 3 + Math.random() * 6,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.3,
        color: i % 2 === 0 ? '#fb7185' : '#38bdf8',
      });
    }
    shakeRef.current.intensity = 12;
    shakeRef.current.timer = 10;
  };

  const draw = () => {
    const cvs = canvasRef.current;
    const ctx = cvs?.getContext('2d');
    if (!cvs || !ctx) return;

    ctx.clearRect(0, 0, cvs.width, cvs.height);

    const shakeX = (Math.random() - 0.5) * shakeRef.current.intensity;
    const shakeY = (Math.random() - 0.5) * shakeRef.current.intensity;
    ctx.save();
    ctx.translate(shakeX, shakeY);

    const bg = ctx.createRadialGradient(cvs.width / 2, cvs.height / 2, 40, cvs.width / 2, cvs.height / 2, 450);
    bg.addColorStop(0, '#0f172a');
    bg.addColorStop(0.6, '#090d16');
    bg.addColorStop(1, '#020617');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cvs.width, cvs.height);

    if (!['intro', 'maintenance'].includes(status)) {
      const activeRows = CONFIG[difficulty].rows;
      const activeCols = CONFIG[difficulty].cols;

      for (let r = 0; r <= activeRows; r++) {
        for (let c = 0; c < activeCols; c++) {
          const { x, y, w, h } = getCoords(r, c);
          const isPassed = history.length > r - 1 && history[r - 1] === c && r > 0;
          const isTargetRow = history.length === r - 1 && status === 'playing' && r > 0;

          const fillGradient = ctx.createLinearGradient(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
          if (isPassed) {
            fillGradient.addColorStop(0, '#10b981');
            fillGradient.addColorStop(1, '#059669');
          } else if (isTargetRow) {
            fillGradient.addColorStop(0, 'rgba(244, 63, 94, 0.4)');
            fillGradient.addColorStop(1, 'rgba(217, 70, 239, 0.2)');
          } else {
            fillGradient.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
            fillGradient.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
          }

          ctx.fillStyle = fillGradient;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(x - w / 2, y - h / 2, w, h, 6);
          else ctx.rect(x - w / 2, y - h / 2, w, h);
          ctx.fill();

          ctx.strokeStyle = isTargetRow ? '#f43f5e' : 'rgba(255, 255, 255, 0.15)';
          ctx.lineWidth = isTargetRow ? 1.8 : 1;
          ctx.stroke();
        }
      }
    }

    shardsRef.current.forEach((s) => {
      if (s.life <= 0) return;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rotation);
      ctx.fillStyle = s.color;
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.fillRect(-s.size / 2, -s.size / 2, s.size, s.size / 2);
      ctx.restore();
    });

    if (['walking_in', 'playing', 'idle'].includes(status)) {
      const { x, y, jumpT, walkCycle } = avatarPos.current;
      let drawY = y;
      
      if (status === 'playing') {
        drawY = y - Math.sin(jumpT * Math.PI) * 40;
      } else if (status === 'walking_in') {
        drawY = y + Math.abs(Math.sin(walkCycle)) * 4;
      }

      ctx.save();
      ctx.translate(x, drawY);

      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(0, y - drawY + 10, 10, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 18;
      ctx.shadowColor = '#f43f5e';
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-10, -16, 20, 20, 5); else ctx.rect(-10, -16, 20, 20);
      ctx.fill();

      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(0, -22, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('456', 0, -8);

      ctx.restore();
    }

    ctx.restore();
  };

  useEffect(() => {
    const handleResize = () => {
      if (canvasRef.current) {
        canvasRef.current.width = canvasRef.current.offsetWidth;
        canvasRef.current.height = canvasRef.current.offsetHeight;
        if (status === 'playing') syncAvatar();
      }
    };
    window.addEventListener('resize', handleResize);
    handleResize();

    const animate = () => {
      draw();
      updateLogic();
      requestRef.current = requestAnimationFrame(animate);
    };
    requestRef.current = requestAnimationFrame(animate);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [status, history, difficulty, syncAvatar]);

  // --- ACTIONS DU JEU ---
  const handleJump = async (colIndex: number) => {
    if (status !== 'playing' || avatarPos.current.jumpT < 1 || isProcessingRef.current || !gameId) return;
    isProcessingRef.current = true;
    triggerHaptic();

    playSound('jump');
    const nextRow = history.length;
    const target = getCoords(nextRow + 1, colIndex);
    
    avatarPos.current.targetX = target.x;
    avatarPos.current.targetY = target.y;
    avatarPos.current.jumpT = 0;
    
    try {
      const { data, error } = await supabase.rpc('step_glass_bridge', {
        p_game_id: gameId,
        p_step_col: colIndex
      });

      if (error) throw error;

      setTimeout(async () => {
        if (data.is_correct) {
          const newHistory = [...history, colIndex];
          setHistory(newHistory);

          if (data.is_completed) {
            setLastWinAmount(data.win_amount);
            setJetonsCP(prev => prev + data.win_amount);
            playSound('win');
            spawnGlassShards(canvasRef.current ? canvasRef.current.width / 2 : 200, 120);
            setStatus('won');
          }
        } else {
          playSound('break');
          spawnGlassShards(target.x, target.y);
          setStatus('lost');
        }
        isProcessingRef.current = false;
      }, 400);

    } catch (err) {
      console.error("Erreur lors du saut:", err);
      setStatus('lost');
      isProcessingRef.current = false;
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (status !== 'playing' || isProcessingRef.current) return;
    const rect = canvasRef.current!.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    
    for (let c = 0; c < CONFIG[difficulty].cols; c++) {
      const coords = getCoords(history.length + 1, c);
      if (clickX >= coords.x - (coords.w * 0.6) && clickX <= coords.x + (coords.w * 0.6)) {
        handleJump(c);
        break;
      }
    }
  };

  const startGame = async () => {
    if (isProcessingRef.current || !userId) return;
    triggerHaptic();
    
    const isMaintained = await init();
    if (isMaintained) return;
    
    const finalBet = Math.floor(bet);
    if (finalBet < 10 || finalBet > jetonsCP) return;

    isProcessingRef.current = true;
    playSound('doll');
    setStatus('loading');
    
    try {
      lockedBetRef.current = finalBet;

      const { data, error } = await supabase.rpc('start_glass_game_secure', {
        p_bet: finalBet, 
        p_diff: difficulty
      });

      if (error || !data.success) {
        setStatus('idle');
        isProcessingRef.current = false;
        return;
      }

      setJetonsCP(prev => prev - finalBet);
      setGameId(data.game_id);
      setHistory([]);
      setStatus('playing');
      syncAvatar();
      
    } catch (err) {
      console.error("Erreur d'initialisation de partie:", err);
      setStatus('idle');
    } finally {
      isProcessingRef.current = false;
    }
  };

  const cashout = async () => {
    if (isProcessingRef.current || !gameId || history.length === 0) return;
    isProcessingRef.current = true;

    setStatus('loading');

    try {
      const { data, error } = await supabase.rpc('claim_glass_win_secure', {
        p_game_id: gameId
      });

      if (error || !data.success) throw new Error("Échec du cashout");

      playSound('win');
      setLastWinAmount(data.win_amount);
      setJetonsCP(prev => prev + data.win_amount);
      spawnGlassShards(canvasRef.current ? canvasRef.current.width / 2 : 200, 120);
      setStatus('won');
    } catch (err) {
      console.error("Erreur cashout:", err);
      setStatus('playing');
    } finally {
      isProcessingRef.current = false;
    }
  };

  const adjustBet = (multiplier: number) => {
    setBet(prev => Math.min(jetonsCP, Math.max(10, Math.floor(prev * multiplier))));
  };

  return (
    <GameTableShell game="squidglass" title="Squid Glass" accent="rose" floating className="arc2-game min-h-screen font-sans select-none">
      <AnimatePresence>
        {status === 'maintenance' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-[300] grid place-items-center bg-[#020617] p-8 text-center">
            <div className="arc2-panel arc2-panel__pad max-w-sm">
              <h1 className="arc2-title">Pont en maintenance.</h1>
              <p className="arc2-copy">{maintenanceMsg}</p>
              <button onClick={() => window.history.back()} className="arc2-action is-ghost mt-4"><ChevronLeft size={16} /> Retour</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {status === 'intro' && (
          <motion.div exit={{ opacity: 0 }} className="fixed inset-0 z-[200] grid place-items-center bg-black">
            <div className="text-center">
              <motion.h1 initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex items-center gap-2 text-4xl font-black tracking-tighter text-[var(--arc2-pink)]">
                <Sparkles size={30} /> GLASS RUN
              </motion.h1>
              <div className="mx-auto mt-4 h-1 w-48 overflow-hidden rounded-full bg-white/10">
                <motion.div initial={{ x: -200 }} animate={{ x: 200 }} transition={{ repeat: Infinity, duration: 1 }} className="h-full w-full bg-[var(--arc2-pink)]" />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="arc2-wrap arc2-rise">
        <header className="arc2-hud">
          <button onClick={() => window.history.back()} className="arc2-hud__back" aria-label="Retour">
            <ChevronLeft size={20} />
          </button>
          <div className="arc2-hud__brand">
            <p>Night Circuit · Agilité</p>
            <strong>Glass Run</strong>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setMuted(!muted)} className="arc2-hud__back" aria-label={muted ? 'Activer le son' : 'Couper le son'}>
              {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <div className="arc2-hud__balance"><Coins size={13} /> {Math.floor(jetonsCP).toLocaleString('fr-FR')} <small>CP</small></div>
          </div>
        </header>

        <section className="arc2-stage relative overflow-hidden" aria-label="Pont de verre">
          <div className="arc2-stage__inner pb-2">
            <div className="arc2-stage__top">
              <span className="arc2-stage__label">{CONFIG[difficulty].label} · {CONFIG[difficulty].rows} rangées</span>
              <span className={`arc2-live ${status === 'playing' ? '' : 'opacity-50'}`}>{status === 'playing' ? `${countdown}s` : 'Prêt'}</span>
            </div>
          </div>
          <div className="relative h-[56vh] min-h-[360px]">
            <canvas ref={canvasRef} className="h-full w-full cursor-pointer touch-none" onClick={handleCanvasClick} />
            {status === 'idle' && (
              <div className="absolute inset-0 z-40 grid place-items-center bg-black/55 p-4 backdrop-blur-sm">
                <div className="arc2-panel w-full max-w-sm p-5">
                  <p className="arc2-kicker is-gold">Configuration du pont</p>
                  <h2 className="arc2-title mt-1 text-2xl">Choisissez votre risque.</h2>
                  <div className="arc2-segment mt-4">
                    {(Object.keys(CONFIG) as GameDifficulty[]).map((level) => (
                      <button key={level} onClick={() => setDifficulty(level)} className={difficulty === level ? 'is-active' : ''}>{CONFIG[level].label}</button>
                    ))}
                  </div>
                  <div className="arc2-field mt-4">
                    <label><Coins size={10} /> Mise CP</label>
                    <input type="number" value={bet} onChange={(event) => setBet(Math.max(0, Number(event.target.value)))} className="arc2-input text-2xl" aria-label="Mise en CP" />
                  </div>
                  <div className="arc2-quick mt-2">
                    <button onClick={() => adjustBet(0.5)}>1/2</button>
                    <button onClick={() => adjustBet(2)}>×2</button>
                    <button onClick={() => setBet((value) => value + 100)}>+100</button>
                    <button onClick={() => setBet(jetonsCP)} className="is-hot">MAX</button>
                  </div>
                  <button onClick={() => void startGame()} disabled={isProcessingRef.current || bet < 10 || bet > jetonsCP} className="arc2-action mt-4">
                    <Play size={16} /> Lancer la traversée
                  </button>
                  <p className="mt-2 text-center text-[8px] font-semibold uppercase tracking-[0.12em] text-white/25">Une mauvaise tuile brise la vitre.</p>
                </div>
              </div>
            )}
          </div>
        </section>

        {status === 'playing' && (
          <section className="arc2-console">
            <div className="flex gap-2">
              {Array.from({ length: CONFIG[difficulty].cols }).map((_, colIdx) => (
                <button
                  key={colIdx}
                  onClick={() => handleJump(colIdx)}
                  disabled={avatarPos.current.jumpT < 1 || isProcessingRef.current}
                  className="arc2-action min-h-12 flex-1 !px-2 !text-[10px]"
                >
                  <ArrowUp size={13} /> {colIdx + 1}
                </button>
              ))}
            </div>
            <div className="arc2-kpis">
              <div className="arc2-kpi"><span>Gain potentiel</span><strong className="is-lime"><AnimatedCounter value={currentWin} /></strong></div>
              <div className="arc2-kpi"><span>Multiplicateur</span><strong className="is-gold">{currentMult.toFixed(2)}x</strong></div>
              <div className="arc2-kpi"><span>Tuiles</span><strong>{history.length}</strong></div>
            </div>
            <button onClick={() => void cashout()} disabled={history.length === 0 || isProcessingRef.current} className="arc2-action">
              <Zap size={16} /> Encaisser {currentWin.toLocaleString('fr-FR')} CP
            </button>
          </section>
        )}
      </div>

      <AnimatePresence>
        {(status === 'won' || status === 'lost') && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-[100] grid place-items-center bg-black/85 p-6 backdrop-blur-xl">
            <div className="arc2-panel w-full max-w-sm p-6 text-center">
              <div className={`mx-auto grid size-20 place-items-center rounded-3xl border ${status === 'won' ? 'border-[rgba(184,245,106,.25)] bg-[rgba(184,245,106,.08)] text-[var(--arc2-lime)]' : 'border-[rgba(255,113,139,.25)] bg-[rgba(255,113,139,.08)] text-[#ff9aab]'}`}>
                {status === 'won' ? <Trophy size={38} /> : <XCircle size={38} />}
              </div>
              <h2 className="arc2-title mt-4 text-4xl">{status === 'won' ? 'Traversée réussie.' : 'Vitre brisée.'}</h2>
              <p className="mt-2 text-2xl font-black text-[var(--arc2-lime)]">{status === 'won' ? `+${lastWinAmount} CP` : 'Mise perdue'}</p>
              <button onClick={() => setStatus('idle')} className="arc2-action mt-5">Rejouer</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </GameTableShell>
  );
}
