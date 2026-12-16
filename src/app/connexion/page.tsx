'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  Phone,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Wallet,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getHomeRouteForRole } from '@/lib/auth-routing';
import { normalizePhoneNumber } from '@/lib/phone';

type ProfileData = { is_banned: boolean | null; ban_reason: string | null; role: string | null };

function formatPhonePreview(digits: string) {
  const first = digits.slice(0, 4);
  const second = digits.slice(4, 8);
  return second ? `${first} ${second}` : first;
}

function LoginContent() {
  const searchParams = useSearchParams();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (searchParams.get('signup') === 'success') {
      setSuccessMessage('Inscription réussie. Vous pouvez maintenant vous connecter.');
    }
    const authError = searchParams.get('auth_error');
    if (authError) setErrorMessage(authError);
  }, [searchParams]);

  const handlePhoneChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    setPhone(event.target.value.replace(/\D/g, '').slice(0, 8));
  }, []);

  const handleSupportRequest = async (reason: 'banni' | 'pass') => {
    if (loading) return;
    if (!/^\d{8}$/.test(phone)) {
      setErrorMessage('Veuillez saisir votre numéro à 8 chiffres avant de contacter le support.');
      return;
    }
    setLoading(true);
    try {
      const intent = reason === 'banni' ? 'COMPTE SUSPENDU' : 'MOT DE PASSE OUBLIÉ';
      const messageText = `Bonjour Support CHIF-PAM,\n\nJ'ai besoin d'aide concernant : ${intent}\nNuméro : +509 ${phone}\n\nMerci de m'aider à accéder à mon compte.`;
      window.open(`https://api.whatsapp.com/send?phone=50940451937&text=${encodeURIComponent(messageText)}`, '_blank', 'noopener,noreferrer');
    } catch {
      setErrorMessage("Impossible d'ouvrir le support pour le moment.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setErrorMessage('');
    setSuccessMessage('');
    if (!/^\d{8}$/.test(phone)) {
      setErrorMessage('Le numéro de téléphone doit contenir exactement 8 chiffres.');
      return;
    }
    if (!password) {
      setErrorMessage('Veuillez entrer votre mot de passe.');
      return;
    }
    setLoading(true);
    try {
      const resolveResponse = await fetch('/api/auth/resolve-phone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: normalizePhoneNumber(`+509${phone}`) }),
      });
      const resolved = (await resolveResponse.json()) as { success?: boolean; email?: string; message?: string };
      const credentials = resolved.success && resolved.email
        ? { email: resolved.email, password }
        : { phone: normalizePhoneNumber(`+509${phone}`), password };
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword(credentials);
      if (authError) throw new Error(resolved.message || authError.message);
      const user = authData?.user;
      if (!user) throw new Error('Impossible de créer la session.');
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('is_banned, ban_reason, role')
        .eq('id', user.id)
        .maybeSingle<ProfileData>();
      if (profileError) {
        await supabase.auth.signOut();
        throw new Error('Impossible de vérifier les autorisations du profil.');
      }
      if (!profile) {
        await supabase.auth.signOut();
        setErrorMessage('Ce compte n’est pas un compte ChifPam. Utilisez votre espace CSFMMPH.');
        return;
      }
      if (profile.is_banned) {
        await supabase.auth.signOut();
        setErrorMessage(`Compte suspendu : ${profile.ban_reason || 'Votre accès est actuellement suspendu.'}`);
        return;
      }
      window.location.replace(getHomeRouteForRole(profile.role));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Identifiants incorrects ou service indisponible.';
      setErrorMessage(message.includes('Invalid login credentials') ? 'Numéro ou mot de passe incorrect.' : message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#070b12] text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-40 top-[-10%] size-[34rem] rounded-full bg-[#6ee7c8]/10 blur-[120px]" />
        <div className="absolute right-[-15%] top-[20%] size-[28rem] rounded-full bg-[#f6c76b]/10 blur-[120px]" />
        <div className="absolute bottom-[-20%] left-[30%] size-[30rem] rounded-full bg-[#8b9cff]/10 blur-[130px]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
      </div>

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-2xl border border-white/10 bg-white/5 text-lg font-black text-[#6ee7c8] shadow-[0_0_30px_rgba(110,231,200,0.18)]">C</span>
          <span className="text-sm font-black tracking-[0.24em] text-white/90">CHIFPAM</span>
        </Link>
        <Link href="/inscription" className="cpn-btn cpn-btn--ghost cpn-btn--sm">Créer un compte <ArrowRight size={13} /></Link>
      </header>

      <main className="relative z-10 mx-auto grid min-h-[calc(100vh-88px)] w-full max-w-6xl items-center gap-8 px-5 pb-16 pt-4 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12 lg:pt-10">
        <section className="hidden lg:block">
          <p className="cpn-kicker cpn-kicker--accent"><Sparkles size={12} /> Espace personnel</p>
          <h1 className="mt-4 text-5xl font-black leading-[1.02] tracking-[-0.05em] text-white xl:text-6xl">
            Continuez là où<br /><span className="text-[#6ee7c8]">vous vous êtes arrêté.</span>
          </h1>
          <p className="mt-5 max-w-lg text-sm leading-7 text-white/55">
            Vos jeux, vos défis, votre portefeuille et votre progression. Une seule entrée pour
            retrouver tout l’univers ChifPam.
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {[
              { icon: <Swords size={16} />, title: 'Arène', text: 'Duel, 3 joueurs, équipes.' },
              { icon: <Trophy size={16} />, title: 'Classements', text: 'Votre rang, en direct.' },
              { icon: <Wallet size={16} />, title: 'Portefeuille', text: 'CP et HTG, journalisés.' },
            ].map((item) => (
              <div key={item.title} className="rounded-2xl border border-white/8 bg-white/[0.025] p-4 backdrop-blur-xl">
                <span className="text-[#6ee7c8]">{item.icon}</span>
                <p className="mt-3 text-xs font-bold text-white/85">{item.title}</p>
                <p className="mt-1 text-[10px] leading-5 text-white/40">{item.text}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/30">
            <span className="size-1.5 rounded-full bg-[#6ee7c8]" /> Session protégée · Accès vérifié
          </div>
        </section>

        <section className="mx-auto w-full max-w-md">
          <div className="rounded-[28px] border border-white/10 bg-[#0b111c]/75 p-6 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)] backdrop-blur-2xl sm:p-8">
            <div className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-[#6ee7c8]/20 bg-[#6ee7c8]/8 text-[#6ee7c8]"><ShieldCheck size={20} /></span>
              <div>
                <p className="cpn-kicker cpn-kicker--accent">Authentification</p>
                <h2 className="mt-1 text-2xl font-black tracking-tight">Bon retour.</h2>
                <p className="mt-1 text-xs text-white/45">Connectez-vous à votre espace ChifPam.</p>
              </div>
            </div>

            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <label className="block">
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/45">Téléphone</span>
                <div className="mt-1.5 flex h-12 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 transition focus-within:border-[#6ee7c8]/40">
                  <Phone size={15} className="text-white/35" />
                  <span className="text-xs font-bold text-white/40">+509</span>
                  <input
                    value={formatPhonePreview(phone)}
                    onChange={handlePhoneChange}
                    inputMode="numeric"
                    autoComplete="tel"
                    placeholder="0000 0000"
                    className="h-full min-w-0 flex-1 bg-transparent text-sm font-semibold text-white outline-none placeholder:text-white/20"
                    aria-label="Numéro de téléphone"
                  />
                </div>
                <span className="mt-1 block text-[9px] text-white/25">Numéro utilisé lors de l’inscription.</span>
              </label>

              <label className="block">
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/45">Mot de passe</span>
                <div className="mt-1.5 flex h-12 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 transition focus-within:border-[#6ee7c8]/40">
                  <LockKeyhole size={15} className="text-white/35" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="current-password"
                    placeholder="Votre mot de passe"
                    className="h-full min-w-0 flex-1 bg-transparent text-sm font-semibold text-white outline-none placeholder:text-white/20"
                    aria-label="Mot de passe"
                  />
                  <button type="button" onClick={() => setShowPassword((value) => !value)} className="text-white/35 hover:text-white/70" aria-label={showPassword ? 'Masquer' : 'Afficher'}>
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>

              {errorMessage ? (
                <p className="flex items-start gap-2 rounded-xl border border-rose-400/20 bg-rose-400/8 px-3 py-2 text-[11px] font-semibold text-rose-200"><AlertCircle size={14} className="mt-0.5 shrink-0" /> {errorMessage}</p>
              ) : null}
              {successMessage ? (
                <p className="flex items-start gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/8 px-3 py-2 text-[11px] font-semibold text-emerald-200"><CheckCircle2 size={14} className="mt-0.5 shrink-0" /> {successMessage}</p>
              ) : null}

              <button type="submit" disabled={loading} className="cpn-btn cpn-btn--primary h-12 w-full justify-center text-[11px] uppercase tracking-[0.16em]">
                {loading ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />} Se connecter
              </button>
            </form>

            <div className="mt-4 flex items-center justify-between gap-2 text-[10px] font-semibold text-white/35">
              <button type="button" onClick={() => void handleSupportRequest('pass')} className="hover:text-[#6ee7c8]">Mot de passe oublié</button>
              <button type="button" onClick={() => void handleSupportRequest('banni')} className="hover:text-[#f6c76b]">Accès suspendu</button>
            </div>
            <p className="mt-5 text-center text-[11px] text-white/40">
              Pas encore de compte ? <Link href="/inscription" className="font-bold text-[#6ee7c8] hover:underline">Créer un compte</Link>
            </p>
          </div>
          <p className="mt-4 text-center text-[9px] text-white/20">
            En continuant, vous acceptez les <Link href="/legal/conditions" className="underline">conditions</Link> et la <Link href="/legal/confidentialite" className="underline">politique de confidentialité</Link>.
          </p>
        </section>
      </main>
    </div>
  );
}

export default function ConnexionPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center bg-[#070b12] text-white/45"><Loader2 className="animate-spin" /></div>}>
      <LoginContent />
    </Suspense>
  );
}
