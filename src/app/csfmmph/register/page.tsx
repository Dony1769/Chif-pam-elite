import type { Metadata } from 'next';
import Link from 'next/link';
import { CsfEmblem } from '@/components/csfmmph/CsfEmblem';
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
    <section className="csf-auth-shell" data-csf-tour="auth-form">
      <aside className="csf-auth-aside">
        <div className="csf-auth-aside__seal" aria-hidden>
          <CsfEmblem size={96} />
        </div>
        <div className="csf-kicker">Rejoindre la communauté</div>
        <h1 className="csf-h1">Votre histoire commence ici.</h1>
        <p className="csf-lead">
          Un compte CSFMMPH indépendant de ChifPam. Votre pseudonyme devient votre identité
          permanente et vous suivra dans chaque championnat.
        </p>
        <blockquote className="csf-auth-quote">
          « Le premier titre n’a pas encore de nom. Le vôtre peut entrer dans l’histoire. »
        </blockquote>
        <ul className="csf-auth-list">
          <li>Inscription gratuite et indépendante</li>
          <li>Un seul profil pour toutes les compétitions</li>
          <li>Chaque participation conserve son propre logo</li>
        </ul>
      </aside>

      <div className="csf-auth-card">
        <div className="csf-auth-card__head">
          <div className="csf-kicker">Inscription</div>
          <h2 className="csf-h2">Créer mon profil de player</h2>
          <p className="csf-small csf-muted">Aucun compte ChifPam n’est nécessaire.</p>
        </div>
        {inviter ? (
          <div className="csf-alert csf-alert--success" role="status">
            Invitation de <strong>{inviter.nickname}</strong> · {inviter.community_code}
          </div>
        ) : null}
        <RegisterForm />
        <p className="csf-small csf-muted csf-auth-card__foot">
          Déjà membre ? <Link href="/csfmmph/login" className="csf-gold">Se connecter</Link>
        </p>
      </div>
    </section>
  );
}
