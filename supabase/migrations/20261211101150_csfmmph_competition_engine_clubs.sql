-- CSFMMPH — catalogue des clubs et affectation aux participations.

begin;

create or replace function public.csf_save_club(
  p_id uuid, p_slug text, p_name text, p_short_name text default null,
  p_country text default null, p_league_name text default null,
  p_logo_path text default null, p_primary_color text default null,
  p_secondary_color text default null, p_external_ref text default null,
  p_active boolean default true
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_slug text := lower(btrim(coalesce(p_slug, '')));
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) > 80 then
    raise exception 'CSFMMPH: identifiant de club invalide.' using errcode = 'check_violation';
  end if;
  if coalesce(btrim(p_name), '') = '' then
    raise exception 'CSFMMPH: nom du club obligatoire.' using errcode = 'check_violation';
  end if;
  if v_id is null then
    insert into public.csf_clubs
      (slug, name, short_name, country, league_name, logo_path,
       primary_color, secondary_color, external_ref, active, created_by)
    values
      (v_slug, btrim(p_name), nullif(btrim(coalesce(p_short_name, '')), ''),
       nullif(btrim(coalesce(p_country, '')), ''), nullif(btrim(coalesce(p_league_name, '')), ''),
       nullif(btrim(coalesce(p_logo_path, '')), ''), nullif(btrim(coalesce(p_primary_color, '')), ''),
       nullif(btrim(coalesce(p_secondary_color, '')), ''), nullif(btrim(coalesce(p_external_ref, '')), ''),
       coalesce(p_active, true), (select auth.uid())) returning id into v_id;
  else
    update public.csf_clubs set
      slug = v_slug, name = btrim(p_name),
      short_name = nullif(btrim(coalesce(p_short_name, '')), ''),
      country = nullif(btrim(coalesce(p_country, '')), ''),
      league_name = nullif(btrim(coalesce(p_league_name, '')), ''),
      logo_path = nullif(btrim(coalesce(p_logo_path, '')), ''),
      primary_color = nullif(btrim(coalesce(p_primary_color, '')), ''),
      secondary_color = nullif(btrim(coalesce(p_secondary_color, '')), ''),
      external_ref = nullif(btrim(coalesce(p_external_ref, '')), ''),
      active = coalesce(p_active, true)
    where id = v_id;
    if not found then
      raise exception 'CSFMMPH: club introuvable.' using errcode = 'no_data_found';
    end if;
  end if;
  perform public.csf_log_audit('club.save', 'csf_clubs', v_id::text, null,
    jsonb_build_object('slug', v_slug, 'name', p_name));
  return v_id;
end;
$$;
grant execute on function public.csf_save_club(uuid, text, text, text, text, text, text, text, text, text, boolean) to authenticated;

create or replace function public.csf_set_season_clubs(p_season_id uuid, p_club_ids uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_club uuid;
  v_count int := 0;
begin
  perform public.csf_assert_season_manager(p_season_id);
  if exists (select 1 from public.csf_matches where season_id = p_season_id) then
    raise exception 'CSFMMPH: le calendrier est déjà généré.' using errcode = 'check_violation';
  end if;
  foreach v_club in array coalesce(p_club_ids, array[]::uuid[]) loop
    if not exists (select 1 from public.csf_clubs where id = v_club and active) then
      raise exception 'CSFMMPH: club % introuvable ou inactif.', v_club using errcode = 'no_data_found';
    end if;
  end loop;
  delete from public.csf_season_clubs where season_id = p_season_id;
  foreach v_club in array coalesce(p_club_ids, array[]::uuid[]) loop
    insert into public.csf_season_clubs (season_id, club_id)
    values (p_season_id, v_club) on conflict do nothing;
    v_count := v_count + 1;
  end loop;
  perform public.csf_log_audit('season.clubs', 'csf_seasons', p_season_id::text, null,
    jsonb_build_object('clubs', v_count));
  return v_count;
end;
$$;
grant execute on function public.csf_set_season_clubs(uuid, uuid[]) to authenticated;

create or replace function public.csf_set_participation_club(
  p_participation_id uuid, p_club_id uuid, p_reason text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p public.csf_participations;
  v_c public.csf_clubs;
  v_settings public.csf_season_registration_settings;
begin
  select * into v_p from public.csf_participations where id = p_participation_id for update;
  if v_p.id is null then
    raise exception 'CSFMMPH: participation introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_p.season_id);
  select * into v_settings from public.csf_season_registration_settings where season_id = v_p.season_id;
  select * into v_c from public.csf_clubs where id = p_club_id and active;
  if v_c.id is null then
    raise exception 'CSFMMPH: club introuvable ou inactif.' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.csf_season_clubs where season_id = v_p.season_id and club_id = p_club_id and active) then
    raise exception 'CSFMMPH: ce club n''est pas autorisé pour cette saison.' using errcode = 'check_violation';
  end if;
  if not coalesce(v_settings.allow_duplicate_clubs, false) and exists (
    select 1 from public.csf_participations p
    where p.season_id = v_p.season_id and p.club_id = p_club_id
      and p.id <> v_p.id and p.status = 'active'
  ) then
    raise exception 'CSFMMPH: ce club est déjà attribué dans cette saison.' using errcode = 'unique_violation';
  end if;

  update public.csf_participations
     set club_id = v_c.id,
         club_name_snapshot = v_c.name,
         club_short_name_snapshot = v_c.short_name,
         club_logo_path_snapshot = v_c.logo_path,
         club_primary_color = v_c.primary_color,
         club_secondary_color = v_c.secondary_color
   where id = p_participation_id;

  perform public.csf_log_audit('participation.club', 'csf_participations', p_participation_id::text,
    jsonb_build_object('club_id', v_p.club_id, 'club_name', v_p.club_name_snapshot),
    jsonb_build_object('club_id', v_c.id, 'club_name', v_c.name), p_reason);
end;
$$;
grant execute on function public.csf_set_participation_club(uuid, uuid, text) to authenticated;

commit;
