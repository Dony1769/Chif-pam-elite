export function csfPublicUrl(bucket: string, path: string | null | undefined): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base || !path) return null;
  return `${base.replace(/\/+$/, '')}/storage/v1/object/public/${bucket}/${path.replace(/^\/+/, '')}`;
}

export const CSF_BUCKETS = {
  avatars: 'csf-avatars',
  participationLogos: 'csf-participation-logos',
  championshipLogos: 'csf-championship-logos',
  trophyAssets: 'csf-trophy-assets',
  newsImages: 'csf-news-images',
  clubLogos: 'csf-club-logos',
} as const;
