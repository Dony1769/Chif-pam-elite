"use client";

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { FINANCE_PAYMENT_METHODS, type FinancePaymentMethod } from '@/lib/constants/finance';
import { ClientFinanceService } from '@/services/client/finance';
import { 
  ArrowUpCircle, ArrowDownCircle, Upload, Loader2, Clock, 
  Smartphone, ChevronLeft, TrendingUp, Wallet, CheckCircle2, Copy, ShieldCheck,
  AlertCircle, X, Coins
} from 'lucide-react';
import { Pill, SectionHeading, AnimatedNumber } from '@/components/chifpam/ui';

type ToastState = {
  type: 'success' | 'error';
  message: string;
} | null;

const MIN_DEPOSIT_AMOUNT = 25; // Minimum 25 HTG
const MIN_WITHDRAWAL_AMOUNT = 100; // Minimum 100 HTG
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB max
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];



export default function FinancePage() {
  const [view, setView] = useState<'menu' | 'deposit' | 'withdrawal'>('menu');
  const [method, setMethod] = useState<FinancePaymentMethod | null>(null);
  const [profile, setProfile] = useState<{ balance: number; locked_balance: number; jetons_cp: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [issubmitting, setIsSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [walletRate, setWalletRate] = useState(0);
  const [convertCp, setConvertCp] = useState('');
  const [converting, setConverting] = useState(false);
  const [walletHistory, setWalletHistory] = useState<Array<{ id: number; delta_htg: number; balance_after: number; source: string; created_at: string }>>([]);

  const [toast, setToast] = useState<ToastState>(null);

  const [amount, setAmount] = useState("");
  const [phone, setPhone] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const adminNumbers: Record<FinancePaymentMethod, string> = {
    NatCash: "+509 4045 1937",
    MonCash: "+509 4719 3408"
  };

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToast({ type, message });
    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
    }, 5000);
  }, []);

  const fetchProfile = useCallback(async () => {
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) {
        setUserId(null);
        setProfile(null);
        setLoading(false);
        return;
      }

      setUserId(user.id);

      // Récupération sécurisée du profil avec création automatique si inexistant
      const profileResult = await supabase
        .from('profiles')
        .select('balance, locked_balance, jetons_cp')
        .eq('id', user.id)
        .maybeSingle();
      let data = profileResult.data;
      const { error } = profileResult;

      if (!data && !error) {
        // Tentative de récréation du profil en cas d'absence
        const { data: newProfile, error: insertError } = await supabase
          .from('profiles')
          .insert([{ id: user.id, balance: 0, locked_balance: 0 }])
          .select('balance, locked_balance, jetons_cp')
          .single();

        if (!insertError && newProfile) {
          data = newProfile;
        }
      }

      if (data) {
        setProfile({
          balance: Number(data.balance) || 0,
          locked_balance: Number(data.locked_balance) || 0,
          jetons_cp: Number(data.jetons_cp) || 0
        });
        const { data: history } = await supabase.rpc('chifpam_wallet_history');
        setWalletHistory((history ?? []) as typeof walletHistory);
      }
    } catch (err) {
      console.error("Erreur lors de la récupération du profil :", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchProfile();
    void (async () => {
      const { data } = await supabase.rpc('chifpam_wallet_config');
      if (data) setWalletRate(Number(data.rate_htg_per_cp) || 0);
    })();
  }, [fetchProfile]);

  const handleConvert = async () => {
    const cp = Math.floor(Number(convertCp));
    if (!Number.isFinite(cp) || cp < 17) {
      showToast('error', 'Minimum 17 CP par conversion.');
      return;
    }
    if (cp > (profile?.jetons_cp ?? 0)) {
      showToast('error', 'Solde CP insuffisant.');
      return;
    }
    setConverting(true);
    const { data, error } = await supabase.rpc('chifpam_convert_cp', { p_cp: cp });
    setConverting(false);
    if (error) {
      showToast('error', error.message);
      return;
    }
    showToast('success', `${data.htg_credited} HTG crédités pour ${data.cp_debited} CP.`);
    setConvertCp('');
    await fetchProfile();
  };

  useEffect(() => {
    if (!userId) return;

    const channel = supabase.channel(`finance-sync-${userId}`)
      .on('postgres_changes', { 
        event: '*', 
        schema: 'public', 
        table: 'profiles', 
        filter: `id=eq.${userId}` 
      }, () => {
        void fetchProfile();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchProfile, userId]);

  useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    };
  }, []);

  const copyToClipboard = (text: string) => {
    if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    void navigator.clipboard.writeText(text);
    setCopied(true);
    copyTimeoutRef.current = setTimeout(() => setCopied(false), 2000);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) {
      setFile(null);
      return;
    }

    if (!ALLOWED_IMAGE_TYPES.includes(selectedFile.type)) {
      showToast("error", "Format de fichier non supporté. Utilisez JPG, PNG ou WEBP.");
      e.target.value = "";
      setFile(null);
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE_BYTES) {
      showToast("error", "La taille de l'image ne doit pas dépasser 5 Mo.");
      e.target.value = "";
      setFile(null);
      return;
    }

    setFile(selectedFile);
  };

  // Traitement sécurisé de la demande de Dépôt
  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (issubmitting) return;

    const rawAmt = parseFloat(amount);
    const amt = Math.round(rawAmt * 100) / 100;

    if (!file || isNaN(amt) || !method) {
      return showToast("error", "Veuillez remplir tous les champs et importer une preuve de paiement.");
    }

    if (amt < MIN_DEPOSIT_AMOUNT) {
      return showToast("error", `Le montant minimum pour un dépôt est de ${MIN_DEPOSIT_AMOUNT} HTG.`);
    }

    setIsSubmitting(true);
    try {
      // Vérification stricte de la session utilisateur active
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) {
        throw new Error('Votre session a expiré. Veuillez vous reconnecter.');
      }

      // Vérification que le profil existe en BDD avant insertion de transaction
      const { data: userProfile } = await supabase
        .from('profiles')
        .select('id')
        .eq('id', user.id)
        .maybeSingle();

      if (!userProfile) {
        await supabase.from('profiles').insert([{ id: user.id, balance: 0, locked_balance: 0 }]);
      }

      const rawExt = file.name.split('.').pop() || 'png';
      const cleanExt = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '');
      const fileName = `${user.id}/${Date.now()}-${crypto.randomUUID()}.${cleanExt}`;
      const filePath = `proofs/${fileName}`;
      
      const { error: uploadError } = await supabase.storage
        .from('payment-proofs')
        .upload(filePath, file, { cacheControl: '3600', upsert: false });

      if (uploadError) {
        throw new Error("Échec de l'envoi du reçu de paiement. Veuillez réessayer.");
      }

      const result = await ClientFinanceService.submitDeposit(amt, method, filePath);
      if (!result.success) {
        throw new Error(result.message);
      }

      showToast("success", result.message || "Votre demande de dépôt a été transmise avec succès !");
      setView('menu');
      setMethod(null);
      setAmount('');
      setFile(null);
    } catch (err: unknown) { 
      let errorMsg = 'Une erreur inattendue est survenue.';
      if (err instanceof Error) {
        errorMsg = err.message;
        if (errorMsg.includes('transactions_user_id_fkey') || errorMsg.includes('foreign key constraint')) {
          errorMsg = "Erreur de compte : Votre profil n'est pas synchronisé. Veuillez recharger la page ou vous reconnecter.";
        }
      }
      showToast("error", errorMsg); 
    } finally { 
      setIsSubmitting(false); 
    }
  };

  // Traitement sécurisé de la demande de Retrait
  const handleWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (issubmitting) return;

    const rawAmt = parseFloat(amount);
    const amt = Math.round(rawAmt * 100) / 100;
    const cleanPhone = phone.replace(/\D/g, '');

    if (isNaN(amt) || !cleanPhone || !method) {
      return showToast("error", "Veuillez remplir tous les champs obligatoires.");
    }

    if (cleanPhone.length !== 8) {
      return showToast("error", "Le numéro de téléphone doit contenir exactement 8 chiffres.");
    }
    
    if (amt < MIN_WITHDRAWAL_AMOUNT) {
      return showToast("error", `Le montant minimum pour un retrait est de ${MIN_WITHDRAWAL_AMOUNT} HTG.`);
    }

    const available = (profile?.balance || 0) - (profile?.locked_balance || 0);
    if (amt > available) {
      return showToast("error", "Solde disponible insuffisant pour effectuer ce retrait.");
    }
    
    setIsSubmitting(true);
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) {
        throw new Error('Votre session a expiré. Veuillez vous reconnecter.');
      }

      const result = await ClientFinanceService.submitWithdrawal(amt, method, cleanPhone);
      if (!result.success) {
        throw new Error(result.message);
      }

      showToast("success", result.message || "Demande de retrait envoyée avec succès.");
      setView('menu');
      setMethod(null);
      setAmount('');
      setPhone('');
    } catch (err: unknown) { 
      let errorMsg = 'Une erreur inattendue est survenue.';
      if (err instanceof Error) {
        errorMsg = err.message;
        if (errorMsg.includes('transactions_user_id_fkey') || errorMsg.includes('foreign key constraint')) {
          errorMsg = "Erreur de compte : Votre profil n'est pas synchronisé. Veuillez recharger la page ou vous reconnecter.";
        }
      }
      showToast("error", errorMsg); 
    } finally { 
      setIsSubmitting(false); 
    }
  };

  if (loading) {
    return (
      <div className="cpn space-y-4">
        <div className="cpn-card cpn-card__pad animate-pulse">
          <div className="h-3 w-28 rounded-full bg-white/10" />
          <div className="mt-4 h-12 w-48 rounded-2xl bg-white/10" />
          <div className="mt-3 h-3 w-64 rounded-full bg-white/5" />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="cpn-card h-40 animate-pulse" />
          <div className="cpn-card h-40 animate-pulse" />
        </div>
      </div>
    );
  }

  const availableBalance = Math.max(0, (profile?.balance || 0) - (profile?.locked_balance || 0));

  return (
    <div className="cpn space-y-6">
      {toast && (
        <div
          role="status"
          className={`cpn-card flex items-center justify-between gap-3 px-4 py-3 ${
            toast.type === 'success' ? 'border-emerald-400/25' : 'border-rose-400/25'
          }`}
        >
          <div className="flex items-center gap-3">
            {toast.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-300" />
            ) : (
              <AlertCircle className="h-5 w-5 shrink-0 text-rose-300" />
            )}
            <span className="text-xs font-semibold text-white/80">{toast.message}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} aria-label="Fermer" className="rounded-lg p-1 text-white/40 hover:bg-white/10 hover:text-white">
            <X size={16} />
          </button>
        </div>
      )}

      <section className="cpn-hero" data-accent="emerald">
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><Wallet size={12} /> Portefeuille</p>
            <h1 className="cpn-h1 mt-3">Votre argent,<br />sans détour.</h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Déposez, retirez et suivez chaque mouvement. Les demandes sont vérifiées côté serveur
              avant toute mise à jour de votre solde.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Pill tone="accent"><ShieldCheck size={11} /> Validation serveur</Pill>
              <Pill><Clock size={11} /> Traitement sous 24 h</Pill>
              <Pill tone="gold"><TrendingUp size={11} /> Historique conservé</Pill>
            </div>
          </div>
          <div className="cpn-card p-5" data-accent="emerald">
            <p className="cpn-kicker">Solde disponible</p>
            <p className="mt-2 text-4xl font-black tabular-nums text-[var(--cpn-gold)]">
              <AnimatedNumber value={availableBalance} /> <span className="text-base text-white/45">HTG</span>
            </p>
            <p className="cpn-small mt-1">Le solde bloqué correspond aux retraits en cours de validation.</p>
            {(profile?.locked_balance ?? 0) > 0 && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-300/20 bg-amber-300/10 px-3 py-2 text-[10px] font-bold text-amber-200">
                <Clock size={13} /> {profile?.locked_balance} HTG bloqués
              </div>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="cpn-stat">
                <span className="cpn-stat__label">Disponible</span>
                <span className="cpn-stat__value">{availableBalance.toLocaleString('fr-FR')}</span>
              </div>
              <div className="cpn-stat">
                <span className="cpn-stat__label">Bloqué</span>
                <span className="cpn-stat__value">{Number(profile?.locked_balance ?? 0).toLocaleString('fr-FR')}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {view === 'menu' && (
        <div className="grid gap-3 md:grid-cols-2">
          <button
            type="button"
            onClick={() => setView('deposit')}
            className="cpn-card group p-5 text-left transition hover:-translate-y-0.5"
            data-accent="emerald"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="cpn-kicker cpn-kicker--accent"><ArrowUpCircle size={12} /> Dépôt · min. 25 HTG</p>
                <h2 className="mt-2 text-lg font-black">Ajouter des fonds</h2>
                <p className="cpn-small mt-1">Envoyez la preuve de paiement, la direction valide le crédit.</p>
              </div>
              <span className="grid size-11 place-items-center rounded-2xl border border-emerald-300/20 bg-emerald-300/10 text-emerald-200">
                <ArrowUpCircle size={22} />
              </span>
            </div>
            <span className="mt-4 inline-flex items-center gap-1 text-[11px] font-bold text-[var(--cpn-accent)]">
              Créer une demande <ChevronLeft size={13} className="rotate-180" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setView('withdrawal')}
            className="cpn-card group p-5 text-left transition hover:-translate-y-0.5"
            data-accent="gold"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="cpn-kicker cpn-kicker--accent"><ArrowDownCircle size={12} /> Retrait · min. 100 HTG</p>
                <h2 className="mt-2 text-lg font-black">Sortir votre solde</h2>
                <p className="cpn-small mt-1">Le montant est bloqué jusqu’à la validation du retrait.</p>
              </div>
              <span className="grid size-11 place-items-center rounded-2xl border border-amber-300/20 bg-amber-300/10 text-amber-200">
                <ArrowDownCircle size={22} />
              </span>
            </div>
            <span className="mt-4 inline-flex items-center gap-1 text-[11px] font-bold text-[var(--cpn-gold)]">
              Créer une demande <ChevronLeft size={13} className="rotate-180" />
            </span>
          </button>

          <div className="cpn-card p-5 md:col-span-2" data-accent="cyan">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="cpn-kicker cpn-kicker--accent"><Coins size={12} /> Conversion CP → HTG</p>
                <h2 className="mt-2 text-lg font-black">Utiliser vos jetons</h2>
                <p className="cpn-small mt-1">
                  1 CP = {walletRate.toFixed(4)} HTG · minimum 17 CP · solde {Math.floor(profile?.jetons_cp ?? 0)} CP.
                </p>
              </div>
              <div className="flex w-full max-w-sm gap-2">
                <input
                  type="number"
                  min={17}
                  step={1}
                  value={convertCp}
                  onChange={(event) => setConvertCp(event.target.value)}
                  placeholder="CP à convertir"
                  className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none placeholder:text-white/25"
                />
                <button
                  type="button"
                  onClick={() => void handleConvert()}
                  disabled={converting || walletRate <= 0 || (profile?.jetons_cp ?? 0) < 17}
                  className="cpn-btn cpn-btn--primary"
                >
                  {converting ? <Loader2 size={14} className="animate-spin" /> : <Coins size={14} />} Convertir
                </button>
              </div>
            </div>
            {walletRate <= 0 ? <p className="cpn-small mt-2 text-amber-200">Taux indisponible : conversion suspendue.</p> : null}
          </div>
        </div>
      )}

      {view === 'menu' && (
        <section className="cpn-card cpn-card__pad">
          <SectionHeading kicker="Journal" title="Derniers mouvements HTG" />
          <div className="mt-4 space-y-2">
            {walletHistory.length === 0 ? (
              <p className="cpn-small">Aucun mouvement pour le moment.</p>
            ) : walletHistory.slice(0, 8).map((entry) => (
              <div key={entry.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white/80">{entry.source.replaceAll('_', ' ')}</p>
                  <p className="cpn-small">{new Date(entry.created_at).toLocaleDateString('fr-FR')}</p>
                </div>
                <p className={`text-sm font-black tabular-nums ${entry.delta_htg >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {entry.delta_htg >= 0 ? '+' : ''}{entry.delta_htg.toFixed(2)} HTG
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {view !== 'menu' && !method && (
        <section className="cpn-card cpn-card__pad">
          <SectionHeading
            kicker="Mode de paiement"
            title="Choisissez votre opérateur"
            action={
              <button type="button" onClick={() => setView('menu')} className="cpn-btn cpn-btn--sm">
                Retour
              </button>
            }
          />
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {FINANCE_PAYMENT_METHODS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className="cpn-card flex items-center justify-between px-4 py-4 text-left transition hover:border-[var(--cpn-accent)]/40"
              >
                <span className={`text-base font-black ${m === 'MonCash' ? 'text-rose-300' : 'text-emerald-300'}`}>{m}</span>
                <span className="grid size-9 place-items-center rounded-xl bg-white/5 text-white/50"><Smartphone size={17} /></span>
              </button>
            ))}
          </div>
        </section>
      )}

      {view === 'deposit' && method && (
        <form onSubmit={handleDeposit} className="cpn-card cpn-card__pad space-y-5" data-accent="emerald">
          <SectionHeading
            kicker={`Dépôt via ${method}`}
            title="Preuve de paiement"
            action={
              <button type="button" onClick={() => setMethod(null)} className="cpn-btn cpn-btn--sm">
                Changer
              </button>
            }
          />
          <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
            <p className="cpn-kicker">Numéro récepteur</p>
            <button
              type="button"
              onClick={() => copyToClipboard(adminNumbers[method])}
              className="mt-2 flex w-full items-center justify-between rounded-xl border border-emerald-300/20 bg-emerald-300/8 px-4 py-3 text-left"
            >
              <span className="text-base font-bold tracking-wider text-white">{adminNumbers[method]}</span>
              {copied ? <CheckCircle2 size={18} className="text-emerald-300" /> : <Copy size={18} className="text-white/40" />}
            </button>
            <p className="cpn-small mt-2">Envoyez le montant exact, puis importez la capture du reçu.</p>
          </div>

          <div>
            <label htmlFor="deposit-amount" className="cpn-kicker">Montant (HTG)</label>
            <input
              id="deposit-amount"
              type="number"
              min={MIN_DEPOSIT_AMOUNT}
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="cpn-input mt-2"
              placeholder="Ex : 50"
            />
          </div>

          <label className="flex cursor-pointer flex-col items-center rounded-2xl border border-dashed border-white/15 bg-black/20 p-6 text-center transition hover:border-emerald-300/40">
            <Upload size={24} className="mb-2 text-emerald-300" />
            <span className="text-[11px] font-bold text-white/65">
              {file ? file.name : 'Importer le reçu (JPG, PNG, WEBP · max. 5 Mo)'}
            </span>
            <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" onChange={handleFileChange} className="hidden" />
          </label>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => setMethod(null)} className="cpn-btn cpn-btn--ghost flex-1">Annuler</button>
            <button type="submit" disabled={issubmitting} className="cpn-btn cpn-btn--gold flex-1">
              {issubmitting ? <Loader2 className="animate-spin" size={16} /> : 'Envoyer la demande'}
            </button>
          </div>
        </form>
      )}

      {view === 'withdrawal' && method && (
        <form onSubmit={handleWithdrawal} className="cpn-card cpn-card__pad space-y-5" data-accent="gold">
          <SectionHeading
            kicker={`Retrait via ${method}`}
            title="Informations de réception"
            action={
              <button type="button" onClick={() => setMethod(null)} className="cpn-btn cpn-btn--sm">
                Changer
              </button>
            }
          />
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="withdraw-amount" className="cpn-kicker">Montant (HTG)</label>
              <button type="button" onClick={() => setAmount(availableBalance.toString())} className="text-[10px] font-bold text-amber-200 underline">
                Tout retirer
              </button>
            </div>
            <input
              id="withdraw-amount"
              type="number"
              min={MIN_WITHDRAWAL_AMOUNT}
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="cpn-input mt-2"
              placeholder="Ex : 150"
            />
            <p className="cpn-small mt-1">Minimum {MIN_WITHDRAWAL_AMOUNT} HTG. Le montant est bloqué jusqu’à validation.</p>
          </div>

          <div>
            <label htmlFor="withdraw-phone" className="cpn-kicker">Numéro récepteur</label>
            <div className="relative mt-2 flex items-center">
              <Smartphone className="absolute left-4 text-white/35" size={18} />
              <span className="absolute left-11 text-sm font-bold text-white/45">+509</span>
              <input
                id="withdraw-phone"
                type="tel"
                inputMode="numeric"
                maxLength={8}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 8))}
                className="cpn-input pl-24"
                placeholder="0000 0000"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => setMethod(null)} className="cpn-btn cpn-btn--ghost flex-1">Annuler</button>
            <button type="submit" disabled={issubmitting} className="cpn-btn cpn-btn--gold flex-1">
              {issubmitting ? <Loader2 className="animate-spin" size={16} /> : 'Demander le retrait'}
            </button>
          </div>
        </form>
      )}

      <section className="cpn-card cpn-card__pad">
        <SectionHeading kicker="Sécurité" title="Comment ça marche" />
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            { icon: <Upload size={18} />, title: '1. Vous envoyez', text: 'Montant, opérateur et preuve de paiement.' },
            { icon: <ShieldCheck size={18} />, title: '2. Nous vérifions', text: 'La direction contrôle la transaction côté serveur.' },
            { icon: <CheckCircle2 size={18} />, title: '3. Le solde bouge', text: 'Crédit ou retrait journalisé, historique conservé.' },
          ].map((step) => (
            <div key={step.title} className="rounded-2xl border border-white/8 bg-white/3 p-4">
              <span className="grid size-9 place-items-center rounded-xl bg-[var(--cpn-accent)]/10 text-[var(--cpn-accent)]">{step.icon}</span>
              <p className="mt-3 text-xs font-bold">{step.title}</p>
              <p className="cpn-small mt-1">{step.text}</p>
            </div>
          ))}
        </div>
      </section>

      <p className="text-center text-[10px] text-white/30">
        Les demandes sont traitées manuellement. Aucun solde n’est modifié sans validation serveur.
      </p>
    </div>
  );
}
