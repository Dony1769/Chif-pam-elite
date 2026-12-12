import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { activePrincipalCount, isBootstrapEmail } from '@/server/csfmmph/bootstrap';
import { csfAdminClient } from '@/server/csfmmph/client';
import { getCsfSession } from '@/server/csfmmph/session';
import { claimBootstrapAction, provisionBootstrapAction } from './actions';
import { ActionForm } from '@/components/csfmmph/ActionForm';

export const metadata: Metadata = {
  title: 'Activation de la direction',
  robots: { index: false, follow: false, nocache: true },
};

export default async function BootstrapPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  const session = await getCsfSession();
  if (!session) redirect('/csfmmph/login');

  const admin = csfAdminClient();
  const principals = admin ? await activePrincipalCount(admin) : 0;
  const allowed = isBootstrapEmail(session.email);

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-kicker">Direction fondatrice</div>
        <h1 className="csf-h1">Activer la direction.</h1>
        <p className="csf-lead">
          Cette page est réservée aux deux comptes fondateurs. Elle permet d’activer le premier
          ADM principal, puis de provisionner le second. Elle se désactive automatiquement ensuite.
        </p>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      <section className="csf-section">
        <div className="csf-card">
          <div className="csf-card-head">
            <div>
              <div className="csf-kicker">Compte connecté</div>
              <h2 className="csf-card-title">{session.member.nickname}</h2>
              <p className="csf-small csf-muted">{session.email}</p>
            </div>
            <span className={`csf-badge ${principals > 0 ? 'csf-badge--ok' : ''}`}>
              {principals} ADM principal
            </span>
          </div>

          {!allowed ? (
            <p className="csf-card-text">
              Ce compte ne fait pas partie des deux comptes fondateurs autorisés. Utilisez l’un des
              deux comptes officiels pour poursuivre.
            </p>
          ) : principals === 0 ? (
            <ActionForm className="csf-form" action={claimBootstrapAction}>
              <p className="csf-card-text">
                Aucun ADM principal n’est encore actif. En confirmant, ce compte devient le premier
                ADM principal de la CSFMMPH. L’opération est unique et journalisée.
              </p>
              <button className="csf-btn csf-btn--gold" type="submit">
                Activer ce compte comme ADM principal
              </button>
            </ActionForm>
          ) : session.isPrincipal && principals < 2 ? (
            <ActionForm className="csf-form" action={provisionBootstrapAction}>
              <p className="csf-card-text">
                Provisionnez le second compte fondateur. Utilisez son adresse email et son
                pseudonyme officiel. Le compte recevra le rôle d’ADM principal et pourra se
                connecter avec le mot de passe choisi ici.
              </p>
              <div className="csf-field">
                <label className="csf-label" htmlFor="email">Email du second compte</label>
                <input className="csf-input" id="email" name="email" type="email" required autoComplete="off" />
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="nickname">Pseudonyme officiel</label>
                <input className="csf-input" id="nickname" name="nickname" required autoComplete="off" placeholder="IN_GOD_I_BELIEVE" />
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="fullName">Nom complet (facultatif)</label>
                <input className="csf-input" id="fullName" name="fullName" autoComplete="off" />
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="password">Mot de passe</label>
                <input className="csf-input" id="password" name="password" type="password" required minLength={8} maxLength={72} autoComplete="new-password" />
              </div>
              <button className="csf-btn csf-btn--gold" type="submit">Provisionner le second ADM principal</button>
            </ActionForm>
          ) : (
            <div className="csf-row">
              <p className="csf-card-text">La direction est déjà activée.</p>
              {session.isPrincipal ? (
                <Link href="/csfmmph/admin" className="csf-btn csf-btn--gold">Ouvrir l’administration</Link>
              ) : (
                <Link href="/csfmmph/dashboard" className="csf-btn csf-btn--ghost">Mon espace</Link>
              )}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
