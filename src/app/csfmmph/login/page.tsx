import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/csfmmph/AuthShell';
import { LoginForm } from '@/components/csfmmph/AuthForms';

export const metadata: Metadata = { title: 'Connexion', robots: { index: false, follow: false, nocache: true } };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; inscrit?: string }>;
}) {
  const { error, next, inscrit } = await searchParams;
  const redirectTo = next && next.startsWith('/csfmmph/') ? next : undefined;

  const initialError = error === 'confirmation'
    ? 'Le lien de confirmation est invalide ou expiré. Reconnectez-vous ou demandez un nouvel email.'
    : error === 'session'
      ? 'Votre session a expiré. Connectez-vous de nouveau pour continuer.'
      : undefined;

  const notice = inscrit === '1'
    ? 'Votre compte CSFMMPH est créé. Confirmez votre email si nécessaire, puis connectez-vous.'
    : undefined;

  return (
    <AuthShell
      aside={{
        kicker: 'Espace membre',
        title: 'Retour au terrain.',
        lead: 'Votre profil, votre palmarès et votre histoire vous attendent. Connectez-vous avec votre compte CSFMMPH.',
        quote: '« Chaque player a une histoire. La vôtre continue ici. »',
        bullets: [
          'Profil permanent et identifiant communautaire',
          'Palmarès, trophées et statistiques personnelles',
          'Notifications de matchs et de résultats',
        ],
      }}
      card={{
        kicker: 'Connexion',
        title: 'Ouvrir mon espace',
        subtitle: 'Compte indépendant de ChifPam.',
      }}
      footer={
        <p className="csf-small csf-muted">
          Pas encore de profil ? <Link href="/csfmmph/register" className="csf-gold">Créer un compte</Link>
        </p>
      }
    >
      <LoginForm initialError={initialError} next={redirectTo} notice={notice} />
    </AuthShell>
  );
}
