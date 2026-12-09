import type { Metadata } from "next";
import Link from "next/link";
import "../csfmmph.css";

export const metadata: Metadata = {
  title: { absolute: "Administration — CSFMMPH" },
  description: "Espace administratif réservé aux administrateurs autorisés de la CSFMMPH.",
  robots: { index: false, follow: false },
};

/**
 * Portail d'administration CSFMMPH.
 * Cette page est une simple porte d'entrée : AUCUNE donnée ni action administrative
 * n'est exposée côté client. Chaque route /api/csfmmph/* et chaque Server Action
 * vérifiera la session Supabase ET le rôle (principal | conseil | championnat)
 * côté serveur avant toute opération (Phase 5).
 */
export default function CsfmmphAdminPage() {
  return (
    <div className="csf">
      <header className="csf__bar">
        <Link href="/csfmmph" className="csf__brand"><span>CSF<b>MMPH</b></span></Link>
        <nav className="csf__nav" aria-label="Navigation">
          <Link href="/csfmmph">Espace public</Link>
          <Link href="/connexion">Connexion</Link>
        </nav>
      </header>
      <main className="csf__main">
        <section className="csf__hero">
          <span className="csf__kicker">Accès restreint</span>
          <h1>Administration CSFMMPH</h1>
          <p>
            L&apos;espace administratif est réservé aux administrateurs explicitement autorisés par la direction :
            ADM principaux, ADM du conseil et ADM de championnat. Les permissions sont vérifiées côté serveur,
            à chaque opération — jamais depuis le navigateur.
          </p>
          <div className="csf__hero-actions">
            <Link href="/connexion" className="csf__btn csf__btn--gold">Se connecter avec mon compte ChifPam</Link>
            <Link href="/csfmmph" className="csf__btn csf__btn--ghost">← Retour à l&apos;espace public</Link>
          </div>
        </section>
        <section className="csf__notice">
          <h2>Pourquoi cette page est vide&nbsp;?</h2>
          <p>
            Le tableau de bord, la gestion des championnats, des formats, des joueurs, des résultats,
            des trophées et le journal d&apos;audit seront activés après validation du modèle de données
            et du système de permissions à trois niveaux (Phases 2 et 5 du plan d&apos;intégration).
            Aucune fonctionnalité n&apos;est accessible avant cette vérification serveur.
          </p>
        </section>
      </main>
      <footer className="csf__footer">
        <span>© {new Date().getFullYear()} CSFMMPH</span>
        <nav aria-label="Navigation"><Link href="/csfmmph">Retour CSFMMPH</Link><Link href="/">ChifPam</Link></nav>
      </footer>
    </div>
  );
}
