'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';
import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  IdCard,
  Loader2,
  Lock,
  Mail,
  User,
} from 'lucide-react';

type ApiResult = { ok: boolean; message?: string; needsConfirmation?: boolean };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function scorePassword(value: string) {
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;
  return Math.min(score, 4);
}

const STRENGTH_LABELS = ['Trop court', 'Faible', 'Moyen', 'Solide', 'Excellent'];

function StrengthMeter({ value }: { value: string }) {
  if (!value) return null;
  const score = scorePassword(value);
  return (
    <div className="csf-strength" data-score={score}>
      <div className="csf-strength__bars" aria-hidden>
        {[1, 2, 3, 4].map((step) => (
          <span key={step} className={`csf-strength__bar${score >= step ? ' is-on' : ''}`} />
        ))}
      </div>
      <span className="csf-strength__label">Robustesse : {STRENGTH_LABELS[score]}</span>
    </div>
  );
}

function PasswordField({
  id,
  name,
  label,
  value,
  onChange,
  autoComplete,
  hint,
  placeholder,
  autoFocus,
  describedBy,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  hint?: React.ReactNode;
  placeholder?: string;
  autoFocus?: boolean;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  return (
    <div className="csf-field">
      <label className="csf-label" htmlFor={id}>{label}</label>
      <div className="csf-input-wrap">
        <span className="csf-input-wrap__icon" aria-hidden><Lock size={16} /></span>
        <input
          className="csf-input csf-input--icon csf-input--trailing"
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyUp={(event) => setCapsLock(event.getModifierState?.('CapsLock') ?? false)}
          onKeyDown={(event) => setCapsLock(event.getModifierState?.('CapsLock') ?? false)}
          onBlur={() => setCapsLock(false)}
          required
          minLength={8}
          maxLength={72}
          autoComplete={autoComplete}
          placeholder={placeholder}
          autoFocus={autoFocus}
          spellCheck={false}
          autoCapitalize="none"
          aria-describedby={describedBy}
        />
        <button
          type="button"
          className="csf-password-toggle"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
          aria-pressed={visible}
          title={visible ? 'Masquer' : 'Afficher'}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
      {capsLock ? (
        <span className="csf-hint csf-hint--warn" role="status">Verrouillage majuscules activé.</span>
      ) : null}
      {hint ? <span className="csf-hint" id={describedBy}>{hint}</span> : null}
    </div>
  );
}

function SubmitButton({ pending, label, pendingLabel }: { pending: boolean; label: string; pendingLabel: string }) {
  return (
    <button className="csf-btn csf-btn--gold csf-btn--block" type="submit" disabled={pending}>
      {pending ? <Loader2 className="csf-spin" size={17} aria-hidden /> : null}
      <span>{pending ? pendingLabel : label}</span>
      {pending ? null : <ArrowRight size={17} aria-hidden />}
    </button>
  );
}

export function RegisterForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ email: string; needsConfirmation: boolean } | null>(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');

  const mismatch = confirmation.length > 0 && confirmation !== password;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmation) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '');
    try {
      const response = await fetch('/api/csfmmph/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nickname: form.get('nickname'),
          fullName: form.get('fullName'),
          email,
          password,
        }),
      });
      const data = (await response.json()) as ApiResult;
      if (!response.ok || !data.ok) {
        setError(data.message ?? 'Inscription impossible.');
        return;
      }
      setDone({ email, needsConfirmation: Boolean(data.needsConfirmation) });
      if (!data.needsConfirmation) {
        router.push('/csfmmph/login?inscrit=1');
      }
    } catch {
      setError('Connexion au serveur impossible.');
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="csf-auth-done">
        <span className="csf-auth-done__icon" aria-hidden><Check size={22} /></span>
        <h3 className="csf-h3">Compte créé</h3>
        {done.needsConfirmation ? (
          <p className="csf-small csf-muted">
            Un email de confirmation vient d’être envoyé à <strong>{done.email}</strong>. Ouvrez-le pour
            activer votre compte, puis connectez-vous. Votre profil de player est déjà enregistré.
          </p>
        ) : (
          <p className="csf-small csf-muted">Votre profil de player est actif. Vous pouvez vous connecter.</p>
        )}
        <Link className="csf-btn csf-btn--gold csf-btn--block" href="/csfmmph/login">
          Aller à la connexion <ArrowRight size={17} aria-hidden />
        </Link>
      </div>
    );
  }

  return (
    <form className="csf-form" onSubmit={onSubmit}>
      {error ? (
        <div className="csf-alert csf-alert--error" role="alert">
          <AlertCircle size={16} aria-hidden /> <span>{error}</span>
        </div>
      ) : null}
      <div className="csf-field">
        <label className="csf-label" htmlFor="nickname">Pseudonyme FC Mobile</label>
        <div className="csf-input-wrap">
          <span className="csf-input-wrap__icon" aria-hidden><User size={16} /></span>
          <input
            className="csf-input csf-input--icon"
            id="nickname"
            name="nickname"
            required
            minLength={3}
            maxLength={24}
            placeholder="HUIKLOM"
            autoComplete="nickname"
            autoFocus
            spellCheck={false}
            autoCapitalize="none"
          />
        </div>
        <span className="csf-hint">Unique dans la communauté. Il devient votre identité permanente.</span>
      </div>
      <div className="csf-field">
        <label className="csf-label" htmlFor="fullName">
          Nom complet <span className="csf-label__opt">facultatif</span>
        </label>
        <div className="csf-input-wrap">
          <span className="csf-input-wrap__icon" aria-hidden><IdCard size={16} /></span>
          <input
            className="csf-input csf-input--icon"
            id="fullName"
            name="fullName"
            maxLength={80}
            autoComplete="name"
            placeholder="Prénom et nom"
          />
        </div>
      </div>
      <div className="csf-field">
        <label className="csf-label" htmlFor="email">Adresse email</label>
        <div className="csf-input-wrap">
          <span className="csf-input-wrap__icon" aria-hidden><Mail size={16} /></span>
          <input
            className="csf-input csf-input--icon"
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="vous@exemple.com"
            inputMode="email"
            spellCheck={false}
            autoCapitalize="none"
          />
        </div>
        <span className="csf-hint">Sert à confirmer le compte et à récupérer l’accès.</span>
      </div>
      <PasswordField
        id="password"
        name="password"
        label="Mot de passe"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        placeholder="8 caractères minimum"
        hint="8 à 72 caractères. Mélangez majuscules, chiffres et symboles."
        describedBy="password-hint"
      />
      <StrengthMeter value={password} />
      <PasswordField
        id="passwordConfirm"
        name="passwordConfirm"
        label="Confirmer le mot de passe"
        value={confirmation}
        onChange={setConfirmation}
        autoComplete="new-password"
        placeholder="Répétez le mot de passe"
        hint={
          confirmation.length > 0 ? (
            mismatch ? (
              <span className="csf-hint--warn">Les mots de passe ne correspondent pas.</span>
            ) : (
              <span className="csf-hint--ok">Les mots de passe correspondent.</span>
            )
          ) : undefined
        }
      />
      <SubmitButton pending={pending} label="Créer mon compte CSFMMPH" pendingLabel="Création…" />
      <p className="csf-hint">
        Compte indépendant de ChifPam. Aucun compte ChifPam n’est nécessaire.
      </p>
    </form>
  );
}

export function LoginForm({ initialError, next, notice }: { initialError?: string; next?: string; notice?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [password, setPassword] = useState('');

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/csfmmph/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.get('email'), password }),
      });
      const data = (await response.json()) as ApiResult;
      if (!response.ok || !data.ok) {
        setError(data.message ?? 'Connexion impossible.');
        return;
      }
      router.push(next && next.startsWith('/csfmmph/') ? next : '/csfmmph/dashboard');
      router.refresh();
    } catch {
      setError('Connexion au serveur impossible.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="csf-form" onSubmit={onSubmit}>
      {notice ? (
        <div className="csf-alert csf-alert--success" role="status">
          <Check size={16} aria-hidden /> <span>{notice}</span>
        </div>
      ) : null}
      {error ? (
        <div className="csf-alert csf-alert--error" role="alert">
          <AlertCircle size={16} aria-hidden /> <span>{error}</span>
        </div>
      ) : null}
      <div className="csf-field">
        <label className="csf-label" htmlFor="email">Adresse email</label>
        <div className="csf-input-wrap">
          <span className="csf-input-wrap__icon" aria-hidden><Mail size={16} /></span>
          <input
            className="csf-input csf-input--icon"
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="vous@exemple.com"
            inputMode="email"
            spellCheck={false}
            autoCapitalize="none"
            autoFocus
          />
        </div>
      </div>
      <PasswordField
        id="password"
        name="password"
        label="Mot de passe"
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
        placeholder="Votre mot de passe"
      />
      <div className="csf-auth-row">
        <Link className="csf-link-quiet" href="/csfmmph/mot-de-passe">Mot de passe oublié ?</Link>
      </div>
      <SubmitButton pending={pending} label="Se connecter" pendingLabel="Connexion…" />
    </form>
  );
}

export function ResetRequestForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim().toLowerCase();
    if (!EMAIL.test(email)) {
      setError('Adresse email invalide.');
      setPending(false);
      return;
    }
    try {
      // createBrowserClient conserve le vérificateur PKCE en cookie : le callback
      // serveur peut ainsi échanger le code du lien reçu par email.
      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
      );
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/csfmmph/auth/callback?next=/csfmmph/mot-de-passe/nouveau`,
      });
      if (resetError && resetError.status === 429) {
        setError('Trop de demandes. Réessayez dans quelques minutes.');
        return;
      }
      setSent(true);
    } catch {
      setError('Connexion au serveur impossible.');
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div className="csf-auth-done">
        <span className="csf-auth-done__icon" aria-hidden><Mail size={22} /></span>
        <h3 className="csf-h3">Demande envoyée</h3>
        <p className="csf-small csf-muted">
          Si cette adresse correspond à un compte CSFMMPH, un email de réinitialisation vient d’être
          envoyé. Le lien est valable une heure.
        </p>
        <Link className="csf-btn csf-btn--ghost csf-btn--block" href="/csfmmph/login">
          Retour à la connexion
        </Link>
      </div>
    );
  }

  return (
    <form className="csf-form" onSubmit={onSubmit}>
      {error ? (
        <div className="csf-alert csf-alert--error" role="alert">
          <AlertCircle size={16} aria-hidden /> <span>{error}</span>
        </div>
      ) : null}
      <div className="csf-field">
        <label className="csf-label" htmlFor="email">Adresse email du compte</label>
        <div className="csf-input-wrap">
          <span className="csf-input-wrap__icon" aria-hidden><Mail size={16} /></span>
          <input
            className="csf-input csf-input--icon"
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="vous@exemple.com"
            inputMode="email"
            spellCheck={false}
            autoCapitalize="none"
            autoFocus
          />
        </div>
      </div>
      <SubmitButton pending={pending} label="Recevoir le lien" pendingLabel="Envoi…" />
    </form>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');

  const mismatch = confirmation.length > 0 && confirmation !== password;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmation) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch('/api/csfmmph/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await response.json()) as ApiResult;
      if (!response.ok || !data.ok) {
        setError(data.message ?? 'Modification impossible.');
        return;
      }
      router.push('/csfmmph/dashboard');
      router.refresh();
    } catch {
      setError('Connexion au serveur impossible.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="csf-form" onSubmit={onSubmit}>
      {error ? (
        <div className="csf-alert csf-alert--error" role="alert">
          <AlertCircle size={16} aria-hidden /> <span>{error}</span>
        </div>
      ) : null}
      <PasswordField
        id="password"
        name="password"
        label="Nouveau mot de passe"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        placeholder="8 caractères minimum"
        autoFocus
      />
      <StrengthMeter value={password} />
      <PasswordField
        id="passwordConfirm"
        name="passwordConfirm"
        label="Confirmer le nouveau mot de passe"
        value={confirmation}
        onChange={setConfirmation}
        autoComplete="new-password"
        placeholder="Répétez le mot de passe"
        hint={
          confirmation.length > 0 ? (
            mismatch ? (
              <span className="csf-hint--warn">Les mots de passe ne correspondent pas.</span>
            ) : (
              <span className="csf-hint--ok">Les mots de passe correspondent.</span>
            )
          ) : undefined
        }
      />
      <SubmitButton pending={pending} label="Enregistrer le mot de passe" pendingLabel="Enregistrement…" />
    </form>
  );
}
