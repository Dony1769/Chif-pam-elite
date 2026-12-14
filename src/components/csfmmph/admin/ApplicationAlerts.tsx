'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardList, X } from 'lucide-react';
import { supabaseClient } from '@/lib/supabase-client';
import {
  pendingApplicationAlertsAction,
  type ApplicationAlertItem,
} from '@/app/csfmmph/admin/application-alerts-actions';

const MAX_VISIBLE = 3;
const DISMISS_MS = 12000;
const SUMMARY_MS = 20000;
const POLL_MS = 45000;
const SUMMARY_KEY = 'csf:applications-summary';

type Toast = ApplicationAlertItem & { closing?: boolean };

function timeAgo(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

/**
 * Superposition d'alertes pour les ADM : un résumé des candidatures déjà en
 * attente s'affiche dès l'arrivée sur la communauté (une fois par session),
 * puis chaque nouvelle candidature apparaît en haut de l'écran. Realtime quand
 * la table est publiée, sondage en secours pour ne jamais rater une candidature.
 */
export function ApplicationAlerts({ initialPending = 0 }: { initialPending?: number }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [summary, setSummary] = useState(0);
  const seen = useRef<Set<string> | null>(null);
  const timers = useRef<Map<string, number>>(new Map());

  const close = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((list) => list.map((toast) => (toast.id === id ? { ...toast, closing: true } : toast)));
    window.setTimeout(() => {
      setToasts((list) => list.filter((toast) => toast.id !== id));
    }, 220);
  }, []);

  const schedule = useCallback((id: string) => {
    if (timers.current.has(id)) return;
    timers.current.set(id, window.setTimeout(() => close(id), DISMISS_MS));
  }, [close]);

  const hold = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const sync = useCallback(async () => {
    try {
      const list = await pendingApplicationAlertsAction();
      if (!seen.current) {
        seen.current = new Set(list.map((item) => item.id));
        return;
      }
      const fresh = list.filter((item) => !seen.current?.has(item.id));
      if (fresh.length === 0) return;
      fresh.forEach((item) => seen.current?.add(item.id));
      setToasts((current) => {
        const ids = new Set(fresh.map((item) => item.id));
        return [...fresh, ...current.filter((toast) => !ids.has(toast.id))];
      });
    } catch {
      // Silencieux : la prochaine synchronisation réessaiera.
    }
  }, []);

  useEffect(() => {
    if (initialPending <= 0) return;
    try {
      if (window.sessionStorage.getItem(SUMMARY_KEY)) return;
      window.sessionStorage.setItem(SUMMARY_KEY, '1');
    } catch {
      // Stockage indisponible : le résumé s'affiche à chaque chargement complet.
    }
    // Après hydratation : le serveur ne connaît pas sessionStorage, le résumé ne
    // peut donc apparaître qu'ici.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSummary(initialPending);
    const timer = window.setTimeout(() => setSummary(0), SUMMARY_MS);
    return () => window.clearTimeout(timer);
  }, [initialPending]);

  useEffect(() => {
    const timerMap = timers.current;
    let active = true;
    void sync();

    const channel = supabaseClient
      .channel('csf-application-alerts')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'csf_season_applications' },
        () => {
          if (active) void sync();
        },
      )
      .subscribe();

    const poll = window.setInterval(() => {
      if (active) void sync();
    }, POLL_MS);
    const onVisibility = () => {
      if (active && document.visibilityState === 'visible') void sync();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisibility);
      timerMap.forEach((timer) => window.clearTimeout(timer));
      timerMap.clear();
      void supabaseClient.removeChannel(channel);
    };
  }, [sync]);

  useEffect(() => {
    toasts.slice(0, MAX_VISIBLE).forEach((toast) => schedule(toast.id));
  }, [toasts, schedule]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setToasts([]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (toasts.length === 0 && summary === 0) return null;

  const visible = toasts.slice(0, MAX_VISIBLE);
  const overflow = toasts.length - visible.length;

  return (
    <div className="csf-alert-stack" role="status" aria-live="polite" aria-relevant="additions">
      {summary > 0 ? (
        <article className="csf-alert-pop csf-alert-pop--summary">
          <span className="csf-alert-pop__icon" aria-hidden>
            <ClipboardList size={17} strokeWidth={2} />
          </span>
          <div className="csf-alert-pop__body">
            <div className="csf-alert-pop__kicker">Candidatures en attente</div>
            <div className="csf-alert-pop__title">
              {summary} candidature{summary > 1 ? 's' : ''} à traiter
            </div>
            <div className="csf-alert-pop__meta">Accepter ou refuser depuis la file.</div>
          </div>
          <Link href="/csfmmph/admin/applications?status=open" className="csf-alert-pop__cta" onClick={() => setSummary(0)}>
            Traiter
          </Link>
          <button type="button" className="csf-alert-pop__close" onClick={() => setSummary(0)} aria-label="Fermer l’alerte">
            <X size={14} aria-hidden />
          </button>
        </article>
      ) : null}
      {visible.map((toast) => (
        <article
          key={toast.id}
          className={`csf-alert-pop${toast.closing ? ' is-closing' : ''}`}
          data-status={toast.status}
          onMouseEnter={() => hold(toast.id)}
          onMouseLeave={() => schedule(toast.id)}
        >
          <span className="csf-alert-pop__icon" aria-hidden>
            <ClipboardList size={17} strokeWidth={2} />
          </span>
          <div className="csf-alert-pop__body">
            <div className="csf-alert-pop__kicker">Nouvelle candidature</div>
            <div className="csf-alert-pop__title">
              {toast.nickname}
              {toast.code ? <span className="csf-alert-pop__code">{toast.code}</span> : null}
            </div>
            <div className="csf-alert-pop__meta">
              {toast.championship}
              {toast.seasonLabel ? ` · Saison ${toast.seasonLabel}` : ''}
              {toast.club ? ` · ${toast.club}` : ''}
              {' · '}
              {timeAgo(toast.createdAt)}
            </div>
          </div>
          <Link
            href={`/csfmmph/admin/applications?status=open${toast.championshipId ? `&championship=${toast.championshipId}` : ''}`}
            className="csf-alert-pop__cta"
            onClick={() => close(toast.id)}
          >
            Traiter
          </Link>
          <button
            type="button"
            className="csf-alert-pop__close"
            onClick={() => close(toast.id)}
            aria-label="Fermer l’alerte"
          >
            <X size={14} aria-hidden />
          </button>
          <span className="csf-alert-pop__progress" aria-hidden />
        </article>
      ))}
      {overflow > 0 ? (
        <Link href="/csfmmph/admin/applications?status=open" className="csf-alert-more">
          +{overflow} autre{overflow > 1 ? 's' : ''} candidature{overflow > 1 ? 's' : ''} à traiter
        </Link>
      ) : null}
    </div>
  );
}
