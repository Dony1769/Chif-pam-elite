'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Crown, Sparkles } from 'lucide-react';
import { TopThreePicker } from './TopThreePicker';
import {
  abstainSpotlightAction,
  castSpotlightBallotAction,
  markRevealSeenAction,
} from '@/app/csfmmph/ballon-dor-actions';
import { FINAL_SCORE_FORMULA } from '@/lib/csfmmph/ballon-dor';
import { playSfx } from '@/lib/csfmmph/sfx';
import type { BallonDorSpotlight as SpotlightState } from '@/server/csfmmph/ballon-dor';

const REVEAL_STEPS = [1400, 2800, 4200, 5600, 7200];

function formatDeadline(value: string | null) {
  if (!value) return null;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(
    new Date(value),
  );
}

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const media = window.matchMedia(REDUCED_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function useReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => false,
  );
}

const noopSubscribe = () => () => {};

export function BallonDorSpotlight({ state }: { state: SpotlightState }) {
  // Le portail n'existe que côté navigateur : le serveur rend `false`, le client
  // `true`, sans effet ni état intermédiaire.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  if (!mounted || state.kind === 'none') return null;

  return createPortal(
    state.kind === 'reveal'
      ? <Reveal state={state} />
      : <Vote state={state} />,
    document.body,
  );
}

function useLockedScroll() {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
}

function Vote({ state }: { state: Extract<SpotlightState, { kind: 'vote' | 'admin_vote' }> }) {
  useLockedScroll();
  const router = useRouter();
  const [picks, setPicks] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirmAbstain, setConfirmAbstain] = useState(false);
  const [pending, start] = useTransition();

  const isAdmin = state.kind === 'admin_vote';
  const deadline = formatDeadline(state.closesAt);
  const ready = picks.length === 3;

  const submit = () => {
    if (!ready || pending) return;
    start(async () => {
      const result = await castSpotlightBallotAction({ editionId: state.editionId, ranking: picks });
      if (!result.ok) {
        playSfx('error');
        setError(result.message);
        return;
      }
      playSfx('success');
      router.refresh();
    });
  };

  const abstain = () => {
    if (pending) return;
    start(async () => {
      const result = await abstainSpotlightAction({ editionId: state.editionId });
      if (!result.ok) {
        playSfx('error');
        setError(result.message);
        return;
      }
      router.refresh();
    });
  };

  return (
    <div className="csf-spot" role="dialog" aria-modal="true" aria-labelledby="csf-spot-title" data-kind="vote">
      <div className="csf-spot__veil" aria-hidden />
      <div className="csf-spot__panel csf-spot__panel--vote">
        <div className="csf-spot__halo" aria-hidden />
        <p className="csf-spot__kicker">
          <Sparkles size={14} aria-hidden /> {isAdmin ? 'Ballon d’Or · vote des ADM' : 'Ballon d’Or · vote des players'}
        </p>
        <h2 id="csf-spot-title" className="csf-spot__title">
          {isAdmin ? 'Votre top 3' : 'Ton top 3'}
        </h2>
        <p className="csf-spot__lead">
          {state.label} · vingt nommés. {isAdmin
            ? 'Classez les trois meilleurs ; votre voix pèse selon votre rôle.'
            : 'Choisis tes trois meilleurs : 5, 3 puis 1 point.'}
          {deadline ? ` Vote ouvert jusqu’au ${deadline}.` : ''}
        </p>

        <TopThreePicker
          nominees={state.nominees}
          selfId={state.selfId}
          picks={picks}
          onChange={setPicks}
          compact
          tone={isAdmin ? 'vous' : 'tu'}
        />

        {error ? <p className="csf-spot__error" role="alert">{error}</p> : null}

        <div className="csf-spot__actions">
          {confirmAbstain ? (
            <div className="csf-spot__confirm">
              <p>Ton abstention est définitive pour cette édition. Confirmer ?</p>
              <div>
                <button type="button" className="csf-btn csf-btn--ghost csf-btn--sm" onClick={() => setConfirmAbstain(false)}>
                  Revenir
                </button>
                <button type="button" className="csf-btn csf-btn--danger csf-btn--sm" onClick={abstain} disabled={pending}>
                  Je m’abstiens
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="csf-spot__skip" onClick={() => setConfirmAbstain(true)} disabled={pending}>
              Je ne vote pas
            </button>
          )}

          <button
            type="button"
            className="csf-btn csf-btn--primary csf-spot__submit"
            onClick={submit}
            disabled={!ready || pending}
          >
            {pending ? 'Envoi…' : ready ? 'Valider mon top 3' : `Encore ${3 - picks.length}`}
          </button>
        </div>

        <p className="csf-spot__foot">
          Un seul bulletin par personne. Voter pour soi-même est impossible. Le vote reste facultatif.
        </p>
      </div>
    </div>
  );
}

function Reveal({ state }: { state: Extract<SpotlightState, { kind: 'reveal' }> }) {
  useLockedScroll();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const reduced = useReducedMotion();
  const [pending, start] = useTransition();
  const sounded = useRef(false);

  const podium = useMemo(() => state.top.slice().sort((a, b) => b.place - a.place), [state.top]);
  const runnerUps = podium.filter((row) => row.place > 1);
  const winner = state.winner;

  // Le mouvement réduit ne raccourcit pas la révélation : il la donne d'un coup.
  const visibleStep = reduced ? REVEAL_STEPS.length : step;

  useEffect(() => {
    if (reduced) return;
    const timers = REVEAL_STEPS.map((delay, index) => window.setTimeout(() => setStep(index + 1), delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [reduced]);

  const done = visibleStep >= REVEAL_STEPS.length;

  useEffect(() => {
    if (done && !sounded.current) {
      sounded.current = true;
      playSfx('trophy');
    }
  }, [done]);

  const close = () => {
    if (pending) return;
    start(async () => {
      await markRevealSeenAction({ editionId: state.editionId });
      router.refresh();
    });
  };

  return (
    <div className="csf-spot" role="dialog" aria-modal="true" aria-labelledby="csf-spot-reveal" data-kind="reveal">
      <div className="csf-spot__veil" aria-hidden />
      <div className="csf-spot__curtain" aria-hidden>
        <span /><span /><span /><span />
      </div>

      <div className="csf-spot__panel csf-spot__panel--reveal">
        <p className="csf-spot__kicker">
          <Crown size={14} aria-hidden /> {state.label}
        </p>
        <h2 id="csf-spot-reveal" className="csf-spot__title csf-spot__title--cinema">
          Le Ballon d’Or
        </h2>

        <ol className="csf-spot__podium">
          {runnerUps.map((row, index) => {
            const visible = visibleStep >= index + 1;
            return (
              <li
                key={row.memberId}
                className={`csf-spot__rank${visible ? ' is-in' : ''}`}
                data-place={row.place}
              >
                <span className="csf-spot__rank-n">{row.place}</span>
                <span className="csf-spot__rank-id">
                  <b>{row.nickname}</b>
                  <small>{row.club} · {row.communityCode}</small>
                </span>
                <span className="csf-spot__rank-meta">
                  <em>{row.rating.toFixed(2)}</em>
                  <small>note</small>
                </span>
              </li>
            );
          })}
        </ol>

        {winner ? (
          <article className={`csf-spot__winner${done ? ' is-in' : ''}`}>
            <div className="csf-spot__rays" aria-hidden />
            <span className="csf-spot__crown" aria-hidden>★</span>
            <p className="csf-spot__winner-kicker">Lauréat</p>
            <h3 className="csf-spot__winner-name">{winner.nickname}</h3>
            <p className="csf-spot__winner-club">
              {winner.club} <span>·</span> {winner.communityCode}
            </p>
            <dl className="csf-spot__stats">
              <div><dt>Note</dt><dd>{winner.rating.toFixed(2)}</dd></div>
              <div><dt>Matchs</dt><dd>{winner.matches}</dd></div>
              <div><dt>Performances</dt><dd>{winner.performance.toFixed(0)}</dd></div>
              <div><dt>Palmarès</dt><dd>{winner.honours.toFixed(0)}</dd></div>
              <div><dt>Voix</dt><dd>{winner.votePoints.toFixed(0)}</dd></div>
              <div><dt>Score final</dt><dd>{winner.score.toFixed(2)}</dd></div>
            </dl>
            <p className="csf-spot__formula">{FINAL_SCORE_FORMULA}</p>
          </article>
        ) : null}

        <div className="csf-spot__actions csf-spot__actions--reveal">
          <button
            type="button"
            className="csf-btn csf-btn--primary"
            onClick={close}
            disabled={!done || pending}
          >
            {done ? 'Continuer' : 'Révélation…'}
          </button>
        </div>
      </div>
    </div>
  );
}
