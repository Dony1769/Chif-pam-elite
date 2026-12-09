import type { Metadata } from "next";
import Link from "next/link";
import "../csfmmph.css";

export const metadata: Metadata = {
  title: { absolute: "Championnats — CSFMMPH" },
  description: "Championnats permanents de la CSFMMPH : Ligues, Champions League, Coupe Nationale et Supercoupe.",
  alternates: { canonical: "/csfmmph/championnats" },
};

const CHAMPIONSHIPS = [
  { name: "CSFMMPH Ligue 1", desc: "L'élite annuelle de la communauté." },
  { name: "CSFMMPH Ligue 2", desc: "La division d'accès à l'élite." },
  { name: "CSFMMPH Champions League", desc: "La compétition continentale interne." },
  { name: "CSFMMPH Coupe Nationale", desc: "À élimination directe, ouverte à tous les membres." },
  { name: "CSFMMPH Supercoupe", desc: "Le choc des champions de la saison." },
] as const;

/** Page publique liste des championnats (coquille ; données Supabase à brancher en Phase 6). */
export default function ChampionnatsPage() {
  return (
    <div className="csf">
      <header className="csf__bar">
        <Link href="/csfmmph" className="csf__brand"><span>CSF<b>MMPH</b></span></Link>
        <nav className="csf__nav" aria-label="Sections">
          <Link href="/csfmmph">Accueil</Link>
          <Link href="/csfmmph/joueurs">Joueurs</Link>
          <Link href="/csfmmph/classements">Classements</Link>
          <Link href="/csfmmph/trophees">Trophées</Link>
          <Link href="/csfmmph/archives">Archives</Link>
        </nav>
      </header>
      <main className="csf__main">
        <section className="csf__hero">
          <span className="csf__kicker">Compétitions</span>
          <h1>Championnats permanents</h1>
          <p>
            Chaque championnat conserve son identité et son historique à travers toutes ses saisons.
            Les inscriptions, calendriers et classements officiels seront publiés ici dès l&apos;ouverture
            de la base de données communautaire.
          </p>
        </section>
        <section className="csf__grid" aria-label="Liste des championnats">
          {CHAMPIONSHIPS.map(c => (
            <div key={c.name} className="csf__card">
              <span className="csf__card-title">{c.name}</span>
              <span className="csf__card-desc">{c.desc}</span>
              <span className="csf__card-desc">Saison officielle : bientôt annoncée.</span>
            </div>
          ))}
        </section>
        <section className="csf__notice">
          <h2>Statut</h2>
          <p>Page structurelle — aucun classement n&apos;est affiché tant que les données officielles ne sont pas validées par la direction.</p>
        </section>
      </main>
      <footer className="csf__footer">
        <span>© {new Date().getFullYear()} CSFMMPH</span>
        <nav aria-label="Navigation"><Link href="/csfmmph">Retour CSFMMPH</Link><Link href="/">ChifPam</Link></nav>
      </footer>
    </div>
  );
}
