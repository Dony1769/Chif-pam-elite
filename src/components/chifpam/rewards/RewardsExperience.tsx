'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Coins,
  Diamond,
  Flame,
  Gift,
  Loader2,
  Lock,
  Sparkles,
  Star,
  Trophy,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { ChapterHeading, Progress } from '@/components/chifpam/ui';

type RewardType = 'cp' | 'diamonds' | 'xp';

type ConfigRow = {
  day_number: number;
  reward_type: RewardType;
  amount: number;
  is_milestone: boolean;
};

type Profile = {
  id: string;
  username: string | null;
  jetons_cp: number;
  diamonds: number;
  xp: number;
  level: number;
};

type ClaimResult = {
  success: boolean;
  message?: string;
  day_number?: number;
  new_cp?: number;
  new_diamonds?: number;
  new_xp?: number;
  new_level?: number;
  level_up?: boolean;
  diamonds_rewarded?: number;
  next_level_xp?: number;
};

const TYPE_META: Record<RewardType, { label: string; icon: React.ReactNode; tone: string }> = {
  cp: { label: 'CP', icon: <Coins size={13} />, tone: 'text-[var(--cpn-gold)]' },
  diamonds: { label: 'Diamants', icon: <Diamond size={13} />, tone: 'text-sky-300' },
  xp: { label: 'XP', icon: <Star size={13} />, tone: 'text-violet-300' },
};

function fallbackConfig(day: number): ConfigRow {
  const amount = day % 7 === 0 ? 30 : day % 3 === 0 ? 15 : 10;
  return { day_number: day, reward_type: day % 5 === 0 ? 'diamonds' : 'cp', amount, is_milestone: day % 7 === 0 };
}

export function RewardsExperience() {
  const now = useMemo(() => new Date(), []);
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [config, setConfig] = useState<ConfigRow[]>([]);
  const [claimed, setClaimed] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [rewardsOpen, setRewardsOpen] = useState(false);
  const [result, setResult] = useState<ClaimResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setError('Connectez-vous pour accéder aux récompenses.');
      setLoading(false);
      return;
    }
    const start = new Date(year, month, 1).toISOString();
    const end = new Date(year, month + 1, 0, 23, 59, 59).toISOString();
    const [profileResult, configResult, claimsResult, budgetResult] = await Promise.all([
      supabase.from('profiles').select('id, username, jetons_cp, diamonds, xp, level').eq('id', user.id).maybeSingle(),
      supabase.from('daily_rewards_config').select('day_number, reward_type, amount, is_milestone').lte('day_number', daysInMonth).order('day_number'),
      supabase.from('user_calendar_claims').select('day_number').eq('user_id', user.id).gte('claim_date', start).lte('claim_date', end),
      supabase.rpc('cp_budget_public'),
    ]);
    if (profileResult.error) setError(profileResult.error.message);
    setProfile((profileResult.data ?? null) as Profile | null);
    const rows = (configResult.data ?? []) as ConfigRow[];
    const byDay = new Map(rows.map((row) => [row.day_number, row]));
    setConfig(Array.from({ length: daysInMonth }, (_, index) => byDay.get(index + 1) ?? fallbackConfig(index + 1)));
    setClaimed(((claimsResult.data ?? []) as Array<{ day_number: number }>).map((row) => Number(row.day_number)));
    setRewardsOpen(Number((budgetResult.data as { remaining_cp?: number } | null)?.remaining_cp ?? 0) > 0);
    setLoading(false);
  }, [daysInMonth, month, year]);

  useEffect(() => {
    void load();
  }, [load]);

  const claimedSet = useMemo(() => new Set(claimed), [claimed]);
  const todaysReward = config.find((row) => row.day_number === today);
  const streak = useMemo(() => {
    let count = 0;
    let day = claimedSet.has(today) ? today : today - 1;
    while (day >= 1 && claimedSet.has(day)) {
      count += 1;
      day -= 1;
    }
    return count;
  }, [claimedSet, today]);
  const progress = Math.round((claimed.length / daysInMonth) * 100);
  const xp = Number(profile?.xp ?? 0);
  const level = Number(profile?.level ?? 1);
  const levelFloor = (level - 1) * (level - 1) * 1000;
  const levelCeil = level * level * 1000;
  const levelProgress = Math.max(0, Math.min(100, ((xp - levelFloor) / Math.max(1, levelCeil - levelFloor)) * 100));

  const claim = async () => {
    if (!profile || claiming || !rewardsOpen || claimedSet.has(today)) return;
    setClaiming(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('claim_calendar_reward', { p_user_id: profile.id });
    setClaiming(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const payload = data as ClaimResult;
    if (!payload?.success) {
      setError(payload?.message ?? 'Impossible de réclamer le bonus.');
      return;
    }
    setResult(payload);
    setClaimed((current) => current.includes(today) ? current : [...current, today]);
    setProfile((current) => current ? {
      ...current,
      jetons_cp: Number(payload.new_cp ?? current.jetons_cp),
      diamonds: Number(payload.new_diamonds ?? current.diamonds),
      xp: Number(payload.new_xp ?? current.xp),
      level: Number(payload.new_level ?? current.level),
    } : current);
  };

  return (
    <div className="cpn-editorial space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link href="/client/home" className="cpn-btn cpn-btn--ghost cpn-btn--sm"><ArrowLeft size={14} /> Accueil</Link>
        <Link href="/client/history" className="cpn-btn cpn-btn--sm">Journal <ArrowLeft size={13} className="rotate-180" /></Link>
      </div>

      <section className="cpn-hero cpn-stage" data-accent="gold">
        <span className="cpn-stage__index">01 / Récompenses</span>
        <Gift className="cpn-stage__watermark" aria-hidden="true" />
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><Gift size={12} /> Récompenses</p>
            <h1 className="cpn-h1 mt-3">Le mois vous<br /><span className="cpn-h1__accent">appartient.</span></h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Un bonus par jour, sans mise. Revenez chaque jour pour faire grandir votre série,
              votre niveau et votre cagnotte.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <span className="cpn-pill cpn-pill--gold"><Coins size={11} /> {Number(profile?.jetons_cp ?? 0).toLocaleString('fr-FR')} CP</span>
              <span className="cpn-pill"><Diamond size={11} /> {Number(profile?.diamonds ?? 0).toLocaleString('fr-FR')} diamants</span>
              <span className="cpn-pill"><Flame size={11} /> Série {streak} jour(s)</span>
            </div>
          </div>
          <div className="cpn-card p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="cpn-kicker">Aujourd’hui · {today} {now.toLocaleDateString('fr-FR', { month: 'long' })}</p>
                <p className="mt-2 text-3xl font-black text-[var(--cpn-gold)]">
                  {todaysReward ? `+${todaysReward.amount} ${TYPE_META[todaysReward.reward_type].label}` : 'Bonus'}
                </p>
              </div>
              <span className="grid size-12 place-items-center rounded-2xl border border-[var(--cpn-gold)]/20 bg-[var(--cpn-gold)]/10 text-[var(--cpn-gold)]"><Gift size={22} /></span>
            </div>
            <button type="button" onClick={() => void claim()} disabled={claiming || !rewardsOpen || claimedSet.has(today)} className={`mt-4 w-full justify-center ${rewardsOpen ? 'cpn-btn cpn-btn--gold' : 'cpn-btn'}`}>
              {claiming ? <Loader2 size={14} className="animate-spin" /> : claimedSet.has(today) ? <Check size={14} /> : !rewardsOpen ? <Lock size={14} /> : <Sparkles size={14} />}
              {claimedSet.has(today) ? 'Déjà réclamé' : !rewardsOpen ? 'Cagnotte à réapprovisionner' : claiming ? 'Ouverture…' : 'Réclamer le bonus'}
            </button>
            <div className="mt-4">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.12em] text-white/35"><span>Progression du mois</span><span>{progress}%</span></div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/8"><div className="h-full rounded-full bg-[var(--cpn-gold)]" style={{ width: `${progress}%` }} /></div>
            </div>
          </div>
        </div>
      </section>

      {!rewardsOpen ? (
        <div className="rounded-2xl border border-amber-300/20 bg-amber-300/8 px-4 py-3">
          <p className="text-sm font-bold text-amber-200">Cagnotte utilisateurs à réapprovisionner.</p>
          <p className="mt-1 text-xs leading-5 text-white/55">
            Les récompenses sont financées par les revenus réels encaissés. La cagnotte est vide :
            aucun CP ne sera créé. La direction la réapprovisionne depuis le tableau de bord financier.
          </p>
        </div>
      ) : null}
      {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}
      {result?.success ? (
        <div className="rounded-2xl border border-emerald-300/20 bg-emerald-300/8 px-4 py-3">
          <p className="text-sm font-bold text-emerald-200">Bonus du jour réclamé.</p>
          <p className="mt-1 text-xs text-white/55">
            +{todaysReward?.amount ?? 0} {todaysReward ? TYPE_META[todaysReward.reward_type].label : 'CP'}
            {result.level_up ? ` · Niveau ${result.new_level} atteint · +${result.diamonds_rewarded ?? 0} diamants` : ''}
          </p>
        </div>
      ) : null}

      <div className="cpn-card cpn-statband">
        <div className="cpn-statband__item">
          <p className="cpn-kicker">Niveau</p>
          <p className="cpn-statband__value">Niv. {level}</p>
          <div className="mt-2"><Progress value={levelProgress} /></div>
          <p className="cpn-statband__hint">{xp.toLocaleString('fr-FR')} / {levelCeil.toLocaleString('fr-FR')} XP</p>
        </div>
        <div className="cpn-statband__item">
          <p className="cpn-kicker">Série</p>
          <p className="cpn-statband__value">{streak} jour(s)</p>
          <p className="cpn-statband__hint">Ne cassez pas la chaîne.</p>
        </div>
        <div className="cpn-statband__item">
          <p className="cpn-kicker">Ce mois</p>
          <p className="cpn-statband__value">{claimed.length} / {daysInMonth}</p>
          <p className="cpn-statband__hint">Bonus réclamés.</p>
        </div>
      </div>

      <ChapterHeading
        index="02"
        kicker="Calendrier"
        title="Vos bonus du mois"
        description="Un rendez-vous par jour. Aujourd’hui est mis en avant, le reste reste lisible d’un regard."
        action={<span className="cpn-pill"><CalendarDays size={11} /> {now.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</span>}
      />

      <div className="cpn-calendar grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {config.map((row) => {
          const isToday = row.day_number === today;
          const isClaimed = claimedSet.has(row.day_number);
          const isPast = row.day_number < today;
          const meta = TYPE_META[row.reward_type] ?? TYPE_META.cp;
          return (
            <div key={row.day_number} className={`relative overflow-hidden rounded-2xl border p-3 transition ${isToday ? 'border-[var(--cpn-gold)]/40 bg-[var(--cpn-gold)]/8' : isClaimed ? 'border-emerald-300/20 bg-emerald-300/5' : isPast ? 'border-white/5 bg-white/[0.015] opacity-55' : 'border-white/8 bg-white/[0.025]'}`}>
              {row.is_milestone ? <span className="absolute right-2 top-2 text-[var(--cpn-gold)]"><Trophy size={12} /></span> : null}
              <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-white/35">Jour {row.day_number}</p>
              <p className={`mt-2 text-lg font-black ${meta.tone}`}>+{row.amount}</p>
              <p className="flex items-center gap-1 text-[9px] font-semibold text-white/40">{meta.icon} {meta.label}</p>
              <div className="mt-2 flex items-center gap-1 text-[9px] font-bold">
                {isClaimed ? <span className="flex items-center gap-1 text-emerald-300"><Check size={10} /> Réclamé</span> : isToday ? <span className="text-[var(--cpn-gold)]">Aujourd’hui</span> : isPast ? <span className="flex items-center gap-1 text-white/25"><Lock size={9} /> Manqué</span> : <span className="flex items-center gap-1 text-white/25"><Lock size={9} /> À venir</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
