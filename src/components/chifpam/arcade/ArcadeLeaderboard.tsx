'use client';

import { useEffect, useState } from 'react';
import { Crown, Loader2, Radio } from 'lucide-react';
import { loadArcadeLeaderboard, type ArcadeLeaderboardRow } from '@/lib/arcade-meta';

function initials(name: string) {
  return name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
}

export function ArcadeLeaderboard() {
  const [rows, setRows] = useState<ArcadeLeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void loadArcadeLeaderboard(8)
      .then((data) => { if (alive) setRows(data); })
      .catch(() => { if (alive) setRows([]); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  return (
    <section className="arc2-board" aria-label="Classement du circuit">
      <div className="arc2-board__head">
        <div>
          <p className="arc2-kicker is-cyan"><Radio size={11} /> Circuit · 7 jours</p>
          <h2 className="arc2-title">Les joueurs en feu.</h2>
        </div>
        <Crown size={20} className="text-[var(--arc2-gold)]" />
      </div>
      <div className="arc2-board__list">
        {loading ? (
          <p className="px-2 py-4 text-[10px] text-white/40"><Loader2 size={11} className="mr-1 inline animate-spin" /> Calcul du circuit…</p>
        ) : rows.length === 0 ? (
          <p className="px-2 py-4 text-[10px] text-white/40">Aucune manche cette semaine. Ouvrez le bal.</p>
        ) : rows.map((row) => (
          <div key={`${row.rank}-${row.username}`} className="arc2-board__row">
            <span className={`arc2-board__rank ${row.rank <= 3 ? 'is-gold' : ''}`}>{row.rank}</span>
            <span className="arc2-board__avatar">
              {row.avatar_url ? <img src={row.avatar_url} alt="" loading="lazy" /> : initials(row.username)}
            </span>
            <span className="min-w-0">
              <span className="arc2-board__name">{row.username}</span>
              <span className="arc2-board__meta">Niv. {row.level} · {row.rounds} manches · {row.wins} victoires</span>
            </span>
            <span className="arc2-board__points">{row.circuit_points.toLocaleString('fr-FR')}<small>PTS</small></span>
          </div>
        ))}
      </div>
    </section>
  );
}
