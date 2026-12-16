'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Brain, CheckCircle2, Coins, Loader2, RotateCcw, Sparkles, Timer, Trophy, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { GameTableDock } from '@/components/game/GameTableDock';

type Question = {
  id: string;
  prompt: string;
  options: string[];
  category: string;
  difficulty: string;
};

type StartResponse = {
  ticket_id: string;
  stake_cp: number;
  max_payout_cp: number;
  balance: number;
  questions: Question[];
};

type AnswerResponse = {
  finished: boolean;
  correct_index?: number;
  correct_count?: number;
  payout_cp?: number;
  balance?: number;
  next_index?: number;
  timed_out?: boolean;
  closed?: boolean;
  status?: string;
};

const MIN_STAKE = 25;
const QUESTION_SECONDS = 15;

export function QuizGame() {
  const [phase, setPhase] = useState<'lobby' | 'playing' | 'result'>('lobby');
  const [stake, setStake] = useState(25);
  const [balance, setBalance] = useState(0);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [payout, setPayout] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [correctIndex, setCorrectIndex] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [timeLeft, setTimeLeft] = useState(QUESTION_SECONDS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<'correct' | 'wrong' | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lockedRef = useRef(false);

  const loadBalance = useCallback(async () => {
    const { data } = await supabase.rpc('chifpam_wallet_config');
    if (data) setBalance(Number(data.balance_cp) || 0);
  }, []);

  useEffect(() => {
    void loadBalance();
  }, [loadBalance]);

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const start = async () => {
    if (busy) return;
    if (stake < MIN_STAKE) {
      setError(`Mise minimale : ${MIN_STAKE} CP.`);
      return;
    }
    if (stake > balance) {
      setError('Solde CP insuffisant.');
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('chifpam_quiz_start', { p_stake_cp: stake });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const response = data as StartResponse;
    setTicketId(response.ticket_id);
    setQuestions(response.questions ?? []);
    setBalance(response.balance);
    setIndex(0);
    setCorrectCount(0);
    setPayout(0);
    setSelected(null);
    setCorrectIndex(null);
    setTimedOut(false);
    setFeedback(null);
    setTimeLeft(QUESTION_SECONDS);
    setPhase('playing');
  };

  const answer = useCallback(async (choice: number) => {
    if (!ticketId || lockedRef.current) return;
    lockedRef.current = true;
    stopTimer();
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('chifpam_quiz_answer', {
      p_ticket_id: ticketId,
      p_choice: choice,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      lockedRef.current = false;
      return;
    }
    const response = data as AnswerResponse;
    if (response.closed) {
      setPhase('result');
      setPayout(response.payout_cp ?? 0);
      setBalance(response.balance ?? balance);
      lockedRef.current = false;
      return;
    }
    setSelected(choice);
    setCorrectIndex(response.correct_index ?? null);
    setCorrectCount(response.correct_count ?? 0);
    setTimedOut(Boolean(response.timed_out));
    setFeedback(choice >= 0 && choice === response.correct_index ? 'correct' : 'wrong');
    if (response.balance !== undefined) setBalance(response.balance);

    if (response.finished) {
      setPayout(response.payout_cp ?? 0);
      setPhase('result');
      lockedRef.current = false;
      return;
    }

    window.setTimeout(() => {
      setIndex(response.next_index ?? index + 1);
      setSelected(null);
      setCorrectIndex(null);
      setFeedback(null);
      setTimedOut(false);
      setTimeLeft(QUESTION_SECONDS);
      lockedRef.current = false;
    }, 1100);
  }, [balance, index, ticketId]);

  useEffect(() => {
    if (phase !== 'playing' || feedback) return;
    stopTimer();
    timerRef.current = setInterval(() => {
      setTimeLeft((current) => {
        if (current <= 1) {
          stopTimer();
          void answer(-1);
          return 0;
        }
        return current - 1;
      });
    }, 1000);
    return stopTimer;
  }, [phase, index, feedback, answer]);

  const forfeit = async () => {
    if (!ticketId) {
      setPhase('lobby');
      return;
    }
    await supabase.rpc('chifpam_quiz_forfeit', { p_ticket_id: ticketId });
    stopTimer();
    setTicketId(null);
    setPhase('lobby');
    void loadBalance();
  };

  const question = questions[index];
  const timerPercent = Math.max(0, Math.min(100, (timeLeft / QUESTION_SECONDS) * 100));

  const optionClass = (optionIndex: number) => {
    if (!feedback || correctIndex === null) return 'cpn-card hover:-translate-y-0.5 hover:border-white/20';
    if (optionIndex === correctIndex) return 'border-emerald-300/50 bg-emerald-300/10 text-emerald-100';
    if (optionIndex === selected) return 'border-rose-300/50 bg-rose-300/10 text-rose-100';
    return 'opacity-55';
  };

  const resultMessage = useMemo(() => {
    if (payout > stake) return `Gain net +${(payout - stake).toLocaleString('fr-FR')} CP, crédité côté serveur.`;
    if (payout === stake && payout > 0) return 'Mise rendue. Aucun profit crédité (budget ou score insuffisant).';
    return 'Pas de gain cette fois. La prochaine sera la bonne.';
  }, [payout, stake]);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <GameTableDock game="quiz" title="Quiz Insights" floating />
      <div className="flex items-center justify-between gap-3">
        <Link href="/client/arcade" className="cpn-btn cpn-btn--ghost cpn-btn--sm">
          <ArrowLeft size={14} /> Arcade
        </Link>
        <div className="cpn-pill"><Coins size={11} /> {balance.toLocaleString('fr-FR')} CP</div>
      </div>

      {phase === 'lobby' ? (
        <>
          <section className="cpn-hero" data-accent="violet">
            <div className="cpn-hero__art" aria-hidden="true" />
            <div className="cpn-hero__grid">
              <div>
                <p className="cpn-kicker cpn-kicker--accent"><Brain size={12} /> Savoir</p>
                <h1 className="cpn-h1 mt-3">Quiz Insights.<br />Cinq questions, zéro hasard.</h1>
                <p className="cpn-lead mt-4 max-w-xl">
                  Les questions sont tirées côté serveur. Le client ne connaît jamais la bonne réponse
                  avant validation. 15 secondes par question, résultat calculé en SQL.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <span className="cpn-pill cpn-pill--accent"><Timer size={11} /> 15 s / question</span>
                  <span className="cpn-pill"><Trophy size={11} /> 5/5 = ×4</span>
                  <span className="cpn-pill cpn-pill--gold"><Sparkles size={11} /> 3/5 = ×1,2</span>
                </div>
              </div>
              <div className="cpn-card p-5" data-accent="violet">
                <p className="cpn-kicker">Mise de départ</p>
                <div className="mt-3 flex gap-2">
                  <input
                    type="number"
                    min={MIN_STAKE}
                    step={25}
                    value={stake}
                    onChange={(event) => setStake(Math.max(MIN_STAKE, Math.floor(Number(event.target.value) || MIN_STAKE)))}
                    className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 text-sm font-bold text-white outline-none"
                  />
                  <button type="button" onClick={() => void start()} disabled={busy} className="cpn-btn cpn-btn--primary">
                    {busy ? <Loader2 size={14} className="animate-spin" /> : <Brain size={14} />} Jouer
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[25, 50, 100, 250].map((value) => (
                    <button key={value} type="button" onClick={() => setStake(value)} className={`cpn-pill ${stake === value ? 'cpn-pill--accent' : ''}`}>
                      {value} CP
                    </button>
                  ))}
                </div>
                <p className="cpn-small mt-3">Mise minimale {MIN_STAKE} CP. Le gain est plafonné par le budget de récompenses.</p>
              </div>
            </div>
          </section>
          {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="cpn-card cpn-card__pad"><p className="cpn-kicker">3/5</p><p className="mt-2 text-2xl font-black">×1,2</p><p className="cpn-small">La mise revient avec un petit bonus.</p></div>
            <div className="cpn-card cpn-card__pad"><p className="cpn-kicker">4/5</p><p className="mt-2 text-2xl font-black">×2</p><p className="cpn-small">Deux fois la mise.</p></div>
            <div className="cpn-card cpn-card__pad"><p className="cpn-kicker">5/5</p><p className="mt-2 text-2xl font-black text-[var(--cpn-gold)]">×4</p><p className="cpn-small">Le plafond du format.</p></div>
          </section>
        </>
      ) : null}

      {phase === 'playing' && question ? (
        <>
          <section className="cpn-card cpn-card__pad" data-accent="violet">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="cpn-kicker">Question {index + 1} / {questions.length}</p>
                <p className="mt-1 text-sm font-bold text-white/70">{question.category} · {question.difficulty}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`cpn-pill ${timeLeft <= 5 ? 'border-rose-300/30 text-rose-200' : ''}`}><Timer size={11} /> {timeLeft}s</span>
                <span className="cpn-pill cpn-pill--gold">{correctCount} bonne(s)</span>
              </div>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/8">
              <div className="h-full rounded-full bg-[var(--cpn-accent)] transition-all duration-1000" style={{ width: `${timerPercent}%` }} />
            </div>
            <h2 className="mt-5 text-xl font-black leading-snug text-white sm:text-2xl">{question.prompt}</h2>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              {question.options.map((option, optionIndex) => (
                <button
                  key={`${question.id}-${optionIndex}`}
                  type="button"
                  disabled={busy || Boolean(feedback)}
                  onClick={() => void answer(optionIndex)}
                  className={`rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 text-left text-sm font-semibold transition ${optionClass(optionIndex)}`}
                >
                  <span className="mr-2 inline-grid size-6 place-items-center rounded-lg bg-white/8 text-[10px] font-black text-white/55">
                    {String.fromCharCode(65 + optionIndex)}
                  </span>
                  {option}
                </button>
              ))}
            </div>
            {feedback ? (
              <div className={`mt-4 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${feedback === 'correct' ? 'border-emerald-300/25 bg-emerald-300/10 text-emerald-200' : 'border-rose-300/25 bg-rose-300/10 text-rose-200'}`}>
                {feedback === 'correct' ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                {feedback === 'correct' ? 'Bonne réponse.' : timedOut ? 'Temps écoulé.' : 'Mauvaise réponse.'}
                {correctIndex !== null ? <span className="ml-auto text-white/45">Bonne réponse : {String.fromCharCode(65 + correctIndex)}</span> : null}
              </div>
            ) : null}
            {busy && !feedback ? <p className="cpn-small mt-3 flex items-center gap-2"><Loader2 size={12} className="animate-spin" /> Validation serveur…</p> : null}
          </section>
          {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}
          <button type="button" onClick={() => void forfeit()} className="cpn-btn cpn-btn--ghost cpn-btn--sm">
            Quitter la partie
          </button>
        </>
      ) : null}

      {phase === 'result' ? (
        <section className="cpn-card cpn-card__pad text-center" data-accent={payout > 0 ? 'gold' : 'violet'}>
          <div className="mx-auto grid size-16 place-items-center rounded-3xl border border-white/10 bg-white/5">
            {payout > 0 ? <Trophy size={28} className="text-[var(--cpn-gold)]" /> : <Brain size={28} className="text-white/55" />}
          </div>
          <p className="cpn-kicker mt-4">Résultat</p>
          <h2 className="mt-2 text-3xl font-black">{correctCount} / {questions.length}</h2>
          <p className="mt-2 text-2xl font-black text-[var(--cpn-gold)]">{payout.toLocaleString('fr-FR')} CP crédités</p>
          <p className="cpn-small mt-2">{resultMessage}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => { setPhase('lobby'); setTicketId(null); void loadBalance(); }} className="cpn-btn cpn-btn--primary">
              <RotateCcw size={14} /> Rejouer
            </button>
            <Link href="/client/arcade" className="cpn-btn cpn-btn--ghost">Retour à l’arcade</Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
