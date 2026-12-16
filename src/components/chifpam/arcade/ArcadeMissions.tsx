'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Flame, Loader2, Sparkles, Target, Trophy, Zap } from 'lucide-react';
import {
  claimArcadeMission,
  loadArcadeMeta,
  type ArcadeMeta,
  type ArcadeMission,
} from '@/lib/arcade-meta';

const ICONS = {
  play_3: Zap,
  win_2: Trophy,
  explore_3: Target,
  high_250: Sparkles,
} as const;

export function ArcadeMissions() {
  const [meta, setMeta] = useState<ArcadeMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMeta(await loadArcadeMeta());
    } catch {
      setMeta(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const claim = async (mission: ArcadeMission) => {
    setClaiming(mission.key);
    setNotice(null);
    try {
      const result = await claimArcadeMission(mission.key);
      setNotice(`+${result.xp_awarded} XP · série ${result.streak} jour${result.streak > 1 ? 's' : ''}`);
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Récompense indisponible.');
    } finally {
      setClaiming(null);
    }
  };

  if (loading) {
    return <div className="arc2-panel arc2-panel__pad"><p className="arc2-kicker"><Loader2 size={11} className="animate-spin" /> Contrats du jour</p><p className="arc2-copy">Chargement du circuit…</p></div>;
  }
  if (!meta) {
    return <div className="arc2-panel arc2-panel__pad"><p className="arc2-kicker">Contrats du jour</p><p className="arc2-copy">Connectez-vous pour suivre vos contrats et votre série.</p></div>;
  }

  return (
    <section className="arc2-missions" aria-label="Contrats quotidiens">
      <div className="arc2-missions__head">
        <div>
          <p className="arc2-kicker is-lime"><Target size={11} /> Contrats du jour</p>
          <h2 className="arc2-title">Le circuit paie en XP.</h2>
          <p className="arc2-copy">Quatre objectifs, remis à zéro chaque jour. Aucun CP n’est créé ici.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="arc2-streak"><Flame size={17} /><div><strong>{meta.streak} j</strong><span>Série</span></div></div>
          <div className="arc2-streak"><Zap size={17} /><div><strong>{meta.week_circuit.toLocaleString('fr-FR')}</strong><span>Circuit 7 j</span></div></div>
        </div>
      </div>
      <div className="arc2-missions__grid">
        {meta.missions.map((mission) => {
          const Icon = ICONS[mission.key];
          const done = mission.progress >= mission.target;
          return (
            <article key={mission.key} className={`arc2-mission ${done ? 'is-done' : ''} ${mission.claimed ? 'is-claimed' : ''}`}>
              <span className="arc2-mission__icon"><Icon size={15} /></span>
              <div className="arc2-mission__body">
                <div className="arc2-mission__title">{mission.title}</div>
                <div className="arc2-mission__meta">
                  <span className="arc2-mission__bar"><i style={{ width: `${Math.min(100, (mission.progress / mission.target) * 100)}%` }} /></span>
                  <span className="arc2-mission__progress">{Math.min(mission.progress, mission.target)}/{mission.target}</span>
                  <span className="arc2-mission__reward">+{mission.reward_xp} XP</span>
                </div>
              </div>
              {mission.claimed ? (
                <span className="arc2-mission__done"><Check size={12} /> Reçu</span>
              ) : (
                <button
                  type="button"
                  className="arc2-mission__claim"
                  disabled={!done || claiming === mission.key}
                  onClick={() => void claim(mission)}
                >
                  {claiming === mission.key ? <Loader2 size={12} className="animate-spin" /> : done ? 'Réclamer' : 'En cours'}
                </button>
              )}
            </article>
          );
        })}
      </div>
      {notice ? <p className={`mx-5 mb-4 rounded-xl border px-3 py-2 text-[10px] font-semibold ${notice.includes('XP') ? 'border-[rgba(184,245,106,.2)] bg-[rgba(184,245,106,.06)] text-[#dcffb8]' : 'border-[rgba(255,113,139,.2)] bg-[rgba(255,113,139,.06)] text-[#ffc6d0]'}`}>{notice}</p> : null}
    </section>
  );
}
