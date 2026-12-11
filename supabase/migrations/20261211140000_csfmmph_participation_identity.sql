-- CSFMMPH — identité de participation gérée par la direction.
--
-- 1. `csf_set_season_clubs` refuse de retirer un club déjà attribué à un player.
-- 2. `csf_set_participation_club` accepte désormais l'absence de club (null)
--    pour détacher un club déjà attribué, et conserve les contrôles
--    d'appartenance à la saison et d'exclusivité.
-- 3. `csf_clear_participation_logo` détache le logo de participation sans
--    supprimer l'asset (les images restent historiques).

begin;

create or replace function public.csf_set_season_clubs(p_season_id uuid, p_club_ids uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_club uuid;
  v_count int := 0;
  v_keep uuid[] := coalesce(p_club_ids, array[]::uuid[]);
begin
  perform public.csf_assert_season_manager(p_season_id);
  if exists (select 1 from public.csf_matches where season_id = p_season_id) then
    raise exception 'CSFMMPH: le calendrier est déjà généré.' using errcode = 'check_violation';
  end if;
  foreach v_club in array v_keep loop
    if not exists (select 1 from public.csf_clubs where id = v_club and active) then
      raise exception 'CSFMMPH: club % introuvable ou inactif.', v_club using errcode = 'no_data_found';
    end if;
  end loop;
  if exists (
    select 1 from public.csf_participations p
    where p.season_id = p_season_id and p.status = 'active'
      and p.club_id is not null
      and not (p.club_id = any (v_keep))
  ) then
    raise exception 'CSFMMPH: un club déjà attribué à un player ne peut pas être retiré du championnat.'
      using errcode = 'check_violation';
  end if;
  delete from public.csf_season_clubs where season_id = p_season_id;
  foreach v_club in array v_keep loop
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

  if p_club_id is null then
    update public.csf_participations
       set club_id = null,
           club_name_snapshot = null,
           club_short_name_snapshot = null,
           club_logo_path_snapshot = null,
           club_primary_color = null,
           club_secondary_color = null
     where id = p_participation_id;

    perform public.csf_log_audit('participation.club', 'csf_participations', p_participation_id::text,
      jsonb_build_object('club_id', v_p.club_id, 'club_name', v_p.club_name_snapshot),
      jsonb_build_object('club_id', null, 'club_name', null), p_reason);
    return;
  end if;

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

create or replace function public.csf_clear_participation_logo(p_participation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p public.csf_participations;
begin
  select * into v_p from public.csf_participations where id = p_participation_id for update;
  if v_p.id is null then
    raise exception 'CSFMMPH: participation introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_p.season_id);

  update public.csf_participations set logo_asset_id = null where id = p_participation_id;

  perform public.csf_log_audit('participation.logo.remove', 'csf_participations', p_participation_id::text,
    jsonb_build_object('logo_asset_id', v_p.logo_asset_id),
    jsonb_build_object('logo_asset_id', null));
end;
$$;

grant execute on function public.csf_clear_participation_logo(uuid) to authenticated;

commit;
