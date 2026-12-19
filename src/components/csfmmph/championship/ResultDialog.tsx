'use client';

import { Fragment, useEffect, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { saveMatchResultAction, saveMatchStatsAction } from '@/app/csfmmph/championships/[slug]/result-actions';
import type { ChampionshipMatch } from '@/lib/csfmmph/championship-view';
import { TeamIdentity, matchStatusLabel } from './parts';

const STATS_FIELDS = [
  { key: 'shots', label: 'Tirs (total)', max: 60, group: 'Tirs (tir cadré)' },
  { key: 'shotsOnTarget', label: 'Tirs cadrés', max: 60 },
  { key: 'possession', label: 'Possession (%)', max: 100 },
  { key: 'passAccuracy', label: 'Précision de passes (%)', max: 100 },
  { key: 'fouls', label: 'Fautes', max: 40 },
  { key: 'offsides', label: 'Hors-jeu', max: 30 },
] as const;

type StatsKey = (typeof STATS_FIELDS)[number]['key'];
type StatsDraft = Record<`home${Capitalize<StatsKey>}` | `away${Capitalize<StatsKey>}`, string>;

function capitalise(value: string) {
  return `${value.charAt(0).toUpperCase()}${value.slice(1)}` as Capitalize<StatsKey>;
}

function initialStats(match: ChampionshipMatch): StatsDraft {
  const draft = {} as StatsDraft;
  for (const field of STATS_FIELDS) {
    const key = capitalise(field.key);
    const home = match.stats?.home?.[field.key];
    const away = match.stats?.away?.[field.key];
    draft[`home${key}` as keyof StatsDraft] = typeof home === 'number' ? String(home) : '';
    draft[`away${key}` as keyof StatsDraft] = typeof away === 'number' ? String(away) : '';
  }
  return draft;
}

function numberOf(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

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
  const [stats, setStats] = useState<StatsDraft>(() => initialStats(match));
  const [advanced, setAdvanced] = useState(() => Boolean(match.stats));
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

    const statsPayload: Record<string, number | null> = {};
    for (const field of STATS_FIELDS) {
      const key = capitalise(field.key);
      statsPayload[`home${key}`] = numberOf(stats[`home${key}` as keyof StatsDraft]);
      statsPayload[`away${key}`] = numberOf(stats[`away${key}` as keyof StatsDraft]);
    }
    const homePossession = statsPayload.homePossession;
    const awayPossession = statsPayload.awayPossession;
    if (homePossession !== null && awayPossession !== null && homePossession + awayPossession !== 100) {
      setError('La possession doit totaliser 100 % (domicile + extérieur).');
      return;
    }
    for (const side of ['home', 'away'] as const) {
      const shots = statsPayload[`${side}Shots`];
      const targets = statsPayload[`${side}ShotsOnTarget`];
      if (shots !== null && targets !== null && targets > shots) {
        setError('Les tirs cadrés ne peuvent pas dépasser le nombre de tirs.');
        return;
      }
    }
    const hasStats = Object.values(statsPayload).some((value) => value !== null);

    startTransition(async () => {
      try {
        if (hasStats || match.stats) {
          const statsResult = await saveMatchStatsAction({
            matchId: match.id,
            seasonId,
            slug,
            stats: statsPayload,
          });
          if (!statsResult.ok) {
            setError(statsResult.message);
            return;
          }
        }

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
      } catch (cause) {
        // Deux pannes distinctes, deux réponses : un déploiement périme
        // l'identifiant de l'action (seul un rechargement répare) ; une erreur
        // serveur laisse la saisie intacte, donc on ne recharge pas.
        if (/server action|failed to find|not found/i.test(String(cause))) {
          setError('La page a été mise à jour entre-temps. Rechargement…');
          window.setTimeout(() => window.location.reload(), 1200);
          return;
        }
        setError("Enregistrement impossible : le serveur n'a pas traité la demande. Rien n'a été enregistré — réessayez.");
      }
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

          <details
            className="csf-ch-dialog__advanced"
            open={advanced}
            onToggle={(event) => setAdvanced((event.currentTarget as HTMLDetailsElement).open)}
          >
            <summary>
              Avancé — statistiques du match
              <span className="csf-ch-dialog__advanced-tag">facultatif · pèse sur les notes</span>
            </summary>
            <div className="csf-ch-dialog__advanced-grid">
              <span className="csf-ch-dialog__advanced-head">{match.home?.nickname ?? 'Domicile'}</span>
              <span className="csf-ch-dialog__advanced-head">Statistique</span>
              <span className="csf-ch-dialog__advanced-head">{match.away?.nickname ?? 'Extérieur'}</span>
              {STATS_FIELDS.map((field) => {
                const key = capitalise(field.key);
                const group = 'group' in field ? field.group : null;
                return (
                  <Fragment key={field.key}>
                    {group ? (
                      <span className="csf-ch-dialog__advanced-group">{group}</span>
                    ) : null}
                    <input
                      className="csf-ch-dialog__advanced-input"
                      type="number"
                      min={0}
                      max={field.max}
                      inputMode="numeric"
                      placeholder="–"
                      value={stats[`home${key}` as keyof StatsDraft]}
                      onChange={(event) => setStats((current) => ({ ...current, [`home${key}`]: event.target.value }))}
                      aria-label={`${field.label} — ${match.home?.nickname ?? 'domicile'}`}
                    />
                    <span className="csf-ch-dialog__advanced-label">{field.label}</span>
                    <input
                      className="csf-ch-dialog__advanced-input"
                      type="number"
                      min={0}
                      max={field.max}
                      inputMode="numeric"
                      placeholder="–"
                      value={stats[`away${key}` as keyof StatsDraft]}
                      onChange={(event) => setStats((current) => ({ ...current, [`away${key}`]: event.target.value }))}
                      aria-label={`${field.label} — ${match.away?.nickname ?? 'extérieur'}`}
                    />
                  </Fragment>
                );
              })}
            </div>
            <p className="csf-ch-dialog__note">
              Tirs, possession, passes, fautes et hors-jeu comptent pour 60 % de la note du player.
              Laissez vide pour ne pas les relever : la note repart alors du résultat seul.
              Les tirs au but ne concernent qu’un match à élimination directe : laissez les deux
              cases vides s’il n’y en a pas eu.
            </p>
          </details>

          <div className="csf-ch-dialog__penalties">
            <label className="csf-ch-dialog__field">
              <span>Tirs au but — domicile (facultatif)</span>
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
              <span>Tirs au but — extérieur (facultatif)</span>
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
