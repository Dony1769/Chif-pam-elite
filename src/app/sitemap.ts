import type { MetadataRoute } from "next";
import { PUBLIC_ROUTES, SITE_URL } from "@/lib/site";
import { GUIDES } from "@/lib/guides";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const pages = PUBLIC_ROUTES.map(r => ({ url: `${SITE_URL}${r.path === "/" ? "" : r.path}`, lastModified: now, changeFrequency: r.freq, priority: r.priority }));
  const guides = GUIDES.map(g => ({ url: `${SITE_URL}/guides/${g.slug}`, lastModified: new Date(g.updated), changeFrequency: "monthly" as const, priority: 0.7 }));
  return [...pages, ...guides];
}
