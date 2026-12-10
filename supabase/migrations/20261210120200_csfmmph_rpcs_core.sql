-- CSFMMPH — RPC de base : profil, administration, championnats, saisons,
-- participants, calendrier. Toutes les fonctions vérifient l'autorisation.

begin;

-- Journal d'audit (interne) -------------------------------------------------

create or replace function public.csf_log_audit(
  p_action text, p_entity_type text, p_entity_id text,
  p_before jsonb default null, p_after jsonb default null, p_reason text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
begin
  select a.role into v_role
  from public.csf_admin_assignments a
  where a.member_id = (select auth.uid()) and a.revoked_at is null
  order by case a.role when 'principal' then 1 when 'council' then 2 else 3 end
  limit 1;

  insert into public.csf_audit_logs
    (actor_id, actor_role, action, entity_type, entity_id, before_value, after_value, reason)
  values ((select auth.uid()), v_role, p_action, p_entity_type, p_entity_id, p_before, p_after, p_reason);
end;
$$;
revoke execute on function public.csf_log_audit(text, text, text, jsonb, jsonb, text)
  from public, anon, authenticated;

create or replace function public.csf_notify(
  p_member_id uuid, p_type text, p_title text, p_body text default null, p_link text default null
)
returns void language sql security definer set search_path = '' as $$
  insert into public.csf_notifications (member_id, type, title, body, link)
  values (p_member_id, p_type, p_title, p_body, p_link);
$$;
revoke execute on function public.csf_notify(uuid, text, text, text, text)
  from public, anon, authenticated;

-- Profil --------------------------------------------------------------------

create or replace function public.csf_nickname_available(p_nickname text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.csf_valid_nickname(p_nickname)
     and not exists (
       select 1 from public.csf_members m
       where m.nickname_normalized = public.csf_normalize_nickname(p_nickname)
     );
$$;
grant execute on function public.csf_nickname_available(text) to anon, authenticated;

create or replace function public.csf_change_nickname(p_new_nickname text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_member public.csf_members;
  v_new text := btrim(coalesce(p_new_nickname, ''));
begin
  if (select auth.uid()) is null then
    raise exception 'CSFMMPH: session requise.' using errcode = 'insufficient_privilege';
  end if;
  if not public.csf_valid_nickname(v_new) then
    raise exception 'CSFMMPH: pseudonyme invalide (3 à 24 caractères).' using errcode = 'check_violation';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'CSFMMPH: justification obligatoire.' using errcode = 'check_violation';
  end if;

  select * into v_member from public.csf_members where id = (select auth.uid()) for update;
  if v_member.id is null then
    raise exception 'CSFMMPH: profil introuvable.' using errcode = 'no_data_found';
  end if;
  if v_member.nickname_normalized = public.csf_normalize_nickname(v_new) then
    raise exception 'CSFMMPH: pseudonyme identique.' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.csf_members m
    where m.nickname_normalized = public.csf_normalize_nickname(v_new) and m.id <> v_member.id
  ) then
    raise exception 'CSFMMPH: pseudonyme déjà utilisé.' using errcode = 'unique_violation';
  end if;

  update public.csf_members
     set nickname = v_new, nickname_normalized = public.csf_normalize_nickname(v_new)
   where id = v_member.id;

  insert into public.csf_member_identity_history
    (member_id, old_nickname, new_nickname, changed_by, reason)
  values (v_member.id, v_member.nickname, v_new, v_member.id, btrim(p_reason));

  insert into public.csf_member_events (member_id, event_type, label, description)
  values (v_member.id, 'identity', 'Changement de pseudonyme',
          v_member.nickname || ' → ' || v_new);

  perform public.csf_log_audit('nickname.change', 'csf_members', v_member.id::text,
    jsonb_build_object('nickname', v_member.nickname),
    jsonb_build_object('nickname', v_new), btrim(p_reason));
end;
$$;
grant execute on function public.csf_change_nickname(text, text) to authenticated;

create or replace function public.csf_update_profile(p_full_name text, p_bio text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.csf_members
     set full_name = nullif(btrim(coalesce(p_full_name, '')), ''),
         bio = nullif(btrim(coalesce(p_bio, '')), '')
   where id = (select auth.uid());
  if not found then
    raise exception 'CSFMMPH: profil introuvable.' using errcode = 'no_data_found';
  end if;
end;
$$;
grant execute on function public.csf_update_profile(text, text) to authenticated;

create or replace function public.csf_set_avatar(p_path text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(btrim(p_path), '') = '' then
    raise exception 'CSFMMPH: chemin image invalide.' using errcode = 'check_violation';
  end if;
  update public.csf_members set avatar_path = p_path where id = (select auth.uid());
  if not found then
    raise exception 'CSFMMPH: profil introuvable.' using errcode = 'no_data_found';
  end if;
end;
$$;
grant execute on function public.csf_set_avatar(text) to authenticated;

create or replace function public.csf_mark_notification_read(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.csf_notifications
     set read_at = now()
   where id = p_id and member_id = (select auth.uid()) and read_at is null;
$$;
grant execute on function public.csf_mark_notification_read(uuid) to authenticated;

-- Administration ------------------------------------------------------------

create or replace function public.csf_grant_role(
  p_member_id uuid, p_role text, p_championship_id uuid default null, p_note text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if p_role not in ('principal', 'council', 'championship') then
    raise exception 'CSFMMPH: rôle inconnu.' using errcode = 'check_violation';
  end if;
  if p_role = 'principal' and p_member_id = (select auth.uid()) then
    raise exception 'CSFMMPH: auto-attribution du rôle principal interdite.' using errcode = 'insufficient_privilege';
  end if;
  if p_role = 'championship' and p_championship_id is null then
    raise exception 'CSFMMPH: championnat requis pour un ADM de championnat.' using errcode = 'check_violation';
  end if;
  if p_role <> 'championship' and p_championship_id is not null then
    raise exception 'CSFMMPH: périmètre incompatible avec ce rôle.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.csf_members m where m.id = p_member_id and m.status = 'active') then
    raise exception 'CSFMMPH: membre introuvable ou inactif.' using errcode = 'no_data_found';
  end if;

  insert into public.csf_admin_assignments (member_id, role, championship_id, granted_by, note)
  values (p_member_id, p_role, p_championship_id, (select auth.uid()), p_note)
  returning id into v_id;

  perform public.csf_notify(p_member_id, 'admin', 'Nomination administrative',
    'Vous avez reçu le rôle ' || p_role || '.', '/csfmmph/dashboard');
  perform public.csf_log_audit('admin.grant', 'csf_admin_assignments', v_id::text, null,
    jsonb_build_object('member_id', p_member_id, 'role', p_role, 'championship_id', p_championship_id),
    p_note);
  return v_id;
end;
$$;
grant execute on function public.csf_grant_role(uuid, text, uuid, text) to authenticated;

create or replace function public.csf_revoke_role(p_assignment_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_assignment public.csf_admin_assignments;
  v_principals int;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'CSFMMPH: justification obligatoire.' using errcode = 'check_violation';
  end if;

  select * into v_assignment from public.csf_admin_assignments where id = p_assignment_id for update;
  if v_assignment.id is null or v_assignment.revoked_at is not null then
    raise exception 'CSFMMPH: nomination introuvable ou déjà révoquée.' using errcode = 'no_data_found';
  end if;

  if v_assignment.role = 'principal' then
    select count(*) into v_principals from public.csf_admin_assignments
    where role = 'principal' and revoked_at is null;
    if v_principals <= 1 then
      raise exception 'CSFMMPH: impossible de révoquer le dernier ADM principal.' using errcode = 'check_violation';
    end if;
  end if;

  update public.csf_admin_assignments
     set revoked_at = now(), revoked_by = (select auth.uid()), note = coalesce(note, p_reason)
   where id = p_assignment_id;

  perform public.csf_notify(v_assignment.member_id, 'admin', 'Révocation administrative',
    'Votre rôle ' || v_assignment.role || ' a été révoqué.', '/csfmmph/dashboard');
  perform public.csf_log_audit('admin.revoke', 'csf_admin_assignments', p_assignment_id::text,
    jsonb_build_object('role', v_assignment.role, 'member_id', v_assignment.member_id),
    null, btrim(p_reason));
end;
$$;
grant execute on function public.csf_revoke_role(uuid, text) to authenticated;

-- Championnats et formats ---------------------------------------------------

create or replace function public.csf_create_championship(
  p_slug text, p_name text, p_description text default null, p_short_name text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_slug text := lower(btrim(coalesce(p_slug, '')));
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) > 60 then
    raise exception 'CSFMMPH: identifiant de championnat invalide.' using errcode = 'check_violation';
  end if;
  if coalesce(btrim(p_name), '') = '' then
    raise exception 'CSFMMPH: nom obligatoire.' using errcode = 'check_violation';
  end if;

  insert into public.csf_championships (slug, name, short_name, description, created_by)
  values (v_slug, btrim(p_name), nullif(btrim(coalesce(p_short_name, '')), ''),
          nullif(btrim(coalesce(p_description, '')), ''), (select auth.uid()))
  returning id into v_id;

  perform public.csf_log_audit('championship.create', 'csf_championships', v_id::text, null,
    jsonb_build_object('slug', v_slug, 'name', p_name));
  return v_id;
end;
$$;
grant execute on function public.csf_create_championship(text, text, text, text) to authenticated;

create or replace function public.csf_validate_format_settings(p_kind text, p_settings jsonb)
returns void language plpgsql immutable as $$
begin
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then
    raise exception 'CSFMMPH: paramètres de format invalides.' using errcode = 'check_violation';
  end if;

  if p_kind in ('league_single', 'league_double', 'groups', 'groups_knockout') then
    if (p_settings ->> 'points_win') is null
       or (p_settings ->> 'points_draw') is null
       or (p_settings ->> 'points_loss') is null then
      raise exception 'CSFMMPH: barème de points incomplet.' using errcode = 'check_violation';
    end if;
    if (p_settings ->> 'points_win')::int < 0
       or (p_settings ->> 'points_draw')::int < 0
       or (p_settings ->> 'points_loss')::int < 0 then
      raise exception 'CSFMMPH: barème négatif interdit.' using errcode = 'check_violation';
    end if;
  end if;

  if p_kind in ('groups', 'groups_knockout') then
    if coalesce((p_settings ->> 'groups')::int, 0) < 2 then
      raise exception 'CSFMMPH: au moins deux groupes sont requis.' using errcode = 'check_violation';
    end if;
    if coalesce((p_settings ->> 'qualifiers_per_group')::int, 0) < 1 then
      raise exception 'CSFMMPH: qualifiés par groupe invalides.' using errcode = 'check_violation';
    end if;
  end if;

  if p_kind = 'knockout_single' and (p_settings ->> 'allow_byes') is null then
    raise exception 'CSFMMPH: paramètre allow_byes requis.' using errcode = 'check_violation';
  end if;

  if p_kind not in ('league_single', 'league_double', 'knockout_single', 'groups', 'groups_knockout') then
    raise exception 'CSFMMPH: format non pris en charge (%).', p_kind using errcode = 'feature_not_supported';
  end if;
end;
$$;
grant execute on function public.csf_validate_format_settings(text, jsonb) to authenticated;

create or replace function public.csf_create_format(
  p_name text, p_kind text, p_settings jsonb, p_description text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_name), '') = '' then
    raise exception 'CSFMMPH: nom du format obligatoire.' using errcode = 'check_violation';
  end if;
  perform public.csf_validate_format_settings(p_kind, p_settings);

  insert into public.csf_championship_formats (name, kind, description, created_by)
  values (btrim(p_name), p_kind, nullif(btrim(coalesce(p_description, '')), ''), (select auth.uid()))
  returning id into v_id;

  insert into public.csf_format_versions (format_id, version, settings, created_by)
  values (v_id, 1, p_settings, (select auth.uid()));

  perform public.csf_log_audit('format.create', 'csf_championship_formats', v_id::text, null,
    jsonb_build_object('name', p_name, 'kind', p_kind, 'settings', p_settings));
  return v_id;
end;
$$;
grant execute on function public.csf_create_format(text, text, jsonb, text) to authenticated;

create or replace function public.csf_new_format_version(p_format_id uuid, p_settings jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_kind text;
  v_next int;
  v_id uuid;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  select kind into v_kind from public.csf_championship_formats where id = p_format_id;
  if v_kind is null then
    raise exception 'CSFMMPH: format introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_validate_format_settings(v_kind, p_settings);
  select coalesce(max(version), 0) + 1 into v_next
  from public.csf_format_versions where format_id = p_format_id;

  insert into public.csf_format_versions (format_id, version, settings, created_by)
  values (p_format_id, v_next, p_settings, (select auth.uid()))
  returning id into v_id;

  perform public.csf_log_audit('format.version', 'csf_format_versions', v_id::text, null,
    jsonb_build_object('format_id', p_format_id, 'version', v_next, 'settings', p_settings));
  return v_id;
end;
$$;
grant execute on function public.csf_new_format_version(uuid, jsonb) to authenticated;

-- Saisons -------------------------------------------------------------------

create or replace function public.csf_create_season(
  p_championship_id uuid, p_label text, p_format_version_id uuid,
  p_start_date date default null, p_end_date date default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_settings jsonb;
  v_kind text;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_label), '') = '' then
    raise exception 'CSFMMPH: libellé de saison obligatoire.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.csf_championships c where c.id = p_championship_id) then
    raise exception 'CSFMMPH: championnat introuvable.' using errcode = 'no_data_found';
  end if;

  select fv.settings, f.kind into v_settings, v_kind
  from public.csf_format_versions fv
  join public.csf_championship_formats f on f.id = fv.format_id
  where fv.id = p_format_version_id;
  if v_settings is null then
    raise exception 'CSFMMPH: version de format introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_validate_format_settings(v_kind, v_settings);

  insert into public.csf_seasons
    (championship_id, label, format_version_id, settings_snapshot, start_date, end_date, created_by)
  values (p_championship_id, btrim(p_label), p_format_version_id,
          v_settings || jsonb_build_object('kind', v_kind), p_start_date, p_end_date, (select auth.uid()))
  returning id into v_id;

  perform public.csf_log_audit('season.create', 'csf_seasons', v_id::text, null,
    jsonb_build_object('championship_id', p_championship_id, 'label', p_label,
                       'format_version_id', p_format_version_id));
  return v_id;
end;
$$;
grant execute on function public.csf_create_season(uuid, text, uuid, date, date) to authenticated;

create or replace function public.csf_open_season_registration(p_season_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.csf_can_manage_season(p_season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur cette saison.' using errcode = 'insufficient_privilege';
  end if;
  update public.csf_seasons set status = 'registration'
   where id = p_season_id and status = 'draft';
  if not found then
    raise exception 'CSFMMPH: la saison doit être en préparation.' using errcode = 'check_violation';
  end if;
end;
$$;
grant execute on function public.csf_open_season_registration(uuid) to authenticated;

-- Participants --------------------------------------------------------------

create or replace function public.csf_set_participants(p_season_id uuid, p_member_ids uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  v_count int;
  v_added int := 0;
  v_member uuid;
begin
  if not public.csf_can_manage_season(p_season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur cette saison.' using errcode = 'insufficient_privilege';
  end if;

  select status into v_status from public.csf_seasons where id = p_season_id for update;
  if v_status is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;
  if v_status not in ('draft', 'registration') then
    raise exception 'CSFMMPH: participants verrouillés (statut %).', v_status using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.csf_matches where season_id = p_season_id) then
    raise exception 'CSFMMPH: calendrier déjà généré, participants verrouillés.' using errcode = 'check_violation';
  end if;

  foreach v_member in array coalesce(p_member_ids, array[]::uuid[]) loop
    if not exists (select 1 from public.csf_members m where m.id = v_member and m.status = 'active') then
      raise exception 'CSFMMPH: membre % introuvable ou inactif.', v_member using errcode = 'no_data_found';
    end if;
    insert into public.csf_participations (season_id, member_id, created_by)
    values (p_season_id, v_member, (select auth.uid()))
    on conflict (season_id, member_id) do nothing;
    if found then
      v_added := v_added + 1;
      perform public.csf_notify(v_member, 'participation', 'Inscription confirmée',
        'Votre participation est enregistrée.', '/csfmmph/seasons/' || p_season_id::text);
    end if;
  end loop;

  select count(*) into v_count from public.csf_participations
  where season_id = p_season_id and status = 'active';
  update public.csf_seasons set participant_count = v_count where id = p_season_id;

  perform public.csf_log_audit('season.participants', 'csf_seasons', p_season_id::text, null,
    jsonb_build_object('added', v_added, 'total', v_count));
  return v_added;
end;
$$;
grant execute on function public.csf_set_participants(uuid, uuid[]) to authenticated;

create or replace function public.csf_remove_participant(p_participation_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p public.csf_participations;
  v_status text;
begin
  select * into v_p from public.csf_participations where id = p_participation_id;
  if v_p.id is null then
    raise exception 'CSFMMPH: participation introuvable.' using errcode = 'no_data_found';
  end if;
  if not public.csf_can_manage_season(v_p.season_id) then
    raise exception 'CSFMMPH: droits insuffisants.' using errcode = 'insufficient_privilege';
  end if;
  select status into v_status from public.csf_seasons where id = v_p.season_id;
  if v_status not in ('draft', 'registration') then
    raise exception 'CSFMMPH: retrait impossible après le début de la compétition.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.csf_matches where season_id = v_p.season_id) then
    raise exception 'CSFMMPH: calendrier déjà généré.' using errcode = 'check_violation';
  end if;

  delete from public.csf_participations where id = p_participation_id;
  update public.csf_seasons
     set participant_count = (select count(*) from public.csf_participations
                              where season_id = v_p.season_id and status = 'active')
   where id = v_p.season_id;

  perform public.csf_log_audit('participation.remove', 'csf_participations', p_participation_id::text,
    jsonb_build_object('member_id', v_p.member_id, 'season_id', v_p.season_id), null, p_reason);
end;
$$;
grant execute on function public.csf_remove_participant(uuid, text) to authenticated;

create or replace function public.csf_attach_participation_logo(
  p_participation_id uuid, p_storage_path text, p_mime_type text default null,
  p_byte_size int default null, p_width int default null, p_height int default null,
  p_sha256 text default null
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
    (season_id, member_id, storage_path, mime_type, byte_size, width, height, sha256, uploaded_by)
  values (v_p.season_id, v_p.member_id, btrim(p_storage_path), p_mime_type, p_byte_size,
          p_width, p_height, p_sha256, (select auth.uid()))
  returning id into v_asset;

  update public.csf_participations set logo_asset_id = v_asset where id = p_participation_id;

  perform public.csf_log_audit('participation.logo', 'csf_participations', p_participation_id::text,
    jsonb_build_object('logo_asset_id', v_p.logo_asset_id),
    jsonb_build_object('logo_asset_id', v_asset));
  return v_asset;
end;
$$;
grant execute on function public.csf_attach_participation_logo(uuid, text, text, int, int, int, text)
  to authenticated;

-- Calendrier ----------------------------------------------------------------

create or replace function public.csf_replace_fixtures(p_season_id uuid, p_fixtures jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  v_item jsonb;
  v_home uuid;
  v_away uuid;
  v_count int := 0;
begin
  if not public.csf_can_manage_season(p_season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur cette saison.' using errcode = 'insufficient_privilege';
  end if;
  select status into v_status from public.csf_seasons where id = p_season_id for update;
  if v_status is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;
  if v_status not in ('draft', 'registration', 'scheduled') then
    raise exception 'CSFMMPH: calendrier verrouillé (statut %).', v_status using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.csf_match_results r
    join public.csf_matches m on m.id = r.match_id
    where m.season_id = p_season_id
  ) then
    raise exception 'CSFMMPH: des résultats existent déjà.' using errcode = 'check_violation';
  end if;
  if p_fixtures is null or jsonb_typeof(p_fixtures) <> 'array' then
    raise exception 'CSFMMPH: calendrier invalide.' using errcode = 'check_violation';
  end if;

  delete from public.csf_matches where season_id = p_season_id;

  for v_item in select * from jsonb_array_elements(p_fixtures) loop
    v_home := nullif(v_item ->> 'home_participation_id', '')::uuid;
    v_away := nullif(v_item ->> 'away_participation_id', '')::uuid;
    if v_home is not null and not exists (
      select 1 from public.csf_participations where id = v_home and season_id = p_season_id
    ) then
      raise exception 'CSFMMPH: participant domicile hors saison.' using errcode = 'check_violation';
    end if;
    if v_away is not null and not exists (
      select 1 from public.csf_participations where id = v_away and season_id = p_season_id
    ) then
      raise exception 'CSFMMPH: participant extérieur hors saison.' using errcode = 'check_violation';
    end if;
    if v_home is not null and v_home = v_away then
      raise exception 'CSFMMPH: un player ne peut pas s''affronter.' using errcode = 'check_violation';
    end if;

    insert into public.csf_matches
      (season_id, stage, round_label, matchday, group_name, bracket_slot, leg,
       home_participation_id, away_participation_id, scheduled_at, created_by)
    values
      (p_season_id,
       coalesce(nullif(v_item ->> 'stage', ''), 'league'),
       nullif(v_item ->> 'round_label', ''),
       nullif(v_item ->> 'matchday', '')::int,
       nullif(v_item ->> 'group_name', ''),
       nullif(v_item ->> 'bracket_slot', '')::int,
       coalesce(nullif(v_item ->> 'leg', '')::int, 1),
       v_home, v_away,
       nullif(v_item ->> 'scheduled_at', '')::timestamptz,
       (select auth.uid()));
    v_count := v_count + 1;
  end loop;

  if v_count < 1 then
    raise exception 'CSFMMPH: aucun match généré.' using errcode = 'check_violation';
  end if;

  update public.csf_seasons
     set match_count = v_count,
         status = case when status in ('draft', 'registration') then 'scheduled' else status end
   where id = p_season_id;

  perform public.csf_log_audit('season.fixtures', 'csf_seasons', p_season_id::text, null,
    jsonb_build_object('matches', v_count));
  return v_count;
end;
$$;
grant execute on function public.csf_replace_fixtures(uuid, jsonb) to authenticated;

commit;
