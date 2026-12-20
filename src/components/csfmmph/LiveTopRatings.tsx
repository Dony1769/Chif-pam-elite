'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { RatingMoveBadge } from './RatingMoveBadge';
import { supabaseClient } from '@/lib/supabase-client';
import type { RatingRow } from '@/lib/csfmmph/rating-list';

/** Sondage de secours : le temps réel fait l'essentiel du travail. */
const REFRESH_MS = 45_000;
/** Deux résultats validés coup sur coup ne doivent déclencher qu'un seul calcul. */
const BURST_MS = 1_200;

export type LiveTopRatingsProps = {
  initial: RatingRow[];
  variant: 'ballon' | 'xi';
  limit: number;
};

function subtitle(row: RatingRow, variant: LiveTopRatingsProps['variant']) {
  const parts = variant === 'ballon'
    ? [row.club ?? 'Sans club', `${row.matches} match(s)`]
    : [row.roleLabel, `${row.matches} match(s)`, row.coverage];
  return parts.join(' · ');
}

/**
 * Le classement se rafraîchit au moment où un résultat est saisi : un abonnement
 * temps réel écoute `csf_match_results` (cinq championnats et Ligue des
 * Champions), et le sondage ne sert que de secours quand le canal est coupé.
 * Les flèches sont remontées par leur clé pour rejouer leur animation quand la
 * place change.
 */
export function LiveTopRatings({ initial, variant, limit }: LiveTopRatingsProps) {
  const [rows, setRows] = useState(initial);
  const signature = useRef(JSON.stringify(initial));

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/csfmmph/rating-moves?limit=${limit}&variant=${variant}`, {
        cache: 'no-store',
      });
      if (!response.ok) return;
      const data = await response.json() as { rows?: RatingRow[] };
      if (!data.rows) return;
      const next = JSON.stringify(data.rows);
      if (next === signature.current) return;
      signature.current = next;
      setRows(data.rows);
    } catch {
      // Un rafraîchissement manqué n'interrompt pas le suivant.
    }
  }, [limit, variant]);

  useEffect(() => {
    let active = true;
    let burst: number | null = null;

    const schedule = () => {
      if (!active) return;
      if (burst) window.clearTimeout(burst);
      burst = window.setTimeout(() => {
        burst = null;
        void refresh();
      }, BURST_MS);
    };

    const channel = supabaseClient
      .channel('csf-rating-moves')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'csf_match_results' }, schedule)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'csf_matches' }, schedule)
      .subscribe();

    const timer = window.setInterval(refresh, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      active = false;
      if (burst) window.clearTimeout(burst);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      void supabaseClient.removeChannel(channel);
    };
  }, [refresh]);

  return (
    <ol className="csf-rank-list" data-variant={variant}>
      {rows.map((row) => (
        <li key={row.id} className="csf-rank-row">
          <span className="csf-rank-row__rank">{row.rank}</span>
          <span className="csf-rank-row__id">
            <b>{row.name}</b>
            <small>{subtitle(row, variant)}</small>
          </span>
          <RatingMoveBadge
            key={`${row.id}-${row.move}-${row.moveTracked}`}
            move={row.move}
            tracked={row.moveTracked}
          />
          <span className="csf-rank-row__note">{row.rating.toFixed(2)}</span>
        </li>
      ))}
    </ol>
  );
}
