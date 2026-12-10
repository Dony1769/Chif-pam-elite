import type { Metadata } from 'next';
import Link from 'next/link';
import { RegisterForm } from '@/components/csfmmph/AuthForms';

export const metadata: Metadata = { title: 'Créer un compte' };

export default function RegisterPage() {
  return (
    <section className="csf-hero csf-hero--compact" style={{ maxWidth: 680, width: '100%', margin: '0 auto' }}>
      <div>
        <div className="csf-kicker">Rejoindre la communauté</div>
        <h1 className="csf-h1">Votre histoire commence ici.</h1>
        <p className="csf-lead">
          Un compte CSFMMPH indépendant de ChifPam. Votre pseudonyme devient votre identité
          permanente et vous suivra dans chaque championnat.
        </p>
      </div>
      <RegisterForm />
      <p className="csf-small csf-muted">
        Déjà membre ? <Link href="/csfmmph/login" className="csf-gold">Se connecter</Link>
      </p>
    </section>
  );
}
