import type { Metadata } from 'next';
import Link from 'next/link';
import { LoginForm } from '@/components/csfmmph/AuthForms';

export const metadata: Metadata = { title: 'Connexion' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const initialError = error === 'confirmation'
    ? 'Le lien de confirmation est invalide ou expiré. Reconnectez-vous ou demandez un nouvel email.'
    : undefined;

  return (
    <section className="csf-hero csf-hero--compact" style={{ maxWidth: 620, width: '100%', margin: '0 auto' }}>
      <div>
        <div className="csf-kicker">Espace membre</div>
        <h1 className="csf-h1">Retour au terrain.</h1>
        <p className="csf-lead">Connectez-vous avec votre compte CSFMMPH.</p>
      </div>
      <LoginForm initialError={initialError} />
      <p className="csf-small csf-muted">
        Pas encore de profil ? <Link href="/csfmmph/register" className="csf-gold">Créer un compte</Link>
      </p>
    </section>
  );
}
