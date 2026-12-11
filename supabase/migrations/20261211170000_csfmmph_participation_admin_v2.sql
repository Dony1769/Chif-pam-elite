-- CSFMMPH — gestion du club et du logo d'un participant (direction).
--
-- 1. Les gestionnaires voient toujours les clubs rattachés à leur saison,
--    même quand la saison est encore en brouillon.
-- 2. `csf_admin_participations` et `csf_admin_season_clubs` fournissent à la
--    page d'administration la liste des participants (club + logo) et le
--    catalogue des clubs avec leur détenteur, sans dépendre de la RLS.
-- 3. `csf_set_participation_club` autorise automatiquement le club choisi
--    quand le calendrier n'est pas encore généré, pour qu'une affectation
--    ne soit jamais bloquée par un catalogue incomplet.

begin;

drop policy if exists csf_season_clubs_read on public.csf_season_clubs;
create policy csf_season_clubs_read on public.csf_season_clubs
  for select to anon, authenticated
  using (public.csf_season_is_public(season_id) or public.csf_can_manage_season(season_id));

create or replace function public.csf_admin_participations(p_season_id uuid)
returns table (
  participation_id uuid,
  member_id uuid,
  nickname text,
  community_code text,
  display_name text,
  status text,
  club_id uuid,
  club_name text,
  logo_path text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.csf_can_manage_season(p_season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur cette saison.' using errcode = 'insufficient_privilege';
  end if;

  return query
    select p.id,
           p.member_id,
           m.nickname,
           m.community_code,
           p.display_name,
           p.status,
           p.club_id,
           coalesce(c.name, p.club_name_snapshot),
           a.storage_path
    from public.csf_participations p
    join public.csf_members m on m.id = p.member_id
    left join public.csf_clubs c on c.id = p.club_id
    left join public.csf_participation_assets a on a.id = p.logo_asset_id
    where p.season_id = p_season_id
    order by m.nickname;
end;
$$;

revoke execute on function public.csf_admin_participations(uuid) from public, anon;
grant execute on function public.csf_admin_participations(uuid) to authenticated;

create or replace function public.csf_admin_season_clubs(p_season_id uuid)
returns table (
  club_id uuid,
  name text,
  short_name text,
  league_name text,
  logo_path text,
  authorized boolean,
  held_by uuid,
  held_by_nickname text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.csf_can_manage_season(p_season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur cette saison.' using errcode = 'insufficient_privilege';
  end if;

  return query
    select c.id,
           c.name,
           c.short_name,
           c.league_name,
           c.logo_path,
           exists (
             select 1 from public.csf_season_clubs sc
             where sc.season_id = p_season_id and sc.club_id = c.id and sc.active
           ),
           holder.participation_id,
           holder.nickname
    from public.csf_clubs c
    left join lateral (
      select p.id as participation_id, m.nickname
      from public.csf_participations p
      join public.csf_members m on m.id = p.member_id
      where p.season_id = p_season_id and p.club_id = c.id and p.status = 'active'
      limit 1
    ) holder on true
    where c.active
    order by c.name;
end;
$$;

revoke execute on function public.csf_admin_season_clubs(uuid) from public, anon;
grant execute on function public.csf_admin_season_clubs(uuid) to authenticated;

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

  if not exists (
    select 1 from public.csf_season_clubs
    where season_id = v_p.season_id and club_id = p_club_id and active
  ) then
    if exists (select 1 from public.csf_matches where season_id = v_p.season_id) then
      raise exception 'CSFMMPH: le calendrier est déjà généré ; ajoutez ce club aux clubs autorisés avant de l''affecter.'
        using errcode = 'check_violation';
    end if;
    insert into public.csf_season_clubs (season_id, club_id)
    values (v_p.season_id, p_club_id)
    on conflict (season_id, club_id) do update set active = true;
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
