import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/csfmmph/AuthShell';
import { RegisterForm } from '@/components/csfmmph/AuthForms';
import { getMemberByCode } from '@/server/csfmmph/data';

export const metadata: Metadata = {
  title: 'Créer un compte',
  robots: { index: false, follow: false, nocache: true },
};

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const { ref } = await searchParams;
  const inviter = ref ? await getMemberByCode(ref) : null;

  return (
    <AuthShell
      aside={{
        kicker: 'Rejoindre la communauté',
        title: 'Votre histoire commence ici.',
        lead: 'Un compte CSFMMPH indépendant de ChifPam. Votre pseudonyme devient votre identité permanente et vous suivra dans chaque championnat.',
        quote: '« Le premier titre n’a pas encore de nom. Le vôtre peut entrer dans l’histoire. »',
        bullets: [
          'Inscription gratuite et indépendante',
          'Un seul profil pour toutes les compétitions',
          'Chaque participation conserve son propre logo',
        ],
      }}
      card={{
        kicker: 'Inscription',
        title: 'Créer mon profil de player',
        subtitle: 'Aucun compte ChifPam n’est nécessaire.',
      }}
      footer={
        <p className="csf-small csf-muted">
          Déjà membre ? <Link href="/csfmmph/login" className="csf-gold">Se connecter</Link>
        </p>
      }
    >
      {inviter ? (
        <div className="csf-alert csf-alert--success" role="status">
          Invitation de <strong>{inviter.nickname}</strong> · {inviter.community_code}
        </div>
      ) : null}
      <RegisterForm />
    </AuthShell>
  );
}
