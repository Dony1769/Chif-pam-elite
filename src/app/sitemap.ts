import type { MetadataRoute } from "next";
import { PUBLIC_ROUTES, SITE_URL } from "@/lib/site";
import { GUIDES } from "@/lib/guides";
import { listChampionships } from "@/server/csfmmph/data";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const pages = PUBLIC_ROUTES.map(r => ({ url: `${SITE_URL}${r.path === "/" ? "" : r.path}`, lastModified: now, changeFrequency: r.freq, priority: r.priority }));
  const guides = GUIDES.map(g => ({ url: `${SITE_URL}/guides/${g.slug}`, lastModified: new Date(g.updated), changeFrequency: "monthly" as const, priority: 0.7 }));

  // Chaque championnat est une page de contenu à part entière : on la déclare
  // explicitement plutôt que de compter sur le seul maillage interne.
  const championships = (await listChampionships()).map(c => ({
    url: `${SITE_URL}/csfmmph/championships/${c.slug}`,
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  return [...pages, ...guides, ...championships];
}
