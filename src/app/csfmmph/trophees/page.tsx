import type { Metadata } from "next";
import Link from "next/link";
import "../csfmmph.css";

export const metadata: Metadata = {
  title: { absolute: "Trophées — CSFMMPH" },
  description: "Bibliothèque des trophées et galerie des champions de la CSFMMPH.",
  alternates: { canonical: "/csfmmph/trophees" },
};

/** Page publique « Trophées » (coquille ; données Supabase à brancher aux Phases 7-10). */
export default function TropheesPage() {
  return (
    <div className="csf">
      <header className="csf__bar">
        <Link href="/csfmmph" className="csf__brand"><span>CSF<b>MMPH</b></span></Link>
        <nav className="csf__nav" aria-label="Sections">
          <Link href="/csfmmph">Accueil</Link>
          <Link href="/csfmmph/championnats">Championnats</Link>
          <Link href="/csfmmph/joueurs">Joueurs</Link>
          <Link href="/csfmmph/classements">Classements</Link>
          <Link href="/csfmmph/trophees">Trophées</Link>
          <Link href="/csfmmph/archives">Archives</Link>
        </nav>
      </header>
      <main className="csf__main">
        <section className="csf__hero">
          <span className="csf__kicker">Trophées</span>
          <h1>Trophées</h1>
          <p>Bibliothèque des trophées et galerie des champions de la CSFMMPH. Le contenu officiel sera publié dès la mise en service de la base de données partagée de la communauté.</p>
        </section>
        <section className="csf__notice">
          <h2>Statut</h2>
          <p>Page structurelle — aucune donnée n&apos;est affichée tant que sa source officielle n&apos;est pas confirmée.</p>
        </section>
      </main>
      <footer className="csf__footer">
        <span>© {new Date().getFullYear()} CSFMMPH</span>
        <nav aria-label="Navigation"><Link href="/csfmmph">Retour CSFMMPH</Link><Link href="/">ChifPam</Link></nav>
      </footer>
    </div>
  );
}
