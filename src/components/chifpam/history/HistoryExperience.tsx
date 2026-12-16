'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Coins,
  History,
  Loader2,
  Receipt,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { SectionHeading } from '@/components/chifpam/ui';

type Tx = {
  id: string;
  amount: number | string;
  type: string;
  status: string;
  created_at: string;
  admin_note?: string | null;
};

type WalletRow = {
  id: number;
  delta_htg: number | string;
  balance_after: number | string;
  source: string;
  created_at: string;
};

type CpRow = {
  id: number;
  delta_cp: number;
  balance_after: number;
  source: string;
  created_at: string;
};

type Entry = {
  key: string;
  kind: 'htg' | 'cp';
  title: string;
  detail: string;
  amount: number;
  unit: 'HTG' | 'CP';
  status?: string;
  created_at: string;
};

const CP_LABELS: Record<string, string> = {
  game_stake: 'Mise de jeu',
  game_return: 'Retour de mise',
  game_profit: 'Gain de jeu',
  arena_stake: 'Mise Arène',
  arena_prize: 'Gain Arène',
  arena_refund: 'Remboursement Arène',
  ad_reward: 'Récompense publicitaire',
  conversion: 'Conversion CP → HTG',
  admin_adjustment: 'Ajustement administration',
  daily_reward: 'Récompense quotidienne',
  mission_reward: 'Mission sponsorisée',
  challenge_prize: 'Prix de défi',
  creator_earning: 'Gain créateur',
  welcome_bonus: 'Bonus de bienvenue',
};

const WALLET_LABELS: Record<string, string> = {
  conversion_cp: 'Conversion CP → HTG',
  withdrawal_hold: 'Retrait en attente',
  withdrawal_refund: 'Retrait remboursé',
  withdrawal_paid: 'Retrait payé',
  admin_adjustment: 'Ajustement administration',
  deposit: 'Dépôt validé',
};

function labelFor(source: string, map: Record<string, string>) {
  return map[source] ?? source.replaceAll('_', ' ');
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function HistoryExperience() {
  const [txs, setTxs] = useState<Tx[]>([]);
  const [wallet, setWallet] = useState<WalletRow[]>([]);
  const [cp, setCp] = useState<CpRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'all' | 'htg' | 'cp'>('all');

  const load = useCallback(async () => {
    setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setError('Connectez-vous pour consulter votre journal.');
      setLoading(false);
      return;
    }
    const [txResult, walletResult, cpResult] = await Promise.all([
      supabase
        .from('transactions')
        .select('id, amount, type, status, created_at, admin_note')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(80),
      supabase
        .from('chifpam_wallet_ledger')
        .select('id, delta_htg, balance_after, source, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(80),
      supabase
        .from('cp_ledger')
        .select('id, delta_cp, balance_after, source, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(80),
    ]);
    if (txResult.error || walletResult.error || cpResult.error) {
      setError(txResult.error?.message ?? walletResult.error?.message ?? cpResult.error?.message ?? 'Lecture impossible.');
    }
    setTxs((txResult.data ?? []) as Tx[]);
    setWallet((walletResult.data ?? []) as WalletRow[]);
    setCp((cpResult.data ?? []) as CpRow[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void supabase.auth.getUser().then(({ data }) => {
      if (!data.user) return;
      channel = supabase
        .channel(`history-${data.user.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions', filter: `user_id=eq.${data.user.id}` }, () => void load())
        .subscribe();
    });
    return () => {
      if (channel) supabase.removeChannel(channel);
    };
  }, [load]);

  const entries = useMemo<Entry[]>(() => {
    const fromTx: Entry[] = txs.map((tx) => {
      const amount = Number(tx.amount) || 0;
      const isDeposit = tx.type === 'deposit' || tx.type === 'depot';
      return {
        key: `tx-${tx.id}`,
        kind: 'htg',
        title: isDeposit ? 'Dépôt HTG' : 'Retrait HTG',
        detail: tx.admin_note || (isDeposit ? 'Crédit du portefeuille' : 'Demande de retrait'),
        amount: isDeposit ? amount : -amount,
        unit: 'HTG',
        status: tx.status,
        created_at: tx.created_at,
      };
    });
    const fromWallet: Entry[] = wallet.map((row) => ({
      key: `wallet-${row.id}`,
      kind: 'htg',
      title: labelFor(row.source, WALLET_LABELS),
      detail: `Solde après : ${Number(row.balance_after).toFixed(2)} HTG`,
      amount: Number(row.delta_htg) || 0,
      unit: 'HTG',
      created_at: row.created_at,
    }));
    const fromCp: Entry[] = cp.map((row) => ({
      key: `cp-${row.id}`,
      kind: 'cp',
      title: labelFor(row.source, CP_LABELS),
      detail: `Solde après : ${row.balance_after.toLocaleString('fr-FR')} CP`,
      amount: row.delta_cp,
      unit: 'CP',
      created_at: row.created_at,
    }));
    return [...fromTx, ...fromWallet, ...fromCp].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
  }, [cp, txs, wallet]);

  const filtered = entries.filter((entry) => tab === 'all' || entry.kind === tab);
  const htgIn = entries.filter((entry) => entry.unit === 'HTG' && entry.amount > 0).reduce((sum, entry) => sum + entry.amount, 0);
  const htgOut = entries.filter((entry) => entry.unit === 'HTG' && entry.amount < 0).reduce((sum, entry) => sum + Math.abs(entry.amount), 0);
  const cpIn = entries.filter((entry) => entry.unit === 'CP' && entry.amount > 0).reduce((sum, entry) => sum + entry.amount, 0);
  const cpOut = entries.filter((entry) => entry.unit === 'CP' && entry.amount < 0).reduce((sum, entry) => sum + Math.abs(entry.amount), 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link href="/client/home" className="cpn-btn cpn-btn--ghost cpn-btn--sm"><ArrowLeft size={14} /> Accueil</Link>
        <button type="button" onClick={() => void load()} className="cpn-btn cpn-btn--sm"><RefreshCw size={13} /> Rafraîchir</button>
      </div>

      <section className="cpn-hero" data-accent="gold">
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><History size={12} /> Journal</p>
            <h1 className="cpn-h1 mt-3">Chaque mouvement,<br />tracé.</h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Dépôts, retraits, conversions et mouvements CP : tout ce qui touche à votre compte
              est enregistré et lisible ici.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/client/finance" className="cpn-btn cpn-btn--gold"><Wallet size={14} /> Portefeuille</Link>
              <Link href="/client/rewards" className="cpn-btn"><Coins size={14} /> Récompenses</Link>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="cpn-card p-4"><p className="cpn-kicker">Entrées HTG</p><p className="mt-2 text-xl font-black text-emerald-300">{htgIn.toFixed(2)}</p></div>
            <div className="cpn-card p-4"><p className="cpn-kicker">Sorties HTG</p><p className="mt-2 text-xl font-black text-rose-300">{htgOut.toFixed(2)}</p></div>
            <div className="cpn-card p-4"><p className="cpn-kicker">CP gagnés</p><p className="mt-2 text-xl font-black text-[var(--cpn-gold)]">+{cpIn.toLocaleString('fr-FR')}</p></div>
            <div className="cpn-card p-4"><p className="cpn-kicker">CP dépensés</p><p className="mt-2 text-xl font-black text-white/65">-{cpOut.toLocaleString('fr-FR')}</p></div>
          </div>
        </div>
      </section>

      <SectionHeading
        kicker="Mouvements"
        title="Journal complet"
        action={
          <div className="flex gap-1 rounded-xl border border-white/8 bg-white/[0.02] p-1">
            {([['all', 'Tout'], ['htg', 'HTG'], ['cp', 'CP']] as const).map(([value, label]) => (
              <button key={value} type="button" onClick={() => setTab(value)} className={`rounded-lg px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] transition ${tab === value ? 'bg-white/10 text-white' : 'text-white/40'}`}>
                {label}
              </button>
            ))}
          </div>
        }
      />

      {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}

      <div className="cpn-card">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-xs text-white/45"><Loader2 size={16} className="animate-spin" /> Chargement du journal…</div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center">
            <Receipt size={28} className="mx-auto text-white/20" />
            <p className="mt-3 text-sm font-bold text-white/60">Aucun mouvement pour ce filtre.</p>
            <p className="cpn-small mt-1">Jouez une partie ou convertissez des CP pour lancer le journal.</p>
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {filtered.map((entry) => {
              const positive = entry.amount >= 0;
              return (
                <div key={entry.key} className="flex items-center gap-3 px-4 py-3">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-xl border ${positive ? 'border-emerald-300/20 bg-emerald-300/10 text-emerald-200' : 'border-rose-300/20 bg-rose-300/10 text-rose-200'}`}>
                    {positive ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-bold text-white/85">{entry.title}</p>
                      {entry.status ? (
                        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                          entry.status === 'approved' ? 'border-emerald-300/25 text-emerald-200' :
                          entry.status === 'rejected' ? 'border-rose-300/25 text-rose-200' :
                          'border-amber-300/25 text-amber-200'
                        }`}>{entry.status}</span>
                      ) : null}
                    </div>
                    <p className="cpn-small mt-0.5 truncate">{entry.detail}</p>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-black tabular-nums ${positive ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {positive ? '+' : ''}{entry.amount.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} {entry.unit}
                    </p>
                    <p className="cpn-small mt-0.5">{formatDate(entry.created_at)} · {formatTime(entry.created_at)}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
