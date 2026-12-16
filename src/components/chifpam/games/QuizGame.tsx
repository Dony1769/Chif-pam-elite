'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Brain, CheckCircle2, ChevronLeft, Coins, Loader2, RotateCcw, Sparkles, Timer, Trophy, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { GameTableShell } from '@/components/game/GameTableShell';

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

  const resultMessage = useMemo(() => {
    if (payout > stake) return `Gain net +${(payout - stake).toLocaleString('fr-FR')} CP, crédité côté serveur.`;
    if (payout === stake && payout > 0) return 'Mise rendue. Aucun profit crédité (budget ou score insuffisant).';
    return 'Pas de gain cette fois. La prochaine sera la bonne.';
  }, [payout, stake]);

  return (
    <GameTableShell game="quiz" title="Pulse Quiz" accent="violet" className="arc2-game min-h-screen font-sans select-none">
      <div className="arc2-wrap arc2-rise">
        <header className="arc2-hud">
          <Link href="/client/arcade" className="arc2-hud__back" aria-label="Retour à l’arcade">
            <ChevronLeft size={20} />
          </Link>
          <div className="arc2-hud__brand">
            <p>Night Circuit · Savoir</p>
            <strong>Pulse Quiz</strong>
          </div>
          <div className="arc2-hud__balance"><Coins size={13} /> {balance.toLocaleString('fr-FR')} <small>CP</small></div>
        </header>

        {phase === 'lobby' ? (
          <>
            <section className="arc2-stage">
              <div className="arc2-stage__inner">
                <div className="arc2-stage__top">
                  <span className="arc2-stage__label">Cinq questions · zéro hasard</span>
                  <span className="arc2-live">Serveur</span>
                </div>
                <div className="py-8 text-center">
                  <div className="mx-auto grid size-16 place-items-center rounded-3xl border border-[rgba(184,245,106,.22)] bg-[rgba(184,245,106,.08)] text-[var(--arc2-lime)]">
                    <Brain size={30} />
                  </div>
                  <h1 className="arc2-title mt-5 text-4xl">Cinq questions.<br />Une seule trajectoire.</h1>
                  <p className="arc2-copy mx-auto mt-3 max-w-sm">Les questions sont tirées côté serveur. Le client ne connaît jamais la bonne réponse avant validation.</p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <span className="arc2-history__chip"><Timer size={10} className="mr-1 inline" /> 15 s / question</span>
                    <span className="arc2-history__chip is-high"><Trophy size={10} className="mr-1 inline" /> 5/5 = ×4</span>
                    <span className="arc2-history__chip"><Sparkles size={10} className="mr-1 inline" /> 3/5 = ×1,2</span>
                  </div>
                </div>
              </div>
            </section>

            <section className="arc2-console">
              <div className="arc2-fields">
                <div className="arc2-field">
                  <label><Coins size={10} /> Mise CP</label>
                  <input
                    type="number"
                    min={MIN_STAKE}
                    step={25}
                    value={stake}
                    onChange={(event) => setStake(Math.max(MIN_STAKE, Math.floor(Number(event.target.value) || MIN_STAKE)))}
                    className="arc2-input"
                    aria-label="Mise en CP"
                  />
                </div>
                <div className="arc2-field">
                  <label><Trophy size={10} /> Gain max</label>
                  <div className="arc2-input flex items-center justify-center text-[var(--arc2-gold)]">×4</div>
                </div>
              </div>
              <div className="arc2-quick">
                {[25, 50, 100, 250].map((value) => (
                  <button key={value} type="button" onClick={() => setStake(value)} className={stake === value ? 'is-hot' : ''}>{value}</button>
                ))}
                <button type="button" onClick={() => setStake(Math.max(MIN_STAKE, balance))}>MAX</button>
              </div>
              <div className="arc2-kpis">
                <div className="arc2-kpi"><span>Questions</span><strong className="is-lime">5</strong></div>
                <div className="arc2-kpi"><span>Temps</span><strong>15s</strong></div>
                <div className="arc2-kpi"><span>Plafond</span><strong className="is-gold">×4</strong></div>
              </div>
              <button type="button" onClick={() => void start()} disabled={busy || stake > balance} className="arc2-action">
                {busy ? <Loader2 size={18} className="animate-spin" /> : <><Brain size={17} /> Lancer le quiz</>}
              </button>
              {error ? <p className="arc2-toast">{error}</p> : null}
            </section>
          </>
        ) : null}

        {phase === 'playing' && question ? (
          <section className="arc2-stage">
            <div className="arc2-stage__inner">
              <div className="arc2-stage__top">
                <span className="arc2-stage__label">Question {index + 1} / {questions.length}</span>
                <span className={`arc2-live ${timeLeft <= 5 ? 'text-[#ff9aab]' : ''}`}>{timeLeft}s</span>
              </div>
              <div className="arc2-timer">
                <span>{question.category} · {question.difficulty}</span>
                <span>{correctCount} bonne{correctCount > 1 ? 's' : ''}</span>
              </div>
              <div className="arc2-progress mt-2"><i style={{ width: `${timerPercent}%` }} /></div>
              <h2 className="arc2-question">{question.prompt}</h2>
              <div className="arc2-options">
                {question.options.map((option, optionIndex) => {
                  const state = !feedback ? '' : optionIndex === correctIndex ? 'is-correct' : optionIndex === selected ? 'is-wrong' : 'is-muted';
                  return (
                    <button
                      key={`${question.id}-${optionIndex}`}
                      type="button"
                      disabled={busy || Boolean(feedback)}
                      onClick={() => void answer(optionIndex)}
                      className={`arc2-option ${state}`}
                    >
                      <span className="arc2-option__letter">{String.fromCharCode(65 + optionIndex)}</span>
                      {option}
                    </button>
                  );
                })}
              </div>
              {feedback ? (
                <div className={`mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-[10px] font-bold ${feedback === 'correct' ? 'border-[rgba(184,245,106,.25)] bg-[rgba(184,245,106,.08)] text-[#dcffb8]' : 'border-[rgba(255,113,139,.25)] bg-[rgba(255,113,139,.08)] text-[#ffc6d0]'}`}>
                  {feedback === 'correct' ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                  {feedback === 'correct' ? 'Bonne réponse.' : timedOut ? 'Temps écoulé.' : 'Mauvaise réponse.'}
                </div>
              ) : null}
              {busy && !feedback ? <p className="mt-2 flex items-center gap-2 text-[9px] font-bold uppercase tracking-[0.12em] text-white/30"><Loader2 size={11} className="animate-spin" /> Validation serveur…</p> : null}
              <button type="button" onClick={() => void forfeit()} className="arc2-subaction mt-3">Quitter la partie</button>
            </div>
          </section>
        ) : null}

        {phase === 'result' ? (
          <section className="arc2-stage">
            <div className="arc2-result">
              <div className="arc2-result__icon">{payout > 0 ? <Trophy size={28} /> : <Brain size={28} />}</div>
              <p className="arc2-kicker mt-4">Résultat</p>
              <h2>{correctCount} / {questions.length}</h2>
              <p className="mt-2 text-2xl font-black text-[var(--arc2-lime)]">{payout.toLocaleString('fr-FR')} CP crédités</p>
              <p className="arc2-copy">{resultMessage}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => { setPhase('lobby'); setTicketId(null); void loadBalance(); }} className="arc2-action is-ghost w-auto px-5">
                  <RotateCcw size={14} /> Rejouer
                </button>
                <Link href="/client/arcade" className="arc2-action is-ghost w-auto px-5">Retour à l’arcade</Link>
              </div>
            </div>
          </section>
        ) : null}
      </div>
    </GameTableShell>
  );
}
