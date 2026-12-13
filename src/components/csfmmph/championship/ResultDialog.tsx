'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { saveMatchResultAction } from '@/app/csfmmph/championships/[slug]/result-actions';
import type { ChampionshipMatch } from '@/lib/csfmmph/championship-view';
import { TeamIdentity, matchStatusLabel } from './parts';

export function ResultDialog({
  match,
  seasonId,
  slug,
  onClose,
}: {
  match: ChampionshipMatch;
  seasonId: string;
  slug: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [home, setHome] = useState(String(match.homeScore ?? 0));
  const [away, setAway] = useState(String(match.awayScore ?? 0));
  const [homePen, setHomePen] = useState(match.homePenalties === null ? '' : String(match.homePenalties));
  const [awayPen, setAwayPen] = useState(match.awayPenalties === null ? '' : String(match.awayPenalties));
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const homeRef = useRef<HTMLInputElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const correcting = match.counted;

  useEffect(() => {
    homeRef.current?.select();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, [onClose]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const finalize = submitter?.value !== 'live';

    const hasPenalties = homePen.trim() !== '' || awayPen.trim() !== '';
    if (hasPenalties && (homePen.trim() === '' || awayPen.trim() === '')) {
      setError('Renseignez les deux séries de tirs au but, ou aucune.');
      return;
    }

    startTransition(async () => {
      const result = await saveMatchResultAction({
        matchId: match.id,
        seasonId,
        slug,
        homeScore: Number(home),
        awayScore: Number(away),
        homePenalties: hasPenalties ? Number(homePen) : null,
        awayPenalties: hasPenalties ? Number(awayPen) : null,
        reason: reason.trim() || undefined,
        finalize,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setSuccess(result.message);
      router.refresh();
      closeTimer.current = setTimeout(onClose, 900);
    });
  }

  const round = match.roundLabel ?? (match.matchday ? `Journée ${match.matchday}` : 'Match');

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="csf-ch-dialog"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="csf-ch-dialog__card" role="dialog" aria-modal="true" aria-labelledby="csf-ch-dialog-title">
        <div className="csf-ch-dialog__head">
          <div>
            <h2 className="csf-ch-dialog__title" id="csf-ch-dialog-title">
              {correcting ? 'Corriger le résultat' : match.status === 'live' ? 'Mettre à jour le score' : 'Saisir le résultat'}
            </h2>
            <p className="csf-ch-dialog__meta">
              {round} · {matchStatusLabel(match.status)}
            </p>
          </div>
          <button type="button" className="csf-ch-dialog__close" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </div>

        <form onSubmit={submit}>
          <div className="csf-ch-dialog__score">
            <div className="csf-ch-dialog__side">
              <TeamIdentity team={match.home} size="md" align="start" />
              <input
                ref={homeRef}
                className="csf-ch-dialog__input"
                type="number"
                min={0}
                max={99}
                inputMode="numeric"
                value={home}
                onChange={(event) => setHome(event.target.value)}
                aria-label={`Score de ${match.home?.name ?? 'l’équipe à domicile'}`}
                required
              />
            </div>
            <span className="csf-ch-dialog__sep" aria-hidden>—</span>
            <div className="csf-ch-dialog__side">
              <TeamIdentity team={match.away} size="md" align="end" />
              <input
                className="csf-ch-dialog__input"
                type="number"
                min={0}
                max={99}
                inputMode="numeric"
                value={away}
                onChange={(event) => setAway(event.target.value)}
                aria-label={`Score de ${match.away?.name ?? 'l’équipe à l’extérieur'}`}
                required
              />
            </div>
          </div>

          <div className="csf-ch-dialog__penalties">
            <label className="csf-ch-dialog__field">
              <span>Tirs au but — domicile</span>
              <input
                type="number"
                min={0}
                max={99}
                inputMode="numeric"
                value={homePen}
                onChange={(event) => setHomePen(event.target.value)}
                placeholder="—"
              />
            </label>
            <label className="csf-ch-dialog__field">
              <span>Tirs au but — extérieur</span>
              <input
                type="number"
                min={0}
                max={99}
                inputMode="numeric"
                value={awayPen}
                onChange={(event) => setAwayPen(event.target.value)}
                placeholder="—"
              />
            </label>
          </div>

          {correcting ? (
            <label className="csf-ch-dialog__field">
              <span>Motif de la correction</span>
              <input
                type="text"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Correction depuis la page du championnat"
                maxLength={140}
              />
            </label>
          ) : (
            <p className="csf-ch-dialog__note">
              « Laisser en cours » garde le score provisoire : le match reste ouvert et le classement
              ne bouge pas. « Terminer » valide le résultat et met à jour le classement.
            </p>
          )}

          {error ? <p className="csf-ch-dialog__error" role="alert">{error}</p> : null}
          {success ? <p className="csf-ch-dialog__ok" role="status">{success}</p> : null}

          <div className="csf-ch-dialog__actions">
            <button type="button" className="csf-btn csf-btn--ghost csf-btn--sm" onClick={onClose} disabled={pending}>
              Annuler
            </button>
            {correcting ? (
              <button type="submit" className="csf-btn csf-btn--gold csf-btn--sm" disabled={pending}>
                {pending ? 'Enregistrement…' : 'Enregistrer la correction'}
              </button>
            ) : (
              <>
                <button type="submit" name="intent" value="live" className="csf-btn csf-btn--ghost csf-btn--sm" disabled={pending}>
                  Laisser en cours
                </button>
                <button type="submit" name="intent" value="finish" className="csf-btn csf-btn--gold csf-btn--sm" disabled={pending}>
                  {pending ? 'Enregistrement…' : 'Terminer'}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
