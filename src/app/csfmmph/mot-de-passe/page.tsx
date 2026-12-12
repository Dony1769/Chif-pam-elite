import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/csfmmph/AuthShell';
import { ResetRequestForm } from '@/components/csfmmph/AuthForms';

export const metadata: Metadata = {
  title: 'Mot de passe oublié',
  robots: { index: false, follow: false, nocache: true },
};

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      aside={{
        kicker: 'Accès au compte',
        title: 'Retrouver votre place.',
        lead: 'Indiquez l’adresse email de votre compte CSFMMPH. Vous recevrez un lien sécurisé pour choisir un nouveau mot de passe.',
        quote: '« Un contretemps n’efface pas un palmarès. »',
        bullets: [
          'Lien valable une heure',
          'Votre profil et votre historique sont conservés',
          'Aucun impact sur vos participations en cours',
        ],
      }}
      card={{
        kicker: 'Réinitialisation',
        title: 'Recevoir un lien',
        subtitle: 'Un email avec un lien de réinitialisation vous sera envoyé.',
      }}
      footer={
        <p className="csf-small csf-muted">
          <Link href="/csfmmph/login" className="csf-gold">Retour à la connexion</Link>
        </p>
      }
    >
      <ResetRequestForm />
    </AuthShell>
  );
}
