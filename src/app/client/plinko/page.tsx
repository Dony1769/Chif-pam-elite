"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useAppFeedback } from '@/components/ui/AppFeedbackProvider';
import { ChevronLeft, History as HistoryIcon, AlertTriangle, Coins, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { settleCpGame } from '@/lib/cp-game';
import { ProgressBar } from '@/components/game/NeonGameShell';
import { GameTableShell } from '@/components/game/GameTableShell';

// --- CONFIGURATION DU JEU ---
const ROWS = 16;
const PIN_RADIUS = 3;
const BALL_RADIUS = 6;
const PYRAMID_TOP = 60;
const MULTIPLIERS_16 = [1000, 15, 5, 2.5, 1.5, 0.5, 0.2, 0.2, 0.1, 0.1, 0.2, 0.5, 1.5, 2.5, 5, 15, 1000];

const COLORS = {
  pins: '#475569',
  ball: '#10b981',
  multipliers: (index: number) => {
    const dist = Math.abs(index - ROWS / 2);
    if (dist > 6) return '#ef4444';
    if (dist > 3) return '#f97316';
    return '#f59e0b';
  },
};

interface Ball {
  id: string;
  x: number;
  y: number;
  path: number[];
  currentRow: number;
  progress: number;
  payout: number;
  multiplier: number;
  finalPos: number;
  isProcessed: boolean;
  trail: Array<{ x: number; y: number; life: number }>;
  drift: number;
  bounceSeed: number;
  ticketId?: string | null;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  color: string;
}

interface VictoryFlash {
  x: number;
  y: number;
  life: number;
  intensity: number;
}

interface RpcJouerResult {
  success: boolean;
  message?: string;
}

interface PlinkoDropResponse {
  ticket_id: string;
  path: number[];
  final_pos: number;
  multiplier: number;
  payout_cp: number;
  balance: number;
}

// --- HELPER HAPTIQUE SÉCURISÉ ---
const triggerHaptic = () => {
  if (typeof window !== 'undefined' && 'navigator' in window && 'vibrate' in navigator) {
    try {
      navigator.vibrate([8, 15, 8]);
    } catch {
      // Non supporté
    }
  }
};

export default function PlinkoElite() {
  const { notify } = useAppFeedback();
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // --- ÉTATS ---
  const [bet, setBet] = useState<number>(100);
  const [jetonsCP, setJetonsCP] = useState<number>(0);
  const [history, setHistory] = useState<number[]>([]);
  const [isMaintenance, setIsMaintenance] = useState<boolean>(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState<string>('');
  const [userId, setUserId] = useState<string | null>(null);
  const [dropping, setDropping] = useState<boolean>(false);
  const [isMounted, setIsMounted] = useState<boolean>(false);

  // --- REFS POUR ANIMATION ET PHYSIQUE ---
  const ballsRef = useRef<Ball[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const victoryRef = useRef<VictoryFlash | null>(null);
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1 });
  const requestRef = useRef<number | null>(null);
  const popSound = useRef<HTMLAudioElement | null>(null);
  const winSound = useRef<HTMLAudioElement | null>(null);
  const timeRef = useRef<number>(0);
  const isProcessingRef = useRef<boolean>(false);

  // Hydratation et montage
  useEffect(() => {
    setIsMounted(true);
    return () => setIsMounted(false);
  }, []);

  // Chargement profil et maintenance
  useEffect(() => {
    let active = true;

    const initData = async () => {
      try {
        const { data: authData } = await supabase.auth.getUser();
        if (authData?.user && active) {
          setUserId(authData.user.id);

          const { data: profile } = await supabase
            .from('profiles')
            .select('jetons_cp')
            .eq('id', authData.user.id)
            .maybeSingle();

          if (profile && active) {
            setJetonsCP(profile.jetons_cp ?? 0);
          }
        }

        const { data: maintenanceData } = await supabase
          .from('game_settings')
          .select('is_active, maintenance_msg')
          .eq('game_id', 'plinko')
          .maybeSingle();

        if (maintenanceData && !maintenanceData.is_active && active) {
          setIsMaintenance(true);
          setMaintenanceMsg(maintenanceData.maintenance_msg || 'Jeu en maintenance');
        }
      } catch (err) {
        console.error('Erreur initialisation Plinko:', err);
      }
    };

    void initData();

    return () => {
      active = false;
    };
  }, []);

  // Chargement des effets audio de manière sécurisée
  useEffect(() => {
    if (typeof window !== 'undefined') {
      popSound.current = new Audio('https://assets.mixkit.co/active_storage/sfx/2578/2578-preview.mp3');
      winSound.current = new Audio('https://assets.mixkit.co/active_storage/sfx/2000/2000-preview.mp3');
    }
  }, []);

  const playSound = (audio: HTMLAudioElement | null) => {
    if (!audio) return;
    try {
      const clone = audio.cloneNode() as HTMLAudioElement;
      clone.volume = 0.05;
      clone.play().catch(() => {});
    } catch {
      // Audio bloqué ou non supporté
    }
  };

  const spawnParticles = (x: number, y: number, color: string, count = 8, spread = 1.4) => {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = (0.6 + Math.random() * 2.4) * spread;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.6,
        life: 1,
        size: 2 + Math.random() * 3,
        color,
      });
    }
  };

  const updateParticles = () => {
    particlesRef.current = particlesRef.current.filter((p) => p.life > 0);
    particlesRef.current.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.04;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.life -= 0.018;
    });
  };

  const updateBalls = useCallback(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const rowSpacing = (cvs.height - 120) / ROWS;

    for (let i = ballsRef.current.length - 1; i >= 0; i--) {
      const ball = ballsRef.current[i];
      ball.progress += 0.045 + Math.min(0.015, ball.currentRow * 0.0012);

      if (ball.progress >= 1) {
        ball.currentRow += 1;
        ball.progress = 0;

        if (popSound.current && ball.currentRow < ROWS) {
          playSound(popSound.current);
        }

        if (ball.currentRow >= ROWS) {
          if (!ball.isProcessed) {
            ball.isProcessed = true;
            setHistory((prev) => [ball.multiplier, ...prev].slice(0, 8));

            if (ball.payout > 0 && userId) {
              if (ball.multiplier >= 2 && winSound.current) {
                winSound.current.currentTime = 0;
                winSound.current.play().catch(() => {});
              }

              void settleCpGame(ball.ticketId, ball.payout)
                .then((settled) => {
                  if (!settled) return;
                  setJetonsCP(settled.balance);
                  if (settled.payout_cp < ball.payout) {
                    notify('Gain plafonné : le budget de récompenses est épuisé. Seule la mise est rendue.', 'warning');
                  }
                })
                .catch((settleError) => console.error('Erreur encaissement Plinko:', settleError));
            } else if (userId && ball.ticketId) {
              void settleCpGame(ball.ticketId, 0).catch(() => {});
            }
          }
          ballsRef.current.splice(i, 1);
        }
      } else {
        const pathSum = ball.path.slice(0, ball.currentRow).reduce((a, b) => a + b, 0);
        const nextDir = ball.path[ball.currentRow] ?? 0;
        const startPinX = cvs.width / 2 + (pathSum - ball.currentRow / 2) * rowSpacing;
        const targetPinX = cvs.width / 2 + (pathSum + nextDir - (ball.currentRow + 1) / 2) * rowSpacing;
        const startPinY = PYRAMID_TOP + ball.currentRow * rowSpacing;
        const targetPinY = PYRAMID_TOP + (ball.currentRow + 1) * rowSpacing;
        const eased = 0.5 - 0.5 * Math.cos(ball.progress * Math.PI);
        const arcHeight = Math.sin(ball.progress * Math.PI) * (rowSpacing * 0.2 + Math.sin(ball.currentRow * 0.5 + ball.bounceSeed) * 3.5);
        const reboundX = Math.sin((ball.currentRow + ball.progress) * 1.45 + ball.bounceSeed) * 2.4 + ball.drift;

        ball.x = startPinX + (targetPinX - startPinX) * eased + reboundX;
        ball.y = startPinY + (targetPinY - startPinY) * eased - arcHeight;

        ball.trail.push({ x: ball.x, y: ball.y, life: 1 });
        if (ball.trail.length > 16) ball.trail.shift();

        if (ball.progress > 0.4 && ball.progress < 0.5) {
          spawnParticles(ball.x, ball.y, 'rgba(16,185,129,0.9)', 2, 1.1);
        }
      }
    }

    if (ballsRef.current.length > 0) {
      const activeBall = ballsRef.current[ballsRef.current.length - 1];
      const focusX = (activeBall.x - cvs.width / 2) * 0.06;
      const focusY = (activeBall.y - (PYRAMID_TOP + rowSpacing * 6)) * 0.04;
      cameraRef.current.x += (focusX - cameraRef.current.x) * 0.08;
      cameraRef.current.y += (focusY - cameraRef.current.y) * 0.08;
      cameraRef.current.zoom = 1 + Math.min(0.04, ballsRef.current.length * 0.003);
    } else {
      cameraRef.current.x += (0 - cameraRef.current.x) * 0.08;
      cameraRef.current.y += (0 - cameraRef.current.y) * 0.08;
      cameraRef.current.zoom = 1;
    }
  }, [userId, notify]);

  const draw = useCallback(() => {
    const cvs = canvasRef.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, cvs.width, cvs.height);
    const rowSpacing = (cvs.height - 120) / ROWS;
    const offsetX = cameraRef.current.x;
    const offsetY = cameraRef.current.y;

    const gradient = ctx.createLinearGradient(0, 0, 0, cvs.height);
    gradient.addColorStop(0, '#050816');
    gradient.addColorStop(1, '#0f172a');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, cvs.width, cvs.height);

    ctx.save();
    ctx.translate(offsetX * 0.3, offsetY * 0.15);
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(cvs.width / 2 + 30, PYRAMID_TOP + 140, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = COLORS.pins;
    for (let r = 0; r <= ROWS; r++) {
      for (let i = 0; i <= r; i++) {
        const x = cvs.width / 2 + offsetX + (i - r / 2) * rowSpacing;
        const y = PYRAMID_TOP + offsetY + r * rowSpacing;
        ctx.beginPath();
        ctx.arc(x, y, PIN_RADIUS, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    particlesRef.current.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x + offsetX * 0.2, p.y + offsetY * 0.15, p.size * (0.4 + p.life * 0.8), 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    const bucketY = PYRAMID_TOP + ROWS * rowSpacing + 25 + offsetY * 0.05;
    MULTIPLIERS_16.forEach((m, i) => {
      const x = cvs.width / 2 + offsetX + (i - ROWS / 2) * rowSpacing;
      const w = rowSpacing - 4;
      const pulse = 0.7 + 0.3 * Math.sin(timeRef.current * 2.4 + i * 0.5);
      const glow = 4 + pulse * 5;
      ctx.save();
      ctx.shadowBlur = glow;
      ctx.shadowColor = COLORS.multipliers(i);
      ctx.fillStyle = COLORS.multipliers(i);
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x - w / 2, bucketY, w, 25 + pulse * 3, 6);
      else ctx.rect(x - w / 2, bucketY, w, 25 + pulse * 3);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#000';
      ctx.font = 'bold 10px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(m < 1 ? m.toString() : m.toFixed(0) + 'x', x, bucketY + 16);
    });

    ballsRef.current.forEach((b) => {
      if (b.trail.length > 1) {
        ctx.beginPath();
        b.trail.forEach((point, index) => {
          const alpha = (index + 1) / b.trail.length;
          ctx.strokeStyle = `rgba(16,185,129,${0.18 * alpha})`;
          ctx.lineWidth = 1.3 + alpha * 1.3;
          if (index === 0) {
            ctx.moveTo(point.x + offsetX * 0.1, point.y + offsetY * 0.05);
          } else {
            ctx.lineTo(point.x + offsetX * 0.1, point.y + offsetY * 0.05);
          }
        });
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(b.x + offsetX * 0.1, b.y + offsetY * 0.05, BALL_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = '#34d399';
      ctx.shadowBlur = 18;
      ctx.shadowColor = '#34d399';
      ctx.fill();
      ctx.shadowBlur = 0;
    });

    if (victoryRef.current) {
      victoryRef.current.life -= 0.024;
      const radius = 24 + (1 - victoryRef.current.life) * 42;
      ctx.strokeStyle = `rgba(250,204,21,${Math.max(0, victoryRef.current.life)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(victoryRef.current.x + offsetX * 0.1, victoryRef.current.y + offsetY * 0.05, radius, 0, Math.PI * 2);
      ctx.stroke();
      if (victoryRef.current.life <= 0) victoryRef.current = null;
    }
  }, []);

  // Loop d'animation unique et sécurisée
  useEffect(() => {
    let animationFrameId: number;

    const animate = () => {
      timeRef.current += 1 / 60;
      updateParticles();
      updateBalls();
      draw();
      animationFrameId = requestAnimationFrame(animate);
    };

    animationFrameId = requestAnimationFrame(animate);

    return () => {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
    };
  }, [draw, updateBalls]);

  const dropBall = async () => {
    const currentBet = Math.floor(bet);
    if (!userId || currentBet > jetonsCP || currentBet < 10 || isMaintenance || dropping || isProcessingRef.current) return;
    
    triggerHaptic();
    isProcessingRef.current = true;
    setDropping(true);

    try {
      // Le serveur tire la trajectoire et fixe le gain avant l'animation.
      const { data, error } = await supabase.rpc('chifpam_plinko_drop', {
        p_bet: currentBet,
        p_rows: ROWS,
      });
      if (error) throw error;
      const drop = data as PlinkoDropResponse | null;
      if (!drop?.ticket_id) throw new Error('Partie Plinko indisponible.');

      setJetonsCP(drop.balance);

      const cvs = canvasRef.current;
      if (cvs) {
        const newBall: Ball = {
          id: Math.random().toString(36).slice(2, 11),
          x: cvs.width / 2,
          y: PYRAMID_TOP - 20,
          path: drop.path,
          currentRow: 0,
          progress: 0,
          payout: drop.payout_cp,
          multiplier: drop.multiplier,
          finalPos: drop.final_pos,
          isProcessed: false,
          trail: [],
          drift: (Math.random() - 0.5) * 2.2,
          bounceSeed: Math.random() * Math.PI * 2,
          ticketId: drop.ticket_id,
        };
        ballsRef.current.push(newBall);
      }
    } catch (e) {
      console.error('Erreur lancement bille:', e);
    } finally {
      isProcessingRef.current = false;
      setTimeout(() => setDropping(false), 200);
    }
  };

  if (!isMounted) return null;

  return (
    <GameTableShell game="plinko" title="Plinko Matrix" accent="emerald" className="arc2-game min-h-screen font-sans select-none">
      {isMaintenance && (
        <div className="absolute inset-0 z-[100] flex items-center justify-center bg-black/85 p-6 text-center backdrop-blur-md">
          <div className="arc2-panel arc2-panel__pad max-w-md">
            <AlertTriangle size={36} className="mx-auto text-amber-300" />
            <h2 className="arc2-title mt-4">Nébuleuse en pause.</h2>
            <p className="arc2-copy">{maintenanceMsg || 'Jeu indisponible.'}</p>
            <button onClick={() => router.push('/client/arcade')} className="arc2-action is-ghost mt-4">Retour à l’arcade</button>
          </div>
        </div>
      )}

      <div className="arc2-wrap arc2-rise">
        <header className="arc2-hud">
          <button onClick={() => router.push('/client/arcade')} className="arc2-hud__back" aria-label="Retour à l’arcade">
            <ChevronLeft size={20} />
          </button>
          <div className="arc2-hud__brand">
            <p>Night Circuit · Exploration</p>
            <strong>Nebula Drop</strong>
          </div>
          <div className="arc2-hud__balance"><Coins size={13} /> {Math.floor(jetonsCP).toLocaleString('fr-FR')} <small>CP</small></div>
        </header>

        <section className="arc2-stage" aria-label="Terrain Plinko">
          <div className="arc2-stage__inner">
            <div className="arc2-stage__top">
              <span className="arc2-stage__label">Champ de gravité · 16 rangées</span>
              <span className={`arc2-live ${dropping ? '' : 'opacity-50'}`}>{dropping ? 'Chute' : 'Prêt'}</span>
            </div>
            <div className="relative flex min-h-[360px] items-center justify-center overflow-hidden">
              <div className="absolute inset-x-8 top-10 h-48 rounded-full bg-[radial-gradient(circle,rgba(116,231,255,.10),transparent_65%)] blur-2xl" aria-hidden="true" />
              <canvas
                ref={canvasRef}
                width={700}
                height={600}
                className="pointer-events-none relative z-10 h-auto w-full max-w-[560px]"
              />
            </div>
            <div className="arc2-history" aria-label="Derniers multiplicateurs">
              <HistoryIcon size={13} className="shrink-0 text-white/30" />
              {history.length === 0 ? <span className="arc2-history__chip">Aucune chute</span> : history.map((value, index) => (
                <span key={`${value}-${index}`} className={`arc2-history__chip ${value >= 2 ? 'is-high' : 'is-low'}`}>{value}x</span>
              ))}
            </div>
          </div>
        </section>

        <section className="arc2-console" aria-label="Console Plinko">
          <div className="arc2-fields">
            <div className="arc2-field">
              <label><Coins size={10} /> Mise CP</label>
              <input
                type="number"
                value={bet}
                min={10}
                onChange={(event) => setBet(Math.max(10, Math.floor(Number(event.target.value) || 10)))}
                className="arc2-input"
                aria-label="Mise en CP"
              />
            </div>
            <div className="arc2-field">
              <label><HistoryIcon size={10} /> Dernière bille</label>
              <div className="arc2-input flex items-center justify-center text-[var(--arc2-lime)]">{history[0] ? `${history[0]}x` : '—'}</div>
            </div>
          </div>

          <div className="arc2-quick">
            <button onClick={() => setBet((value) => Math.max(10, Math.floor(value / 2)))}>÷2</button>
            <button onClick={() => setBet((value) => value * 2)}>×2</button>
            <button onClick={() => setBet(100)}>100</button>
            <button onClick={() => setBet(500)}>500</button>
            <button onClick={() => setBet(Math.max(10, Math.floor(jetonsCP)))} className="is-hot">MAX</button>
          </div>

          <div className="arc2-kpis">
            <div className="arc2-kpi"><span>Chutes</span><strong className="is-lime">{history.length}</strong></div>
            <div className="arc2-kpi"><span>Meilleure</span><strong className="is-gold">{history.length ? `${Math.max(...history)}x` : '—'}</strong></div>
            <div className="arc2-kpi"><span>Mode</span><strong>SOLO</strong></div>
          </div>

          <button
            onClick={() => void dropBall()}
            disabled={isMaintenance || bet > jetonsCP || dropping}
            className="arc2-action"
          >
            {dropping ? <Loader2 className="animate-spin" size={18} /> : bet > jetonsCP ? 'Solde insuffisant' : <>Lâcher la bille · {bet.toLocaleString('fr-FR')} CP</>}
          </button>

          <div className="arc2-legend">
            <span className="is-cold"><b>0.1x</b> bord</span>
            <span><b>0.5x</b> centre</span>
            <span><b>2.5x</b> aile</span>
            <span className="is-hot"><b>15x</b> outer</span>
          </div>
          <p className="mt-2 text-center text-[8px] font-semibold uppercase tracking-[0.12em] text-white/25">Le chemin et le multiplicateur sont calculés côté serveur.</p>
        </section>
      </div>
    </GameTableShell>
  );
}
