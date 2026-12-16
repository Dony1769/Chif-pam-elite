'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  Coins,
  Copy,
  Crown,
  Diamond,
  History,
  Loader2,
  LogOut,
  Megaphone,
  Save,
  Shield,
  Sparkles,
  Star,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { ChapterHeading, Progress } from '@/components/chifpam/ui';

type Profile = {
  id: string;
  username: string | null;
  email: string | null;
  phone: string | null;
  title: string | null;
  avatar_url: string | null;
  public_profile: boolean | null;
  referral_code: string | null;
  role: string | null;
  jetons_cp: number | null;
  balance: number | null;
  locked_balance: number | null;
  diamonds: number | null;
  xp: number | null;
  level: number | null;
  login_streak: number | null;
  vip_status: string | null;
  vip_expiry: string | null;
  created_at: string | null;
};

const ROLE_LABEL: Record<string, string> = {
  admin: 'Administration',
  super_admin: 'Administration',
  agent: 'Agent',
  client: 'Player',
};

export function ProfileExperience() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [games, setGames] = useState(0);
  const [deposits, setDeposits] = useState(0);
  const [username, setUsername] = useState('');
  const [title, setTitle] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [publicProfile, setPublicProfile] = useState(true);
  const [password, setPassword] = useState('');
  const [coupon, setCoupon] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [adsConsent, setAdsConsent] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.replace('/connexion');
      return;
    }
    const [profileResult, gamesResult, depositsResult] = await Promise.all([
      supabase.from('profiles').select('id, username, email, phone, title, avatar_url, public_profile, referral_code, role, jetons_cp, balance, locked_balance, diamonds, xp, level, login_streak, vip_status, vip_expiry, created_at').eq('id', user.id).maybeSingle(),
      supabase.from('mises').select('id', { count: 'exact', head: true }).eq('user_id', user.id),
      supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('user_id', user.id).in('type', ['deposit', 'depot']).eq('status', 'approved'),
    ]);
    if (profileResult.error) setError(profileResult.error.message);
    const row = profileResult.data as Profile | null;
    setProfile(row);
    setUsername(row?.username ?? '');
    setTitle(row?.title ?? '');
    setAvatarUrl(row?.avatar_url ?? '');
    setPublicProfile(row?.public_profile !== false);
    setGames(gamesResult.count ?? 0);
    setDeposits(depositsResult.count ?? 0);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setAdsConsent(window.localStorage.getItem('chifpam.ads.consent') === 'granted');
  }, []);

  const toggleAds = (value: boolean) => {
    setAdsConsent(value);
    if (value) window.localStorage.setItem('chifpam.ads.consent', 'granted');
    else window.localStorage.removeItem('chifpam.ads.consent');
    window.dispatchEvent(new Event('chifpam-ads-consent'));
  };

  const level = Number(profile?.level ?? 1);
  const xp = Number(profile?.xp ?? 0);
  const levelFloor = (level - 1) * (level - 1) * 1000;
  const levelCeil = level * level * 1000;
  const levelProgress = Math.max(0, Math.min(100, ((xp - levelFloor) / Math.max(1, levelCeil - levelFloor)) * 100));
  const initials = useMemo(() => (username || 'P').slice(0, 1).toUpperCase(), [username]);
  const referralLink = profile?.referral_code ? `https://chifpam.vercel.app/inscription?ref=${profile.referral_code}` : '';

  const save = async () => {
    if (!profile || saving) return;
    const cleanUsername = username.trim();
    const cleanTitle = title.trim();
    if (cleanUsername.length < 3 || cleanUsername.length > 20) {
      setError('Le pseudonyme doit contenir entre 3 et 20 caractères.');
      return;
    }
    if (!/^[a-zA-Z0-9_.-]+$/.test(cleanUsername)) {
      setError('Le pseudonyme ne peut contenir que lettres, chiffres, point, tiret et underscore.');
      return;
    }
    if (cleanTitle.length > 25) {
      setError('Le titre est limité à 25 caractères.');
      return;
    }
    if (password && password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    const { error: updateError } = await supabase
      .from('profiles')
      .update({ username: cleanUsername, title: cleanTitle || null, avatar_url: avatarUrl.trim() || null, public_profile: publicProfile })
      .eq('id', profile.id);
    if (updateError) {
      setSaving(false);
      setError(updateError.message);
      return;
    }
    if (password) {
      const { error: passwordError } = await supabase.auth.updateUser({ password });
      if (passwordError) {
        setSaving(false);
        setError(passwordError.message);
        return;
      }
      setPassword('');
    }
    setProfile((current) => current ? { ...current, username: cleanUsername, title: cleanTitle || null, avatar_url: avatarUrl.trim() || null, public_profile: publicProfile } : current);
    setSaving(false);
    setNotice('Profil mis à jour.');
  };

  const logout = async () => {
    await supabase.auth.signOut();
    router.replace('/connexion');
  };

  const copyReferral = async () => {
    if (!referralLink) return;
    await navigator.clipboard.writeText(referralLink);
    setNotice('Lien de parrainage copié.');
  };

  const redeemCoupon = async () => {
    const code = coupon.trim().toUpperCase();
    if (!code || redeeming) return;
    if (!/^[A-Z0-9_-]{3,20}$/.test(code)) {
      setError('Format de code coupon invalide.');
      return;
    }
    setRedeeming(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('redeem_coupon', { p_code: code });
    setRedeeming(false);
    if (rpcError) {
      setError(rpcError.message || 'Code invalide ou déjà utilisé.');
      return;
    }
    const amount = Number((data as { amount?: number } | null)?.amount ?? 0);
    setCoupon('');
    setNotice(`Coupon accepté : +${amount} HTG.`);
    await load();
  };

  if (loading) {
    return <div className="flex items-center justify-center gap-2 py-24 text-xs text-white/45"><Loader2 size={16} className="animate-spin" /> Chargement du profil…</div>;
  }

  return (
    <div className="cpn-editorial space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link href="/client/home" className="cpn-btn cpn-btn--ghost cpn-btn--sm"><ArrowLeft size={14} /> Accueil</Link>
        <button type="button" onClick={() => void logout()} className="cpn-btn cpn-btn--sm"><LogOut size={13} /> Déconnexion</button>
      </div>

      <section className="cpn-hero cpn-stage" data-accent="violet">
        <span className="cpn-stage__index">01 / Profil</span>
        <UserRound className="cpn-stage__watermark" aria-hidden="true" />
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="cpn-avatar cpn-avatar--xl shrink-0 text-[var(--cpn-accent)]">
              {profile?.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={profile.avatar_url} alt="" className="size-full object-cover" loading="lazy" />
              ) : initials}
            </div>
            <div>
              <p className="cpn-kicker cpn-kicker--accent"><UserRound size={12} /> Profil player</p>
              <h1 className="cpn-h1 mt-2"><span className="cpn-h1__accent">{profile?.username || 'Player'}</span></h1>
              <p className="mt-1 text-xs font-semibold text-white/45">{profile?.title || 'Membre ChifPam'} · {ROLE_LABEL[profile?.role ?? 'client'] ?? profile?.role}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="cpn-pill cpn-pill--gold"><Coins size={11} /> {Number(profile?.jetons_cp ?? 0).toLocaleString('fr-FR')} CP</span>
                <span className="cpn-pill"><Wallet size={11} /> {Number(profile?.balance ?? 0).toFixed(2)} HTG</span>
                <span className="cpn-pill"><Diamond size={11} /> {Number(profile?.diamonds ?? 0)}</span>
                {profile?.vip_status ? <span className="cpn-pill cpn-pill--gold"><Crown size={11} /> {profile.vip_status}</span> : null}
              </div>
            </div>
          </div>
          <div className="cpn-card p-4">
            <div className="flex items-center justify-between"><p className="cpn-kicker">Niveau {level}</p><span className="text-xs font-bold text-white/55">{xp.toLocaleString('fr-FR')} XP</span></div>
            <div className="mt-2"><Progress value={levelProgress} /></div>
            <p className="cpn-small mt-2">{levelCeil.toLocaleString('fr-FR')} XP pour le niveau {level + 1}</p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="cpn-mini-stat"><p className="cpn-mini-stat__value">{games}</p><p className="cpn-mini-stat__label">Parties</p></div>
              <div className="cpn-mini-stat"><p className="cpn-mini-stat__value">{deposits}</p><p className="cpn-mini-stat__label">Dépôts</p></div>
              <div className="cpn-mini-stat"><p className="cpn-mini-stat__value">{profile?.login_streak ?? 0}</p><p className="cpn-mini-stat__label">Série</p></div>
            </div>
          </div>
        </div>
      </section>

      {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}
      {notice ? <p className="flex items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/8 px-4 py-3 text-xs text-emerald-200"><Check size={13} /> {notice}</p> : null}

      <ChapterHeading
        index="02"
        kicker="Identité"
        title="Votre vitrine"
        description="Ce que la communauté voit de vous, et les outils qui restent à portée."
      />
      <div className="grid items-start gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="cpn-card p-5">
          <div className="space-y-3">
            <label className="block"><span className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">Pseudonyme</span><input value={username} onChange={(event) => setUsername(event.target.value)} maxLength={20} className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 text-sm font-semibold outline-none focus:border-[var(--cpn-accent)]/40" /></label>
            <label className="block"><span className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">Titre</span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={25} placeholder="Ex. Stratège du week-end" className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 text-sm font-semibold outline-none focus:border-[var(--cpn-accent)]/40" /></label>
            <label className="block"><span className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">Avatar (URL)</span><input value={avatarUrl} onChange={(event) => setAvatarUrl(event.target.value)} placeholder="https://…" className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 text-sm font-semibold outline-none focus:border-[var(--cpn-accent)]/40" /></label>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2.5">
              <span className="text-xs font-semibold text-white/60">Profil public</span>
              <input type="checkbox" checked={publicProfile} onChange={(event) => setPublicProfile(event.target.checked)} className="size-4 accent-[var(--cpn-accent)]" />
            </label>
            <label className="block"><span className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">Nouveau mot de passe (optionnel)</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" placeholder="8 caractères minimum" className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 text-sm font-semibold outline-none focus:border-[var(--cpn-accent)]/40" /></label>
            <button type="button" onClick={() => void save()} disabled={saving} className="cpn-btn cpn-btn--primary w-full justify-center">
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Enregistrer
            </button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="cpn-card p-5">
            <div className="cpn-asidehead">
              <p className="cpn-kicker">Parrainage</p>
              <h3 className="cpn-asidehead__title">Votre code</h3>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm font-black tracking-wider text-[var(--cpn-gold)]">{profile?.referral_code || '—'}</code>
              <button type="button" onClick={() => void copyReferral()} disabled={!referralLink} className="cpn-btn cpn-btn--sm"><Copy size={13} /> Copier</button>
            </div>
            <p className="cpn-small mt-2">Partagez votre lien. Chaque filleul rejoint ChifPam avec votre code.</p>
          </div>

          <div className="cpn-card p-5">
            <div className="cpn-asidehead">
              <p className="cpn-kicker">Coupon</p>
              <h3 className="cpn-asidehead__title">Un code en poche ?</h3>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <input value={coupon} onChange={(event) => setCoupon(event.target.value.toUpperCase())} placeholder="CODE" className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-sm font-bold tracking-wider outline-none focus:border-[var(--cpn-accent)]/40" />
              <button type="button" onClick={() => void redeemCoupon()} disabled={redeeming || !coupon.trim()} className="cpn-btn cpn-btn--sm">{redeeming ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Utiliser</button>
            </div>
          </div>

          <div className="cpn-card cpn-quiet p-5">
            <div className="cpn-asidehead">
              <p className="cpn-kicker">Publicité</p>
              <h3 className="cpn-asidehead__title">Offres partenaires</h3>
            </div>
            <label className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2.5">
              <span className="text-xs font-semibold text-white/60">Activer les offres Monetag</span>
              <input type="checkbox" checked={adsConsent} onChange={(event) => toggleAds(event.target.checked)} className="size-4 accent-[var(--cpn-accent)]" />
            </label>
            <p className="cpn-small mt-2">Désactivé par défaut. Une fois activé, un partenaire peut ouvrir une offre lors d’un clic. Aucun CP n’est crédité pour un clic.</p>
            <a href="https://uplcm.com/4/12502641" target="_blank" rel="noopener noreferrer" className="cpn-btn cpn-btn--sm mt-2 w-full justify-center"><Megaphone size={13} /> Visiter une offre sponsorisée</a>
          </div>

          <div className="cpn-card cpn-quiet p-5">
            <div className="cpn-asidehead">
              <p className="cpn-kicker">Accès rapides</p>
              <h3 className="cpn-asidehead__title">Continuer</h3>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link href="/client/history" className="cpn-btn cpn-btn--sm justify-center"><History size={13} /> Journal</Link>
              <Link href="/client/finance" className="cpn-btn cpn-btn--sm justify-center"><Wallet size={13} /> Portefeuille</Link>
              <Link href="/client/friends" className="cpn-btn cpn-btn--sm justify-center"><Users size={13} /> Amis</Link>
              <Link href="/client/arena" className="cpn-btn cpn-btn--sm justify-center"><Sparkles size={13} /> Arène</Link>
            </div>
          </div>

          <div className="cpn-card cpn-quiet p-5">
            <div className="flex items-center gap-2 text-white/55"><Shield size={14} /><p className="text-xs font-bold">Sécurité</p></div>
            <p className="cpn-small mt-2">Votre solde, votre rôle et vos récompenses sont protégés côté serveur. Seuls le pseudonyme, le titre, l’avatar et la visibilité sont modifiables ici.</p>
            <p className="cpn-small mt-2 flex items-center gap-1"><Star size={11} className="text-[var(--cpn-gold)]" /> Membre depuis {profile?.created_at ? new Date(profile.created_at).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : '—'}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
