import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/csfmmph/AuthShell';
import { ResetPasswordForm } from '@/components/csfmmph/AuthForms';
import { getCsfSession } from '@/server/csfmmph/session';

export const metadata: Metadata = {
  title: 'Nouveau mot de passe',
  robots: { index: false, follow: false, nocache: true },
};

export default async function NewPasswordPage() {
  const session = await getCsfSession();
  if (!session) redirect('/csfmmph/login?error=session');

  return (
    <AuthShell
      aside={{
        kicker: 'Accès au compte',
        title: 'Un nouveau départ.',
        lead: 'Choisissez un mot de passe solide. Il remplacera immédiatement l’ancien sur tous vos appareils.',
        quote: '« La sécurité du compte protège tout le palmarès. »',
        bullets: [
          '8 caractères minimum',
          'Mélangez majuscules, chiffres et symboles',
          'Déconnexion des autres sessions recommandée',
        ],
      }}
      card={{
        kicker: 'Réinitialisation',
        title: 'Choisir un mot de passe',
        subtitle: session.email ?? undefined,
      }}
      footer={
        <p className="csf-small csf-muted">
          <Link href="/csfmmph/dashboard" className="csf-gold">Retour à mon espace</Link>
        </p>
      }
    >
      <ResetPasswordForm />
    </AuthShell>
  );
}
