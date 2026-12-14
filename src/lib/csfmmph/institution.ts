import { SITE_URL, SUPPORT_EMAIL } from '@/lib/site';

/**
 * Identité publique de la CSFMMPH, en un seul endroit : métadonnées, données
 * structurées et page institution en dérivent. Les moteurs de recherche
 * apprennent l'entité à partir de ces libellés, qui doivent donc rester
 * strictement identiques d'une page à l'autre.
 */
export const CSF_NAME = 'CSFMMPH';

/** Développement de l'acronyme, tel qu'il doit apparaître mot pour mot. */
export const CSF_EXPANSION =
  'Communauté Sakalakawèl de FC Mobile des meilleurs players d’Haïti';

export const CSF_SHORT_EXPANSION = 'Communauté Sakalakawèl de FC Mobile';

export const CSF_ALTERNATE_NAMES = [
  CSF_EXPANSION,
  CSF_SHORT_EXPANSION,
  'CSF MMPH',
  'CSFMMPH Haïti',
];

export const CSF_URL = `${SITE_URL}/csfmmph`;
export const CSF_INSTITUTION_URL = `${SITE_URL}/csfmmph/institution`;
export const CSF_LOGO = `${SITE_URL}/icons/icon-192.png`;
export const CSF_EMAIL = SUPPORT_EMAIL;

export const CSF_SPORT = 'FC Mobile';

export const CSF_SLOGAN = 'Every player has a story. Every championship makes history.';

export const CSF_DESCRIPTION =
  'CSFMMPH — Communauté Sakalakawèl de FC Mobile des meilleurs players d’Haïti : championnats permanents, classements vérifiés, trophées, records et archives du football compétitif FC Mobile.';

/** Sujets sur lesquels la CSFMMPH fait autorité. */
export const CSF_KNOWS_ABOUT = [
  'FC Mobile',
  'Football compétitif',
  'Championnats',
  'Classements sportifs',
  'Palmarès',
  'Archives sportives',
  'Haïti',
];

/** Profils publics officiels, déclarés un par un via NEXT_PUBLIC_CSF_SOCIAL. */
export const CSF_SAME_AS = (process.env.NEXT_PUBLIC_CSF_SOCIAL ?? '')
  .split(',')
  .map((value) => value.trim())
  .filter((value) => /^https?:\/\//.test(value));
