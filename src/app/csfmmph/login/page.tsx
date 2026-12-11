import type { Metadata } from 'next';
import Link from 'next/link';
import { CsfEmblem } from '@/components/csfmmph/CsfEmblem';
import { LoginForm } from '@/components/csfmmph/AuthForms';

export const metadata: Metadata = { title: 'Connexion', robots: { index: false, follow: false, nocache: true } };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const redirectTo = next && next.startsWith('/csfmmph/') ? next : undefined;
  const initialError = error === 'confirmation'
    ? 'Le lien de confirmation est invalide ou expiré. Reconnectez-vous ou demandez un nouvel email.'
    : undefined;

  return (
    <section className="csf-auth-shell" data-csf-tour="auth-form">
      <aside className="csf-auth-aside">
        <div className="csf-auth-aside__seal" aria-hidden>
          <CsfEmblem size={96} />
        </div>
        <div className="csf-kicker">Espace membre</div>
        <h1 className="csf-h1">Retour au terrain.</h1>
        <p className="csf-lead">
          Votre profil, votre palmarès et votre histoire vous attendent. Connectez-vous avec votre
          compte CSFMMPH.
        </p>
        <blockquote className="csf-auth-quote">
          « Chaque player a une histoire. La vôtre continue ici. »
        </blockquote>
        <ul className="csf-auth-list">
          <li>Profil permanent et identifiant communautaire</li>
          <li>Palmarès, trophées et statistiques personnelles</li>
          <li>Notifications de matchs et de résultats</li>
        </ul>
      </aside>

      <div className="csf-auth-card">
        <div className="csf-auth-card__head">
          <div className="csf-kicker">Connexion</div>
          <h2 className="csf-h2">Ouvrir mon espace</h2>
          <p className="csf-small csf-muted">Compte indépendant de ChifPam.</p>
        </div>
        <LoginForm initialError={initialError} next={redirectTo} />
        <p className="csf-small csf-muted csf-auth-card__foot">
          Pas encore de profil ? <Link href="/csfmmph/register" className="csf-gold">Créer un compte</Link>
        </p>
      </div>
    </section>
  );
}
