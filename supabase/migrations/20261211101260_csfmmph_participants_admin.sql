-- CSFMMPH — inscriptions directes et retraits.

begin;

create or replace function public.csf_add_participant_manual(
  p_season_id uuid, p_member_id uuid, p_club_id uuid default null, p_display_name text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
  v_settings public.csf_season_registration_settings;
  v_club public.csf_clubs;
  v_id uuid;
begin
  v_season := public.csf_assert_season_manager(p_season_id);
  if v_season.status not in ('draft', 'registration') then
    raise exception 'CSFMMPH: participants verrouillés (statut %).', v_season.status using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.csf_matches where season_id = p_season_id) then
    raise exception 'CSFMMPH: calendrier déjà généré.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.csf_members where id = p_member_id and status = 'active') then
    raise exception 'CSFMMPH: membre introuvable ou inactif.' using errcode = 'no_data_found';
  end if;
  select * into v_settings from public.csf_season_registration_settings where season_id = p_season_id;
  select * into v_club from public.csf_clubs where id = p_club_id;
  if p_club_id is not null then
    if v_club.id is null or not v_club.active then
      raise exception 'CSFMMPH: club introuvable.' using errcode = 'no_data_found';
    end if;
    if not exists (select 1 from public.csf_season_clubs where season_id = p_season_id and club_id = p_club_id and active) then
      raise exception 'CSFMMPH: club non autorisé pour cette saison.' using errcode = 'check_violation';
    end if;
    if not coalesce(v_settings.allow_duplicate_clubs, false) and exists (
      select 1 from public.csf_participations where season_id = p_season_id and club_id = p_club_id and status = 'active'
    ) then
      raise exception 'CSFMMPH: club déjà attribué.' using errcode = 'unique_violation';
    end if;
  end if;

  insert into public.csf_participations
    (season_id, member_id, display_name, club_id, club_name_snapshot, club_short_name_snapshot,
     club_logo_path_snapshot, club_primary_color, club_secondary_color, entry_source, created_by)
  values
    (p_season_id, p_member_id, nullif(btrim(coalesce(p_display_name, '')), ''), p_club_id,
     v_club.name, v_club.short_name, v_club.logo_path, v_club.primary_color, v_club.secondary_color,
     'admin', (select auth.uid()))
  returning id into v_id;

  update public.csf_seasons
     set participant_count = (select count(*) from public.csf_participations
                              where season_id = p_season_id and status = 'active')
   where id = p_season_id;
  perform public.csf_notify(p_member_id, 'participation', 'Inscription confirmée',
    'Votre participation est enregistrée.', '/csfmmph/seasons/' || p_season_id::text);
  perform public.csf_log_audit('participation.add', 'csf_participations', v_id::text, null,
    jsonb_build_object('season_id', p_season_id, 'member_id', p_member_id, 'club_id', p_club_id));
  return v_id;
end;
$$;
grant execute on function public.csf_add_participant_manual(uuid, uuid, uuid, text) to authenticated;

create or replace function public.csf_remove_participant_v2(p_participation_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p public.csf_participations;
begin
  select * into v_p from public.csf_participations where id = p_participation_id for update;
  if v_p.id is null then
    raise exception 'CSFMMPH: participation introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_p.season_id);
  if exists (select 1 from public.csf_matches where season_id = v_p.season_id) then
    raise exception 'CSFMMPH: calendrier déjà généré.' using errcode = 'check_violation';
  end if;
  update public.csf_participations set status = 'withdrawn' where id = p_participation_id;
  update public.csf_seasons
     set participant_count = (select count(*) from public.csf_participations
                              where season_id = v_p.season_id and status = 'active')
   where id = v_p.season_id;
  perform public.csf_log_audit('participation.withdraw', 'csf_participations', p_participation_id::text,
    jsonb_build_object('status', v_p.status), jsonb_build_object('status', 'withdrawn'), p_reason);
end;
$$;
grant execute on function public.csf_remove_participant_v2(uuid, text) to authenticated;

commit;
