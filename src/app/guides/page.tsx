import type { Metadata } from "next";
import Link from "next/link";
import Shell from "./_ui/Shell";
import { GUIDES } from "@/lib/guides";

export const metadata: Metadata = {
  title: "Guides FC Career 27 : carrière, argent, tactique et matchs",
  description: "Guides gratuits pour réussir dans FC Career 27 : débuter, comprendre les notes, gérer son argent, négocier un contrat, tactique manager et sélection nationale.",
  alternates: { canonical: "/guides" },
};

export default function GuidesPage() {
  return (
    <Shell>
      <h1>Guides FC Career 27</h1>
      <p>Des articles pratiques écrits par l&apos;équipe ChifPam pour progresser dans le jeu de carrière de football : choix du poste, fonctionnement des matchs, gestion de l&apos;argent, contrats, tactique et grands tournois.</p>
      <ul className="gd__list">
        {GUIDES.map(g => (
          <li key={g.slug}><Link href={`/guides/${g.slug}`}><b>{g.title}</b><span>{g.description}</span></Link></li>
        ))}
      </ul>
    </Shell>
  );
}
