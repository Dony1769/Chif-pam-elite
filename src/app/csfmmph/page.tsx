import type { Metadata } from "next";
import Link from "next/link";
import { CsfmmphEmblem } from "@/components/portal/CsfmmphEmblem";
import "./csfmmph.css";

export const metadata: Metadata = {
  title: { absolute: "CSFMMPH — Communauté Sakalakawèl de FC Mobile des Meilleurs Players d'Haïti" },
  description:
    "Plateforme officielle de la CSFMMPH : championnats permanents, saisons, classements, joueurs, trophées et archives historiques de la communauté FC Mobile d'Haïti.",
  alternates: { canonical: "/csfmmph" },
};

const NAV_SECTIONS = [
  { href: "/csfmmph/championnats", label: "Championnats", desc: "Ligues, coupes et compétitions permanentes de la communauté." },
  { href: "/csfmmph/joueurs", label: "Joueurs", desc: "Annuaire central des profils, statistiques et palmarès individuels." },
  { href: "/csfmmph/classements", label: "Classements", desc: "Classements officiels par championnat et par saison." },
  { href: "/csfmmph/trophees", label: "Trophées", desc: "Bibliothèque des trophées et galerie des champions." },
  { href: "/csfmmph/archives", label: "Archives", desc: "Historique complet des saisons et des résultats, conservé à vie." },
  { href: "/csfmmph/admin", label: "Administration", desc: "Espace réservé aux administrateurs autorisés (accès vérifié côté serveur)." },
] as const;

/**
 * Page d'accueil publique de la CSFMMPH.
 * Étape 3 du plan d'intégration : coquille d'identité visuelle + navigation.
 * Les données réelles (championnats, matchs, classements) seront branchées
 * sur Supabase après validation du modèle de données (Phase 2).
 */
export default function CsfmmphHomePage() {
  return (
    <div className="csf">
      <header className="csf__bar">
        <Link href="/csfmmph" className="csf__brand">
          <CsfmmphEmblem size={38} />
          <span>CSF<b>MMPH</b></span>
        </Link>
        <nav className="csf__nav" aria-label="Sections">
          <Link href="/csfmmph/championnats">Championnats</Link>
          <Link href="/csfmmph/joueurs">Joueurs</Link>
          <Link href="/csfmmph/classements">Classements</Link>
          <Link href="/csfmmph/trophees">Trophées</Link>
          <Link href="/csfmmph/archives">Archives</Link>
          <Link href="/csfmmph/admin" className="csf__nav-cta">Admin</Link>
        </nav>
      </header>

      <main className="csf__main">
        <section className="csf__hero">
          <span className="csf__kicker">Communauté Sakalakawèl · FC Mobile · Haïti</span>
          <h1>La fédération compétitive des meilleurs players d&apos;Haïti.</h1>
          <p>
            Championnats permanents, saisons successives, classements officiels, trophées et archives
            historiques : la CSFMMPH organise et préserve l&apos;histoire compétitive de sa communauté FC Mobile.
          </p>
          <div className="csf__hero-actions">
            <Link href="/csfmmph/championnats" className="csf__btn csf__btn--gold">Voir les championnats</Link>
            <Link href="/" className="csf__btn csf__btn--ghost">← Retour à ChifPam</Link>
          </div>
        </section>

        <section className="csf__grid" aria-label="Espaces de la plateforme">
          {NAV_SECTIONS.map(s => (
            <Link key={s.href} href={s.href} className="csf__card">
              <span className="csf__card-title">{s.label}</span>
              <span className="csf__card-desc">{s.desc}</span>
              <span className="csf__card-cta" aria-hidden="true">›</span>
            </Link>
          ))}
        </section>

        <section className="csf__notice">
          <h2>Espaces en construction</h2>
          <p>
            Cette plateforme est actuellement en cours d&apos;intégration dans ChifPam. Les données officielles
            (championnats, matchs, classements) seront publiées ici après la mise en place de la base de données
            partagée. Aucune statistique n&apos;est affichée tant que sa source n&apos;est pas confirmée.
          </p>
        </section>
      </main>

      <footer className="csf__footer">
        <span>© {new Date().getFullYear()} CSFMMPH — Communauté Sakalakawèl de FC Mobile des Meilleurs Players d&apos;Haïti</span>
        <nav aria-label="Navigation">
          <Link href="/">ChifPam</Link>
          <Link href="/fc-career">FC Career 27</Link>
          <Link href="/contact">Contact</Link>
        </nav>
      </footer>
    </div>
  );
}
