'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDownRight,
  ArrowUpRight,
  BadgeDollarSign,
  Banknote,
  Check,
  Coins,
  Loader2,
  Plus,
  Receipt,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Pill, Progress, Reveal, SectionHeading } from '@/components/chifpam/ui';

export type FinanceSummary = {
  gross: number;
  costs: number;
  net: number;
  creator_share: number;
  user_share: number;
  platform_share: number;
  creator_pending: number;
  cp_funded: number;
  cp_spent: number;
  cp_remaining: number;
  events: number;
  allocated_events: number;
};

export type FinanceEvent = {
  id: string;
  source: string;
  provider: string | null;
  reference: string | null;
  description: string | null;
  gross_amount: number;
  currency: string;
  occurred_on: string;
  created_at: string;
  costs: number;
  net_amount: number | null;
  creator_share: number | null;
  user_share: number | null;
  platform_share: number | null;
  cp_budget_added: number | null;
  creator_id: string | null;
};

export type FinanceCost = {
  id: string;
  event_id: string | null;
  kind: string;
  amount: number;
  notes: string | null;
  incurred_on: string;
  created_at: string;
};

export type FinanceCreator = {
  id: string;
  user_id: string;
  display_name: string;
  status: string;
  share_bps: number;
  username: string;
  pending: number;
  paid: number;
};

export type PendingEarning = {
  id: string;
  creator_id: string;
  creator: string;
  amount: number;
  created_at: string;
  event_reference: string | null;
  event_date: string | null;
};

export type SourceRow = {
  source: string;
  gross: number;
  net: number;
  creator: number;
  users: number;
  platform: number;
};

export type AdminUser = { id: string; username: string | null; role: string };

const SOURCES = [
  ['ads', 'Publicité'],
  ['sponsors', 'Sponsoring'],
  ['shop', 'Boutique'],
  ['vip', 'Abonnements VIP'],
  ['other', 'Autre'],
] as const;

const COST_KINDS = [
  ['payment_fees', 'Frais de paiement'],
  ['ad_costs', 'Coûts publicitaires'],
  ['hosting', 'Hébergement'],
  ['prizes', 'Prix et récompenses'],
  ['other', 'Autre'],
] as const;

function money(value: number, currency = 'USD') {
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value || 0);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

export function RevenueConsole({
  summary,
  events,
  costs,
  creators,
  pendingEarnings,
  sources,
  users,
}: {
  summary: FinanceSummary;
  events: FinanceEvent[];
  costs: FinanceCost[];
  creators: FinanceCreator[];
  pendingEarnings: PendingEarning[];
  sources: SourceRow[];
  users: AdminUser[];
}) {
  const router = useRouter();
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [revenue, setRevenue] = useState({
    source: 'ads',
    gross: '',
    currency: 'USD',
    reference: '',
    description: '',
    occurred_on: today(),
    creator_id: '',
  });
  const [cost, setCost] = useState({ event_id: '', kind: 'payment_fees', amount: '', notes: '', incurred_on: today() });
  const [creator, setCreator] = useState({ user_id: '', display_name: '' });

  const netMargin = summary.net > 0 ? (summary.platform_share / summary.net) * 100 : 0;
  const creatorPct = summary.net > 0 ? (summary.creator_share / summary.net) * 100 : 0;
  const userPct = summary.net > 0 ? (summary.user_share / summary.net) * 100 : 0;
  const maxSource = useMemo(() => Math.max(1, ...sources.map((row) => row.gross)), [sources]);

  const run = async (key: string, action: () => Promise<{ error: { message: string } | null }>, success: string) => {
    setLoading(key);
    setError(null);
    setNotice(null);
    const result = await action();
    setLoading(null);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    setNotice(success);
    router.refresh();
  };

  const submitRevenue = (event: React.FormEvent) => {
    event.preventDefault();
    const gross = Number(revenue.gross.replace(',', '.'));
    if (!Number.isFinite(gross) || gross <= 0) {
      setError('Montant brut invalide.');
      return;
    }
    void run('revenue', async () => {
      const { error: rpcError } = await supabase.rpc('finance_record_revenue', {
        p_source: revenue.source,
        p_gross: gross,
        p_currency: revenue.currency,
        p_reference: revenue.reference || null,
        p_description: revenue.description || null,
        p_occurred_on: revenue.occurred_on,
        p_creator_id: revenue.creator_id || null,
      });
      return { error: rpcError };
    }, 'Revenu enregistré et réparti 65 / 25 / 10.');
    setRevenue((current) => ({ ...current, gross: '', reference: '', description: '' }));
  };

  const submitCost = (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(cost.amount.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Montant de coût invalide.');
      return;
    }
    void run('cost', async () => {
      const { error: rpcError } = await supabase.rpc('finance_add_cost', {
        p_event_id: cost.event_id || null,
        p_kind: cost.kind,
        p_amount: amount,
        p_notes: cost.notes || null,
        p_incurred_on: cost.incurred_on,
      });
      return { error: rpcError };
    }, 'Coût enregistré.');
    setCost((current) => ({ ...current, amount: '', notes: '' }));
  };

  const submitCreator = (event: React.FormEvent) => {
    event.preventDefault();
    if (!creator.user_id || creator.display_name.trim().length < 2) {
      setError('Choisissez un compte et un nom de créateur.');
      return;
    }
    void run('creator', async () => {
      const { error: rpcError } = await supabase.rpc('finance_create_creator', {
        p_user_id: creator.user_id,
        p_display_name: creator.display_name.trim(),
      });
      return { error: rpcError };
    }, 'Compte créateur créé.');
    setCreator({ user_id: '', display_name: '' });
  };

  return (
    <div className="cpn cpn-embed space-y-6">
      <section className="cpn-hero">
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><BadgeDollarSign size={12} /> Cabinet financier</p>
            <h1 className="cpn-h1 mt-3">Chaque dollar<br />a une destination.</h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Revenus nets encaissés, coûts, répartition 65 / 25 / 10 et budget CP.
              Aucune récompense n’est créée sans couverture réelle.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Pill tone="accent"><ShieldCheck size={11} /> Grand livre serveur</Pill>
              <Pill tone="gold"><Coins size={11} /> Budget CP {summary.cp_remaining} CP</Pill>
            </div>
          </div>
          <div className="cpn-card p-5">
            <p className="cpn-kicker">Répartition du net éligible</p>
            <div className="mt-4 flex h-3 overflow-hidden rounded-full">
              <span className="h-full bg-[#6ee7c8]" style={{ width: `${creatorPct}%` }} />
              <span className="h-full bg-[#58c8ff]" style={{ width: `${userPct}%` }} />
              <span className="h-full bg-[#f6c76b]" style={{ width: `${netMargin}%` }} />
            </div>
            <div className="mt-4 grid gap-2 text-[11px]">
              <div className="flex items-center justify-between"><span className="flex items-center gap-2"><i className="size-2 rounded-full bg-[#6ee7c8]" /> Créateurs</span><b>{creatorPct.toFixed(0)}% · {money(summary.creator_share)}</b></div>
              <div className="flex items-center justify-between"><span className="flex items-center gap-2"><i className="size-2 rounded-full bg-[#58c8ff]" /> Utilisateurs</span><b>{userPct.toFixed(0)}% · {money(summary.user_share)}</b></div>
              <div className="flex items-center justify-between"><span className="flex items-center gap-2"><i className="size-2 rounded-full bg-[#f6c76b]" /> ChifPam</span><b>{netMargin.toFixed(0)}% · {money(summary.platform_share)}</b></div>
            </div>
          </div>
        </div>
      </section>

      {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}
      {notice ? <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/8 px-4 py-3 text-xs text-emerald-200">{notice}</p> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Brut encaissé', money(summary.gross), `${summary.events} événements`, <Banknote key="1" size={16} />],
          ['Coûts', money(summary.costs), 'Avant distribution', <Receipt key="2" size={16} />],
          ['Net éligible', money(summary.net), `${summary.allocated_events} répartitions`, <Wallet key="3" size={16} />],
          ['Marge ChifPam', money(summary.platform_share), `${netMargin.toFixed(1)}% du net`, <BadgeDollarSign key="4" size={16} />],
        ].map(([label, value, hint, icon]) => (
          <div key={label as string} className="cpn-card cpn-card__pad">
            <span className="grid size-9 place-items-center rounded-xl border border-white/10 bg-white/5 text-[var(--cpn-accent)]">{icon}</span>
            <p className="cpn-kicker mt-3">{label as string}</p>
            <p className="mt-1 text-2xl font-black tabular-nums">{value as string}</p>
            <p className="mt-1 text-[10px] text-white/35">{hint as string}</p>
          </div>
        ))}
      </div>

      <div className="cpn-split">
        <Reveal>
          <SectionHeading kicker="Sources" title="Revenus par canal" />
          <div className="cpn-card">
            <div className="cpn-card__pad space-y-3">
              {sources.length === 0 ? (
                <p className="py-4 text-center text-[11px] text-white/40">Aucun revenu enregistré.</p>
              ) : sources.map((row) => (
                <div key={row.source}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-white/70">{SOURCES.find(([key]) => key === row.source)?.[1] ?? row.source}</span>
                    <span className="font-bold tabular-nums text-white/60">{money(row.gross)}</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/6">
                    <div className="h-full rounded-full bg-gradient-to-r from-[#6ee7c8] to-[#58c8ff]" style={{ width: `${(row.gross / maxSource) * 100}%` }} />
                  </div>
                  <p className="mt-1 text-[9px] text-white/30">Net {money(row.net)} · créateurs {money(row.creator)} · users {money(row.users)} · marge {money(row.platform)}</p>
                </div>
              ))}
            </div>
          </div>
        </Reveal>

        <Reveal delay={60}>
          <SectionHeading kicker="Budget CP" title="Récompenses utilisateurs" />
          <div className="cpn-card">
            <div className="cpn-card__pad">
              <div className="flex items-end justify-between">
                <p className="text-3xl font-black tabular-nums text-[var(--cpn-gold)]">{summary.cp_remaining}</p>
                <span className="text-[10px] font-bold text-white/35">CP restants</span>
              </div>
              <div className="mt-3"><Progress value={summary.cp_spent} max={Math.max(summary.cp_funded, 1)} /></div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]">
                <div className="rounded-xl border border-white/8 bg-white/3 px-3 py-2"><span className="block text-white/35">Financé</span><b>{summary.cp_funded} CP</b></div>
                <div className="rounded-xl border border-white/8 bg-white/3 px-3 py-2"><span className="block text-white/35">Distribué</span><b>{summary.cp_spent} CP</b></div>
              </div>
              <p className="mt-3 text-[10px] leading-4 text-white/30">
                Le budget est alimenté par la part utilisateurs des revenus nets éligibles, jamais par une création monétaire.
              </p>
            </div>
          </div>
        </Reveal>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <form onSubmit={submitRevenue} className="cpn-card">
          <div className="cpn-card__pad space-y-3">
            <p className="cpn-kicker cpn-kicker--accent"><ArrowUpRight size={12} /> Enregistrer un revenu</p>
            <div className="grid grid-cols-2 gap-2">
              <select value={revenue.source} onChange={(e) => setRevenue({ ...revenue, source: e.target.value })} className="cpn-input">
                {SOURCES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
              <select value={revenue.currency} onChange={(e) => setRevenue({ ...revenue, currency: e.target.value })} className="cpn-input">
                <option value="USD">USD</option>
                <option value="HTG">HTG</option>
              </select>
            </div>
            <input value={revenue.gross} onChange={(e) => setRevenue({ ...revenue, gross: e.target.value })} placeholder="Montant brut" inputMode="decimal" className="cpn-input" />
            <input value={revenue.reference} onChange={(e) => setRevenue({ ...revenue, reference: e.target.value })} placeholder="Référence (facture, postback…)" className="cpn-input" />
            <input value={revenue.description} onChange={(e) => setRevenue({ ...revenue, description: e.target.value })} placeholder="Description" className="cpn-input" />
            <input type="date" value={revenue.occurred_on} onChange={(e) => setRevenue({ ...revenue, occurred_on: e.target.value })} className="cpn-input" />
            <select value={revenue.creator_id} onChange={(e) => setRevenue({ ...revenue, creator_id: e.target.value })} className="cpn-input">
              <option value="">Sans créateur</option>
              {creators.map((row) => <option key={row.id} value={row.id}>{row.display_name}</option>)}
            </select>
            <button type="submit" disabled={loading === 'revenue'} className="cpn-btn cpn-btn--primary cpn-btn--block">
              {loading === 'revenue' ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Enregistrer et répartir
            </button>
          </div>
        </form>

        <form onSubmit={submitCost} className="cpn-card">
          <div className="cpn-card__pad space-y-3">
            <p className="cpn-kicker cpn-kicker--accent"><ArrowDownRight size={12} /> Enregistrer un coût</p>
            <select value={cost.event_id} onChange={(e) => setCost({ ...cost, event_id: e.target.value })} className="cpn-input">
              <option value="">Coût global</option>
              {events.map((row) => <option key={row.id} value={row.id}>{row.reference || row.source} · {money(row.gross_amount, row.currency)}</option>)}
            </select>
            <select value={cost.kind} onChange={(e) => setCost({ ...cost, kind: e.target.value })} className="cpn-input">
              {COST_KINDS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <input value={cost.amount} onChange={(e) => setCost({ ...cost, amount: e.target.value })} placeholder="Montant" inputMode="decimal" className="cpn-input" />
            <input type="date" value={cost.incurred_on} onChange={(e) => setCost({ ...cost, incurred_on: e.target.value })} className="cpn-input" />
            <input value={cost.notes} onChange={(e) => setCost({ ...cost, notes: e.target.value })} placeholder="Note" className="cpn-input" />
            <button type="submit" disabled={loading === 'cost'} className="cpn-btn cpn-btn--block">
              {loading === 'cost' ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Ajouter le coût
            </button>
          </div>
        </form>

        <form onSubmit={submitCreator} className="cpn-card">
          <div className="cpn-card__pad space-y-3">
            <p className="cpn-kicker cpn-kicker--accent"><Users size={12} /> Compte créateur</p>
            <select value={creator.user_id} onChange={(e) => setCreator({ ...creator, user_id: e.target.value })} className="cpn-input">
              <option value="">Choisir un compte</option>
              {users.map((row) => <option key={row.id} value={row.id}>{row.username || row.id} · {row.role}</option>)}
            </select>
            <input value={creator.display_name} onChange={(e) => setCreator({ ...creator, display_name: e.target.value })} placeholder="Nom public du créateur" className="cpn-input" />
            <button type="submit" disabled={loading === 'creator'} className="cpn-btn cpn-btn--block">
              {loading === 'creator' ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Créer le compte
            </button>
            <p className="text-[10px] leading-4 text-white/30">La part créateur est de 65 % du net éligible. Le compte doit être lié à un utilisateur existant.</p>
          </div>
        </form>
      </div>

      <Reveal>
        <SectionHeading kicker="Créateurs" title="Soldes à payer" />
        <div className="cpn-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="cpn-table">
              <thead><tr><th>Créateur</th><th>Compte</th><th>Part</th><th>En attente</th><th>Payé</th><th>Action</th></tr></thead>
              <tbody>
                {creators.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-white/40">Aucun créateur enregistré.</td></tr>
                ) : creators.map((row) => (
                  <tr key={row.id}>
                    <td className="font-semibold text-white/80">{row.display_name}</td>
                    <td>{row.username}</td>
                    <td>{(row.share_bps / 100).toFixed(0)}%</td>
                    <td className="font-bold text-[var(--cpn-gold)]">{money(row.pending)}</td>
                    <td>{money(row.paid)}</td>
                    <td>
                      {pendingEarnings.filter((earning) => earning.creator_id === row.id).length === 0 ? (
                        <span className="text-[10px] text-white/30">À jour</span>
                      ) : (
                        <span className="text-[10px] text-white/45">{pendingEarnings.filter((earning) => earning.creator_id === row.id).length} ligne(s) en attente</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Reveal>

      <Reveal>
        <SectionHeading kicker="À régler" title="Gains créateurs en attente" />
        <div className="cpn-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="cpn-table">
              <thead><tr><th>Créateur</th><th>Événement</th><th>Date</th><th>Montant</th><th>Action</th></tr></thead>
              <tbody>
                {pendingEarnings.length === 0 ? (
                  <tr><td colSpan={5} className="py-8 text-center text-white/40">Aucun gain en attente.</td></tr>
                ) : pendingEarnings.map((row) => (
                  <tr key={row.id}>
                    <td className="font-semibold text-white/80">{row.creator}</td>
                    <td>{row.event_reference || '—'}</td>
                    <td>{row.event_date ? new Date(row.event_date).toLocaleDateString('fr-FR') : '—'}</td>
                    <td className="font-bold text-[var(--cpn-gold)]">{money(row.amount)}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => void run(`paid-${row.id}`, async () => {
                          const { error: rpcError } = await supabase.rpc('finance_mark_creator_paid', { p_earning_id: row.id });
                          return { error: rpcError };
                        }, 'Gain marqué comme payé.')}
                        disabled={loading === `paid-${row.id}`}
                        className="cpn-btn cpn-btn--sm"
                      >
                        <Check size={12} /> Marquer payé
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Reveal>

      <Reveal>
        <SectionHeading kicker="Grand livre" title="Derniers événements" />
        <div className="cpn-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="cpn-table">
              <thead><tr><th>Date</th><th>Source</th><th>Référence</th><th>Brut</th><th>Coûts</th><th>Net</th><th>Créateurs</th><th>Users</th><th>Marge</th></tr></thead>
              <tbody>
                {events.length === 0 ? (
                  <tr><td colSpan={9} className="py-8 text-center text-white/40">Aucun événement.</td></tr>
                ) : events.map((row) => (
                  <tr key={row.id}>
                    <td>{new Date(row.occurred_on).toLocaleDateString('fr-FR')}</td>
                    <td>{SOURCES.find(([key]) => key === row.source)?.[1] ?? row.source}</td>
                    <td className="max-w-[180px] truncate">{row.reference || '—'}</td>
                    <td>{money(row.gross_amount, row.currency)}</td>
                    <td>{money(row.costs, row.currency)}</td>
                    <td className="font-bold text-white/80">{row.net_amount == null ? '—' : money(row.net_amount, row.currency)}</td>
                    <td>{row.creator_share == null ? '—' : money(row.creator_share, row.currency)}</td>
                    <td>{row.user_share == null ? '—' : money(row.user_share, row.currency)}</td>
                    <td className="text-[var(--cpn-gold)]">{row.platform_share == null ? '—' : money(row.platform_share, row.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Reveal>

      <Reveal>
        <SectionHeading kicker="Coûts" title="Dernières dépenses" />
        <div className="cpn-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="cpn-table">
              <thead><tr><th>Date</th><th>Type</th><th>Montant</th><th>Note</th></tr></thead>
              <tbody>
                {costs.length === 0 ? (
                  <tr><td colSpan={4} className="py-8 text-center text-white/40">Aucun coût enregistré.</td></tr>
                ) : costs.map((row) => (
                  <tr key={row.id}>
                    <td>{new Date(row.incurred_on).toLocaleDateString('fr-FR')}</td>
                    <td>{COST_KINDS.find(([key]) => key === row.kind)?.[1] ?? row.kind}</td>
                    <td className="font-bold text-rose-200">{money(row.amount)}</td>
                    <td>{row.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Reveal>
    </div>
  );
}
