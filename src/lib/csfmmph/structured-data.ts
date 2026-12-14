import { SITE_URL } from '@/lib/site';
import {
  CSF_ALTERNATE_NAMES,
  CSF_DESCRIPTION,
  CSF_EMAIL,
  CSF_INSTITUTION_URL,
  CSF_KNOWS_ABOUT,
  CSF_LOGO,
  CSF_NAME,
  CSF_SAME_AS,
  CSF_SLOGAN,
  CSF_SPORT,
  CSF_URL,
} from './institution';

const ORG_ID = `${CSF_URL}#organization`;
const SITE_ID = `${CSF_URL}#website`;

/** La CSFMMPH comme organisation sportive : c'est ce nœud qui définit l'acronyme. */
export function csfOrganizationNode() {
  return {
    '@type': 'SportsOrganization',
    '@id': ORG_ID,
    name: CSF_NAME,
    alternateName: CSF_ALTERNATE_NAMES,
    url: CSF_URL,
    logo: { '@type': 'ImageObject', url: CSF_LOGO, width: 192, height: 192 },
    image: CSF_LOGO,
    description: CSF_DESCRIPTION,
    slogan: CSF_SLOGAN,
    sport: CSF_SPORT,
    inLanguage: 'fr',
    areaServed: { '@type': 'Country', name: 'Haïti' },
    knowsAbout: CSF_KNOWS_ABOUT,
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: CSF_EMAIL,
      availableLanguage: ['fr'],
    },
    mainEntityOfPage: CSF_INSTITUTION_URL,
    ...(CSF_SAME_AS.length > 0 ? { sameAs: CSF_SAME_AS } : {}),
  };
}

/** Le site CSFMMPH, édité par ChifPam. */
export function csfWebSiteNode() {
  return {
    '@type': 'WebSite',
    '@id': SITE_ID,
    name: CSF_NAME,
    alternateName: CSF_ALTERNATE_NAMES,
    url: CSF_URL,
    inLanguage: 'fr',
    description: CSF_DESCRIPTION,
    publisher: { '@id': `${SITE_URL}/#org` },
    about: { '@id': ORG_ID },
  };
}

/** Fil d'Ariane d'une page CSFMMPH. */
export function csfBreadcrumbNode(items: { name: string; path: string }[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${SITE_URL}${item.path === '/' ? '' : item.path}`,
    })),
  };
}

/** Page CSFMMPH : relie chaque URL à l'organisation et au site. */
export function csfWebPageNode({
  path,
  name,
  description,
}: {
  path: string;
  name: string;
  description: string;
}) {
  return {
    '@type': 'WebPage',
    '@id': `${SITE_URL}${path}#webpage`,
    url: `${SITE_URL}${path}`,
    name,
    description,
    inLanguage: 'fr',
    isPartOf: { '@id': SITE_ID },
    about: { '@id': ORG_ID },
  };
}

/** Graphe complet injecté par le layout : organisation + site. */
export function csfGraph(nodes: object[]) {
  return { '@context': 'https://schema.org', '@graph': nodes };
}
