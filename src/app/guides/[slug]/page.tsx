import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Shell from "../_ui/Shell";
import { GUIDES, guideBySlug } from "@/lib/guides";
import { SITE_URL, SITE_NAME } from "@/lib/site";

export const dynamicParams = false;
export function generateStaticParams() { return GUIDES.map(g => ({ slug: g.slug })); }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = guideBySlug((await params).slug);
  if (!g) return {};
  return { title: g.title, description: g.description, alternates: { canonical: `/guides/${g.slug}` }, openGraph: { title: g.title, description: g.description, url: `/guides/${g.slug}`, type: "article" } };
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const g = guideBySlug((await params).slug);
  if (!g) notFound();
  const ld = {
    "@context": "https://schema.org", "@type": "Article", headline: g.title, description: g.description,
    dateModified: g.updated, datePublished: g.updated, inLanguage: "fr",
    author: { "@type": "Organization", name: SITE_NAME }, publisher: { "@type": "Organization", name: SITE_NAME },
    mainEntityOfPage: `${SITE_URL}/guides/${g.slug}`,
  };
  const others = GUIDES.filter(x => x.slug !== g.slug).slice(0, 4);
  return (
    <Shell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <article>
        <h1>{g.title}</h1>
        <div className="gd__meta">{g.minutes} min de lecture · mis à jour le {new Date(g.updated).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</div>
        {g.sections.map(s => (
          <section key={s.h}><h2>{s.h}</h2>{s.p.map((t, i) => <p key={i}>{t}</p>)}</section>
        ))}
      </article>
      <div className="gd__cta"><b>Passe à la pratique</b><br /><span style={{ color: "var(--muted)" }}>FC Career 27 est gratuit et se joue directement dans le navigateur.</span><br /><Link href="/fc-career">Jouer à FC Career 27</Link></div>
      <h2>À lire aussi</h2>
      <ul className="gd__more">{others.map(o => <li key={o.slug}><Link href={`/guides/${o.slug}`}>{o.title}</Link></li>)}</ul>
    </Shell>
  );
}
