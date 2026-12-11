import { SITE_URL } from '@/lib/site';

export function csfAbsoluteUrl(path: string): string {
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export function csfShareMessage(title: string, url: string): string {
  return `${title} — CSFMMPH\n${url}`;
}
