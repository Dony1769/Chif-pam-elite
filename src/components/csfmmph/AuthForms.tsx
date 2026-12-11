'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

type ApiResult = { ok: boolean; message?: string; needsConfirmation?: boolean };

export function RegisterForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/csfmmph/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nickname: form.get('nickname'),
          fullName: form.get('fullName'),
          email: form.get('email'),
          password: form.get('password'),
        }),
      });
      const data = (await response.json()) as ApiResult;
      if (!response.ok || !data.ok) {
        setError(data.message ?? 'Inscription impossible.');
        return;
      }
      setDone(true);
      if (!data.needsConfirmation) {
        router.push('/csfmmph/login');
      }
    } catch {
      setError('Connexion au serveur impossible.');
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="csf-alert csf-alert--success">
        Votre compte CSFMMPH est créé. Vérifiez votre boîte email pour confirmer votre adresse,
        puis connectez-vous. Votre profil de player est déjà enregistré.
      </div>
    );
  }

  return (
    <form className="csf-form" onSubmit={onSubmit}>
      {error ? <div className="csf-alert csf-alert--error" role="alert">{error}</div> : null}
      <div className="csf-field">
        <label className="csf-label" htmlFor="nickname">Pseudonyme FC Mobile</label>
        <input className="csf-input" id="nickname" name="nickname" required minLength={3} maxLength={24}
          placeholder="HUIKLOM" autoComplete="nickname" />
        <span className="csf-hint">Unique dans la communauté. Il devient votre identité permanente.</span>
      </div>
      <div className="csf-field">
        <label className="csf-label" htmlFor="fullName">Nom complet (facultatif)</label>
        <input className="csf-input" id="fullName" name="fullName" maxLength={80} autoComplete="name" />
      </div>
      <div className="csf-field">
        <label className="csf-label" htmlFor="email">Adresse email</label>
        <input className="csf-input" id="email" name="email" type="email" required autoComplete="email" />
      </div>
      <div className="csf-field">
        <label className="csf-label" htmlFor="password">Mot de passe</label>
        <input className="csf-input" id="password" name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" />
        <span className="csf-hint">8 à 72 caractères.</span>
      </div>
      <button className="csf-btn csf-btn--gold" type="submit" disabled={pending}>
        {pending ? 'Création…' : 'Créer mon compte CSFMMPH'}
      </button>
      <p className="csf-hint">
        Compte indépendant de ChifPam. Aucun compte ChifPam n’est nécessaire.
      </p>
    </form>
  );
}

export function LoginForm({ initialError, next }: { initialError?: string; next?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/csfmmph/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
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
      {error ? <div className="csf-alert csf-alert--error" role="alert">{error}</div> : null}
      <div className="csf-field">
        <label className="csf-label" htmlFor="email">Adresse email</label>
        <input className="csf-input" id="email" name="email" type="email" required autoComplete="email" />
      </div>
      <div className="csf-field">
        <label className="csf-label" htmlFor="password">Mot de passe</label>
        <input className="csf-input" id="password" name="password" type="password" required autoComplete="current-password" />
      </div>
      <button className="csf-btn csf-btn--gold" type="submit" disabled={pending}>
        {pending ? 'Connexion…' : 'Se connecter'}
      </button>
    </form>
  );
}
