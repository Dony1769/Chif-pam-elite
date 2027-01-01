-- CSFMMPH — logo du club automatique sur les participations.
--
-- Quand un club est choisi par un player ou affecté par la direction, il n'est
-- plus besoin d'importer son logo à la main : si ce club a déjà un logo quelque
-- part dans la base (une participation d'une saison précédente), il se charge
-- automatiquement. Ça vaut pour tous les types de championnats (ligues, Ligue
-- des Champions, coupes, sélections, spéciales) car le déclencheur est commun.
--
-- 1. `csf_club_logos` : le registre du logo canonique de chaque club (chemin
--    dans le bucket `csf-participation-logos`, provenance `csf_participation_assets`).
-- 2. `csf_participation_assets.club_id` : la provenance d'un logo de
--    participation — un asset sans `club_id` est un upload manuel et ne sera
--    jamais écrasé par la synchronisation automatique.
-- 3. `csf_attach_participation_logo` (galerie) enregistre aussi le logo comme
--    celui du club : un import pour un player fait le club pour tous.
-- 4. `csf_backfill_club_logos()` enregistre les logos déjà importés (les
--    assets restent immuables : la provenance `club_id` n'est posée qu'à la
--    création d'un asset, par `csf_attach_participation_logo` et par la
--    synchronisation), puis la synchronisation des participations se fait côté
--    serveur (`src/server/csfmmph/club-logo.ts`), qui copie le fichier et pose
--    `logo_asset_id` — le SQL ne peut pas copier les objets de storage.

begin;

-- 1. Registre des logos de clubs --------------------------------------------

create table if not exists public.csf_club_logos (
  club_id uuid primary key references public.csf_clubs (id) on delete cascade,
  storage_path text not null,
  asset_id uuid references public.csf_participation_assets (id) on delete set null,
  recorded_by uuid references public.csf_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.csf_club_logos enable row level security;

drop policy if exists csf_club_logos_read on public.csf_club_logos;
create policy csf_club_logos_read on public.csf_club_logos
  for select to anon, authenticated using (true);

revoke all on table public.csf_club_logos from anon, authenticated;
grant select on table public.csf_club_logos to anon, authenticated;

-- 2. Provenance d'un logo de participation ----------------------------------

alter table public.csf_participation_assets
  add column if not exists club_id uuid references public.csf_clubs (id) on delete set null;

create index if not exists csf_assets_club_idx
  on public.csf_participation_assets (club_id);

-- 3. Enregistrement du logo du club à l'import (galerie) --------------------

create or replace function public.csf_sync_club_logo_registry(p_participation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p public.csf_participations;
  v_asset public.csf_participation_assets;
begin
  select * into v_p from public.csf_participations where id = p_participation_id;
  if v_p.id is null or v_p.club_id is null or v_p.logo_asset_id is null then
    return;
  end if;
  select * into v_asset from public.csf_participation_assets where id = v_p.logo_asset_id;
  if v_asset.id is null then
    return;
  end if;
  insert into public.csf_club_logos (club_id, storage_path, asset_id, recorded_by)
  values (v_p.club_id, v_asset.storage_path, v_asset.id, (select auth.uid()))
  on conflict (club_id) do update
    set storage_path = excluded.storage_path,
        asset_id = excluded.asset_id,
        recorded_by = excluded.recorded_by,
        updated_at = now();
end;
$$;
revoke all on function public.csf_sync_club_logo_registry(uuid) from public, anon, authenticated;

create or replace function public.csf_attach_participation_logo(
  p_participation_id uuid, p_storage_path text, p_mime_type text default null,
  p_byte_size int default null, p_width int default null, p_height int default null,
  p_sha256 text default null, p_reason text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_p public.csf_participations;
  v_asset uuid;
begin
  select * into v_p from public.csf_participations where id = p_participation_id;
  if v_p.id is null then
    raise exception 'CSFMMPH: participation introuvable.' using errcode = 'no_data_found';
  end if;
  if not public.csf_can_manage_season(v_p.season_id) then
    raise exception 'CSFMMPH: droits insuffisants.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_storage_path), '') = '' then
    raise exception 'CSFMMPH: chemin du logo invalide.' using errcode = 'check_violation';
  end if;

  insert into public.csf_participation_assets
    (season_id, member_id, storage_path, mime_type, byte_size, width, height, sha256, uploaded_by, club_id)
  values (v_p.season_id, v_p.member_id, btrim(p_storage_path), p_mime_type, p_byte_size,
          p_width, p_height, p_sha256, (select auth.uid()), v_p.club_id)
  returning id into v_asset;

  update public.csf_participations set logo_asset_id = v_asset where id = p_participation_id;

  perform public.csf_sync_club_logo_registry(p_participation_id);

  perform public.csf_log_audit('participation.logo', 'csf_participations', p_participation_id::text,
    jsonb_build_object('logo_asset_id', v_p.logo_asset_id),
    jsonb_build_object('logo_asset_id', v_asset),
    p_reason);
  return v_asset;
end;
$$;

revoke all on function public.csf_attach_participation_logo(uuid, text, text, int, int, int, text, text)
  from public, anon;
grant execute on function public.csf_attach_participation_logo(uuid, text, text, int, int, int, text, text)
  to authenticated;

-- 4. Backfill : les logos déjà importés deviennent ceux des clubs ------------

create or replace function public.csf_backfill_club_logos()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_done int := 0;
  v_rec record;
begin
  for v_rec in
    select distinct on (p.club_id)
           p.club_id, a.id as asset_id, a.storage_path
      from public.csf_participations p
      join public.csf_participation_assets a on a.id = p.logo_asset_id
     where p.club_id is not null
     order by p.club_id, a.created_at desc
  loop
    insert into public.csf_club_logos (club_id, storage_path, asset_id)
    values (v_rec.club_id, v_rec.storage_path, v_rec.asset_id)
    on conflict (club_id) do update
      set storage_path = excluded.storage_path,
          asset_id = excluded.asset_id,
          updated_at = now();
    v_done := v_done + 1;
  end loop;
  return v_done;
end;
$$;
revoke all on function public.csf_backfill_club_logos() from public, anon, authenticated;

select public.csf_backfill_club_logos();

commit;