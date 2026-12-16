'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Clock3, Coins, Hash, Loader2, RefreshCw, ShieldCheck, Sparkles, Ticket, Wallet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { SectionHeading } from '@/components/chifpam/ui';

type Tirage = {
  id: string;
  id_tirage: number | null;
  moment: string | null;
  chiffres_visibles: string[] | null;
  multiplicateur: number | null;
  status: string | null;
  created_at: string | null;
};

type Mise = {
  id: string;
  chiffre_choisi: string;
  montant: number;
  status: string | null;
  created_at: string | null;
};

type BetResponse = { success?: boolean; mise?: Mise; balance?: number; message?: string };

const MIN_STAKE = 25;
const QUICK_STAKES = [25, 50, 100, 250];

export function LotteryExperience() {
  const [balance, setBalance] = useState(0);
  const [tirage, setTirage] = useState<Tirage | null>(null);
  const [mises, setMises] = useState<Mise[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [amount, setAmount] = useState('25');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const [profileResult, tirageResult] = await Promise.all([
      supabase.from('profiles').select('balance').eq('id', user.id).maybeSingle(),
      supabase.from('tirages_public').select('id, id_tirage, moment, chiffres_visibles, multiplicateur, status, created_at').eq('status', 'ouvert').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    setBalance(Number(profileResult.data?.balance ?? 0));
    const current = (tirageResult.data ?? null) as Tirage | null;
    setTirage(current);
    if (current) {
      const { data } = await supabase.from('mises').select('id, chiffre_choisi, montant, status, created_at').eq('user_id', user.id).eq('tirage_id', current.id).order('created_at', { ascending: false });
      setMises((data ?? []) as Mise[]);
    } else {
      setMises([]);
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => { void load(true); }, 15000);
    return () => window.clearInterval(interval);
  }, [load]);

  const numbers = tirage?.chiffres_visibles ?? [];
  const multiplier = Number(tirage?.multiplicateur ?? 0);
  const played = useMemo(() => new Set(mises.map((mise) => mise.chiffre_choisi)), [mises]);
  const stake = Number(amount);
  const potential = Number.isFinite(stake) && stake > 0 ? stake * multiplier : 0;

  const place = async () => {
    if (!tirage || !selected || submitting) return;
    if (!Number.isInteger(stake) || stake < MIN_STAKE) {
      setError(`Mise minimale : ${MIN_STAKE} HTG, en nombre entier.`);
      return;
    }
    if (stake > balance) {
      setError('Solde disponible insuffisant.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    const { data, error: rpcError } = await supabase.rpc('place_lottery_bet', { p_tirage_id: tirage.id, p_number: selected, p_amount: stake });
    setSubmitting(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const payload = data as BetResponse | null;
    if (!payload?.success) {
      setError(payload?.message ?? 'La mise n’a pas été enregistrée.');
      return;
    }
    setBalance(Number(payload.balance ?? balance - stake));
    setMises((current) => payload.mise ? [payload.mise, ...current] : current);
    setSelected(null);
    setNotice(`Mise de ${stake} HTG enregistrée sur le ${payload.mise?.chiffre_choisi ?? selected}. Gain potentiel : ${potential.toFixed(0)} HTG.`);
  };

  if (loading) {
    return <div className="flex items-center justify-center gap-2 py-24 text-xs text-white/45"><Loader2 size={16} className="animate-spin" /> Chargement de la loterie…</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link href="/client/home" className="cpn-btn cpn-btn--ghost cpn-btn--sm"><ArrowLeft size={14} /> Accueil</Link>
        <button type="button" onClick={() => void load(true)} disabled={refreshing} className="cpn-btn cpn-btn--sm"><RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} /> Rafraîchir</button>
      </div>

      <section className="cpn-hero" data-accent="gold">
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><Ticket size={12} /> Loterie ChifPam</p>
            <h1 className="cpn-h1 mt-3">Un chiffre.<br />Une session.</h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Choisissez un chiffre parmi ceux du tirage, engagez un montant et attendez le résultat.
              Tout est validé côté serveur.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <span className="cpn-pill cpn-pill--gold"><Wallet size={11} /> {balance.toLocaleString('fr-FR')} HTG disponibles</span>
              <span className="cpn-pill"><Hash size={11} /> {numbers.length} chiffres</span>
              <span className="cpn-pill"><Sparkles size={11} /> ×{multiplier || '—'}</span>
            </div>
          </div>
          <div className="cpn-card p-5">
            {tirage ? (
              <>
                <div className="flex items-center justify-between gap-3">
                  <div><p className="cpn-kicker">Tirage #{tirage.id_tirage ?? '—'}</p><p className="mt-1 text-xl font-black">{tirage.moment ?? 'Session'}</p></div>
                  <span className="cpn-pill cpn-pill--gold"><Clock3 size={11} /> Ouvert</span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3"><p className="cpn-kicker">Multiplicateur</p><p className="mt-1 text-lg font-black text-[var(--cpn-gold)]">×{multiplier}</p></div>
                  <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3"><p className="cpn-kicker">Vos mises</p><p className="mt-1 text-lg font-black">{mises.length}</p></div>
                </div>
              </>
            ) : (
              <div className="py-4 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-2xl border border-white/10 bg-white/5 text-white/35"><Clock3 size={22} /></span>
                <p className="mt-3 text-sm font-bold">Aucun tirage ouvert.</p>
                <p className="cpn-small mt-1">La direction ouvre les sessions à heures fixes. Revenez bientôt.</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}
      {notice ? <p className="flex items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/8 px-4 py-3 text-xs text-emerald-200"><Check size={13} /> {notice}</p> : null}

      {tirage ? (
        <>
          <SectionHeading kicker="Chiffres visibles" title="Choisissez votre chiffre" action={<span className="cpn-pill"><ShieldCheck size={11} /> Résultat serveur</span>} />
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
            {numbers.map((number) => {
              const isPlayed = played.has(number);
              const isSelected = selected === number;
              return (
                <button key={number} type="button" disabled={isPlayed} onClick={() => setSelected(number)} className={`grid aspect-square place-items-center rounded-2xl border text-lg font-black transition ${isPlayed ? 'cursor-not-allowed border-white/5 bg-white/[0.015] text-white/20' : isSelected ? 'border-[var(--cpn-gold)] bg-[var(--cpn-gold)] text-[#090d16]' : 'border-white/10 bg-white/[0.03] text-white/75 hover:border-[var(--cpn-gold)]/40 hover:bg-[var(--cpn-gold)]/8'}`}>
                  {number}
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_0.8fr]">
            <div className="cpn-card p-5">
              <SectionHeading kicker="Mise" title="Votre montant" />
              <div className="mt-3 flex flex-wrap gap-2">
                {QUICK_STAKES.map((value) => <button key={value} type="button" onClick={() => setAmount(String(value))} className={`cpn-btn cpn-btn--sm ${stake === value ? 'cpn-btn--primary' : ''}`}>{value} HTG</button>)}
              </div>
              <input type="number" min={MIN_STAKE} step={1} value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-3 h-12 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 text-lg font-black outline-none focus:border-[var(--cpn-gold)]/40" />
              <div className="mt-3 flex items-center justify-between text-xs"><span className="text-white/40">Gain potentiel</span><span className="font-black text-[var(--cpn-gold)]">{potential > 0 ? `${potential.toLocaleString('fr-FR')} HTG` : '—'}</span></div>
              <button type="button" onClick={() => void place()} disabled={!selected || submitting || !Number.isInteger(stake) || stake < MIN_STAKE || stake > balance} className="cpn-btn cpn-btn--gold mt-4 w-full justify-center">
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Coins size={14} />}
                {selected ? `Miser ${stake > 0 ? `${stake} HTG` : ''} sur le ${selected}` : 'Choisissez un chiffre'}
              </button>
              <p className="cpn-small mt-2">Mise minimale {MIN_STAKE} HTG. Une seule mise par chiffre et par tirage.</p>
            </div>

            <div className="cpn-card p-5">
              <SectionHeading kicker="Vos mises" title="Sur ce tirage" />
              <div className="mt-3 space-y-2">
                {mises.length === 0 ? <p className="cpn-small">Aucune mise pour ce tirage.</p> : mises.map((mise) => (
                  <div key={mise.id} className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.025] px-3 py-2.5">
                    <div><p className="text-sm font-black">Chiffre {mise.chiffre_choisi}</p><p className="text-[10px] text-white/35">{mise.status ?? 'en attente'}</p></div>
                    <p className="text-sm font-bold text-[var(--cpn-gold)]">{Number(mise.montant).toLocaleString('fr-FR')} HTG</p>
                  </div>
                ))}
              </div>
              <Link href="/client/history" className="cpn-btn cpn-btn--sm mt-3 w-full justify-center">Journal</Link>
            </div>
          </div>
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="cpn-card p-4"><p className="cpn-kicker">Prochaine étape</p><p className="mt-2 text-sm font-bold">Attendez l’ouverture</p><p className="cpn-small mt-1">Les tirages sont ouverts par la direction.</p></div>
          <div className="cpn-card p-4"><p className="cpn-kicker">Pendant ce temps</p><p className="mt-2 text-sm font-bold">Jouez à l’arcade</p><Link href="/client/arcade" className="cpn-small mt-1 inline-block text-[var(--cpn-accent)]">Explorer les jeux →</Link></div>
          <div className="cpn-card p-4"><p className="cpn-kicker">Sécurité</p><p className="mt-2 text-sm font-bold">Aucun résultat local</p><p className="cpn-small mt-1">Le tirage et les gains sont calculés côté serveur.</p></div>
        </div>
      )}
    </div>
  );
}
