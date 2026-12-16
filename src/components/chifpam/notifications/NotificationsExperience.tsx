'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Bell,
  BellOff,
  CheckCheck,
  Coins,
  Loader2,
  Megaphone,
  Shield,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Notification = {
  id: string;
  title: string;
  content: string | null;
  type: string | null;
  is_read: boolean;
  created_at: string;
  link: string | null;
};

function iconFor(type: string | null) {
  if (type === 'challenge' || type === 'arena') return <Swords size={15} />;
  if (type === 'reward' || type === 'success') return <Coins size={15} />;
  if (type === 'trophy') return <Trophy size={15} />;
  if (type === 'warning' || type === 'security') return <Shield size={15} />;
  if (type === 'announcement') return <Megaphone size={15} />;
  return <Sparkles size={15} />;
}

function relative(value: string) {
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `il y a ${days} j`;
  return new Date(value).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

export function NotificationsExperience() {
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'all' | 'unread' | 'challenges' | 'rewards'>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setError('Connectez-vous pour consulter vos notifications.');
      setLoading(false);
      return;
    }
    const { data, error: queryError } = await supabase
      .from('notifications')
      .select('id, title, content, type, is_read, created_at, link')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(120);
    if (queryError) setError(queryError.message);
    setItems((data ?? []) as Notification[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void supabase.auth.getUser().then(({ data }) => {
      if (!data.user) return;
      channel = supabase
        .channel(`notifications-${data.user.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${data.user.id}` }, () => void load())
        .subscribe();
    });
    return () => {
      if (channel) supabase.removeChannel(channel);
    };
  }, [load]);

  const unread = items.filter((item) => !item.is_read).length;
  const filtered = useMemo(() => items.filter((item) => {
    if (tab === 'unread') return !item.is_read;
    if (tab === 'challenges') return item.type === 'challenge' || item.type === 'arena' || (item.title || '').toLowerCase().includes('défi');
    if (tab === 'rewards') return item.type === 'reward' || item.type === 'success' || (item.title || '').toLowerCase().includes('récompense');
    return true;
  }), [items, tab]);

  const markAll = async () => {
    if (busy || unread === 0) return;
    setBusy(true);
    const { error: updateError } = await supabase.from('notifications').update({ is_read: true }).eq('is_read', false);
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setItems((current) => current.map((item) => ({ ...item, is_read: true })));
  };

  const markOne = async (id: string) => {
    const { error: updateError } = await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setItems((current) => current.map((item) => item.id === id ? { ...item, is_read: true } : item));
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link href="/client/home" className="cpn-btn cpn-btn--ghost cpn-btn--sm"><ArrowLeft size={14} /> Accueil</Link>
        <button type="button" onClick={() => void markAll()} disabled={busy || unread === 0} className="cpn-btn cpn-btn--sm">
          {busy ? <Loader2 size={13} className="animate-spin" /> : <CheckCheck size={13} />} Tout lire
        </button>
      </div>

      <section className="cpn-hero" data-accent="cyan">
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><Bell size={12} /> Centre d’alertes</p>
            <h1 className="cpn-h1 mt-3">Vos signaux,<br />au même endroit.</h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Défis reçus, résultats, récompenses et annonces. Les alertes de défi sont poussées
              en direct quand la publication Realtime est disponible.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <span className="cpn-pill cpn-pill--accent"><Bell size={11} /> {unread} non lue(s)</span>
              <span className="cpn-pill"><Swords size={11} /> Défis</span>
              <span className="cpn-pill cpn-pill--gold"><Coins size={11} /> Récompenses</span>
            </div>
          </div>
          <div className="cpn-card p-5">
            <p className="cpn-kicker">Réglage</p>
            <p className="mt-2 text-sm text-white/65">
              Les notifications de défi arrivent dès qu’un joueur vous cible. Tu peux les retrouver
              dans l’onglet Défis et rejoindre la salle Arène en un clic.
            </p>
            <Link href="/client/arena" className="cpn-btn cpn-btn--primary cpn-btn--sm mt-4"><Swords size={13} /> Ouvrir l’Arène</Link>
          </div>
        </div>
      </section>

      {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-xl border border-white/8 bg-white/[0.02] p-1">
          {([['all', 'Tout'], ['unread', 'Non lues'], ['challenges', 'Défis'], ['rewards', 'Récompenses']] as const).map(([value, label]) => (
            <button key={value} type="button" onClick={() => setTab(value)} className={`rounded-lg px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] transition ${tab === value ? 'bg-white/10 text-white' : 'text-white/40'}`}>
              {label}
            </button>
          ))}
        </div>
        <p className="cpn-small">{filtered.length} alerte(s)</p>
      </div>

      <div className="cpn-card">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-xs text-white/45"><Loader2 size={16} className="animate-spin" /> Chargement…</div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center">
            <BellOff size={28} className="mx-auto text-white/20" />
            <p className="mt-3 text-sm font-bold text-white/60">Aucune alerte dans ce filtre.</p>
            <p className="cpn-small mt-1">Ton fil se remplira dès qu’un défi ou une récompense arrive.</p>
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {filtered.map((item) => {
              const body = (
                <div className={`flex gap-3 px-4 py-3 transition hover:bg-white/[0.025] ${item.is_read ? 'opacity-65' : ''}`}>
                  <span className={`grid size-9 shrink-0 place-items-center rounded-xl border ${item.is_read ? 'border-white/8 bg-white/[0.03] text-white/40' : 'border-[var(--cpn-accent)]/25 bg-[var(--cpn-accent)]/10 text-[var(--cpn-accent)]'}`}>
                    {iconFor(item.type)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-bold text-white/85">{item.title}</p>
                      {!item.is_read ? <span className="size-1.5 shrink-0 rounded-full bg-[var(--cpn-accent)]" /> : null}
                    </div>
                    {item.content ? <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-white/45">{item.content}</p> : null}
                    <p className="cpn-small mt-1">{relative(item.created_at)}</p>
                  </div>
                  {!item.is_read ? (
                    <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); void markOne(item.id); }} className="self-center rounded-lg border border-white/8 px-2 py-1 text-[9px] font-bold text-white/45 hover:text-white" aria-label="Marquer comme lue">
                      Lue
                    </button>
                  ) : null}
                </div>
              );
              return item.link ? (
                <Link key={item.id} href={item.link} onClick={() => void markOne(item.id)} className="block">{body}</Link>
              ) : (
                <div key={item.id}>{body}</div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
