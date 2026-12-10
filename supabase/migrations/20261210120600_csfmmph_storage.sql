-- CSFMMPH — compartiments de stockage durables.
-- Les téléversements passent par des URL signées générées côté serveur
-- (clé service role), jamais par un accès direct du navigateur.
-- Lecture publique des images, écriture réservée au serveur.

begin;

do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'CSFMMPH: schéma storage absent, création des buckets ignorée.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values
    ('csf-avatars', 'csf-avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
    ('csf-participation-logos', 'csf-participation-logos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
    ('csf-championship-logos', 'csf-championship-logos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
    ('csf-trophy-assets', 'csf-trophy-assets', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
    ('csf-news-images', 'csf-news-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update
    set public = excluded.public,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;
end $$;

commit;
