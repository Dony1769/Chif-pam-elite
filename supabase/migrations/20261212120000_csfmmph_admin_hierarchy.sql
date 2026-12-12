-- CSFMMPH — hiérarchie administrative.
--
-- 1. Deux ADM principaux fondateurs : IN_GOD_I_BELIEVE (CSF-000002) puis
--    HUIKLOM (CSF-000003). Ils disposent du plein droit sur toute la plateforme.
-- 2. `hierarchy_rank` ordonne le conseil, `mentor_id` relie les profils en arbre.
-- 3. Un ADM de championnat doit appartenir au conseil : la nomination est refusée
--    sinon, au niveau de la RPC comme du trigger.
-- 4. La sélection des participants (ajout, retrait, synchronisation) redevient
--    une prérogative des ADM principaux. Un ADM de championnat saisit les
--    résultats de son championnat et gère ses clubs et logos, rien de plus.
-- 5. `csf_admin_badges` expose publiquement le niveau administratif d'un membre
--    (aucune donnée personnelle) pour afficher l'étoile sur les profils et les
--    classements.

begin;

-- Hiérarchie -----------------------------------------------------------------

alter table public.csf_admin_assignments
  add column if not exists hierarchy_rank int,
  add column if not exists mentor_id uuid references public.csf_members (id) on delete set null;

comment on column public.csf_admin_assignments.hierarchy_rank is
  'Position dans la hiérarchie administrative : 1 = ADM principal en tête.';
comment on column public.csf_admin_assignments.mentor_id is
  'Administrateur parent dans l''arbre du conseil.';

-- Nomination des deux ADM principaux fondateurs -------------------------------

insert into public.csf_admin_assignments (member_id, role, granted_by, note)
select m.id, 'principal', null, 'Nomination fondatrice CSFMMPH'
from public.csf_members m
where m.community_code in ('CSF-000002', 'CSF-000003')
  and not exists (
    select 1 from public.csf_admin_assignments a
    where a.member_id = m.id and a.role = 'principal' and a.revoked_at is null
  );

-- Rangs et arbre --------------------------------------------------------------

do $$
declare
  v_head uuid;
  v_second uuid;
  v_rank int := 0;
  v_previous uuid;
  v_row record;
begin
  select m.id into v_head from public.csf_members m where m.community_code = 'CSF-000002';
  select m.id into v_second from public.csf_members m where m.community_code = 'CSF-000003';

  -- ADM principaux : tête de l'arbre, puis les autres par ancienneté.
  for v_row in
    select a.id, a.member_id
    from public.csf_admin_assignments a
    where a.role = 'principal' and a.revoked_at is null
    order by
      case a.member_id when v_head then 0 when v_second then 1 else 2 end,
      a.granted_at
  loop
    v_rank := v_rank + 1;
    update public.csf_admin_assignments
       set hierarchy_rank = v_rank,
           mentor_id = case when v_rank = 1 then null else coalesce(v_previous, v_head) end
     where id = v_row.id;
    v_previous := v_row.member_id;
  end loop;

  -- Conseil : rattaché au second ADM principal (ou à la tête de l'arbre).
  v_previous := coalesce(v_second, v_head);
  for v_row in
    select a.id
    from public.csf_admin_assignments a
    where a.role = 'council' and a.revoked_at is null
    order by a.granted_at
  loop
    v_rank := v_rank + 1;
    update public.csf_admin_assignments
       set hierarchy_rank = v_rank,
           mentor_id = case when v_rank = 1 then null else v_previous end
     where id = v_row.id;
  end loop;
end $$;

-- Un ADM de championnat doit appartenir au conseil ----------------------------

create or replace function public.csf_admin_assignment_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'championship' and new.revoked_at is null then
    if not exists (
      select 1 from public.csf_admin_assignments a
      where a.member_id = new.member_id
        and a.revoked_at is null
        and a.role in ('principal', 'council')
        and a.id is distinct from new.id
    ) then
      raise exception 'CSFMMPH: un ADM de championnat doit d''abord être membre du conseil.'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists csf_admin_assignment_guard on public.csf_admin_assignments;
create trigger csf_admin_assignment_guard
  before insert or update on public.csf_admin_assignments
  for each row execute function public.csf_admin_assignment_guard();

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
  if p_role = 'championship' and not exists (
    select 1 from public.csf_admin_assignments a
    where a.member_id = p_member_id and a.revoked_at is null and a.role in ('principal', 'council')
  ) then
    raise exception 'CSFMMPH: un ADM de championnat doit d''abord être membre du conseil.'
      using errcode = 'check_violation';
  end if;

  insert into public.csf_admin_assignments (member_id, role, championship_id, granted_by, note, hierarchy_rank)
  values (
    p_member_id, p_role, p_championship_id, (select auth.uid()), p_note,
    case
      when p_role = 'principal' then coalesce((select max(hierarchy_rank) from public.csf_admin_assignments
        where role = 'principal' and revoked_at is null), 0) + 1
      when p_role = 'council' then coalesce((select max(hierarchy_rank) from public.csf_admin_assignments
        where revoked_at is null), 0) + 1
      else null
    end
  )
  returning id into v_id;

  -- Le conseil se rattache au second ADM principal, ou à la tête de l'arbre.
  if p_role = 'council' then
    update public.csf_admin_assignments
       set mentor_id = (
         select a.member_id from public.csf_admin_assignments a
         where a.role = 'principal' and a.revoked_at is null
         order by case when a.hierarchy_rank = 2 then 0 else 1 end,
                  coalesce(a.hierarchy_rank, 999)
         limit 1
       )
     where id = v_id;
  end if;

  perform public.csf_notify(p_member_id, 'admin', 'Nomination administrative',
    'Vous avez reçu le rôle ' || p_role || '.', '/csfmmph/dashboard');
  perform public.csf_log_audit('admin.grant', 'csf_admin_assignments', v_id::text, null,
    jsonb_build_object('member_id', p_member_id, 'role', p_role, 'championship_id', p_championship_id),
    p_note);
  return v_id;
end;
$$;
revoke execute on function public.csf_grant_role(uuid, text, uuid, text) from public, anon;
grant execute on function public.csf_grant_role(uuid, text, uuid, text) to authenticated;

-- Participants : prérogative des ADM principaux -------------------------------

create or replace function public.csf_sync_participants(p_season_id uuid, p_member_ids uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  v_member uuid;
  v_added int := 0;
  v_removed int := 0;
  v_count int;
  v_ids uuid[] := coalesce(p_member_ids, array[]::uuid[]);
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: la sélection des participants est réservée aux ADM principaux.'
      using errcode = 'insufficient_privilege';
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

  foreach v_member in array v_ids loop
    if not exists (select 1 from public.csf_members m where m.id = v_member and m.status = 'active') then
      raise exception 'CSFMMPH: membre % introuvable ou inactif.', v_member using errcode = 'no_data_found';
    end if;
  end loop;

  delete from public.csf_participations p
   where p.season_id = p_season_id
     and not (p.member_id = any(v_ids));
  get diagnostics v_removed = row_count;

  foreach v_member in array v_ids loop
    insert into public.csf_participations (season_id, member_id, created_by)
    values (p_season_id, v_member, (select auth.uid()))
    on conflict (season_id, member_id) do nothing;
    if found then
      v_added := v_added + 1;
      perform public.csf_notify(v_member, 'participation', 'Inscription confirmée',
        'Votre participation est enregistrée.', '/csfmmph/seasons/' || p_season_id::text);
    end if;
  end loop;

  select count(*) into v_count
  from public.csf_participations
  where season_id = p_season_id and status = 'active';

  update public.csf_seasons set participant_count = v_count where id = p_season_id;

  perform public.csf_log_audit('season.participants.sync', 'csf_seasons', p_season_id::text, null,
    jsonb_build_object('added', v_added, 'removed', v_removed, 'total', v_count));

  return v_added;
end;
$$;
revoke all on function public.csf_sync_participants(uuid, uuid[]) from public, anon;
grant execute on function public.csf_sync_participants(uuid, uuid[]) to authenticated;

create or replace function public.csf_set_participants(p_season_id uuid, p_member_ids uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  v_count int;
  v_added int := 0;
  v_member uuid;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: la sélection des participants est réservée aux ADM principaux.'
      using errcode = 'insufficient_privilege';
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
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: le retrait d''un player est réservé aux ADM principaux.'
      using errcode = 'insufficient_privilege';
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
revoke execute on function public.csf_remove_participant(uuid, text) from public, anon;
grant execute on function public.csf_remove_participant(uuid, text) to authenticated;


-- Inscriptions directes : prérogative des ADM principaux ----------------------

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
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: l''ajout direct d''un player est réservé aux ADM principaux.'
      using errcode = 'insufficient_privilege';
  end if;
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
revoke execute on function public.csf_add_participant_manual(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.csf_add_participant_manual(uuid, uuid, uuid, text) to authenticated;

create or replace function public.csf_remove_participant_v2(p_participation_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p public.csf_participations;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: le retrait d''un player est réservé aux ADM principaux.'
      using errcode = 'insufficient_privilege';
  end if;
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
revoke execute on function public.csf_remove_participant_v2(uuid, text) from public, anon;
grant execute on function public.csf_remove_participant_v2(uuid, text) to authenticated;

-- Étoile administrative publique ---------------------------------------------

create or replace view public.csf_admin_badges as
select a.member_id,
       case when bool_or(a.role = 'principal') then 'principal' else 'council' end as role
from public.csf_admin_assignments a
where a.revoked_at is null and a.role in ('principal', 'council')
group by a.member_id;

revoke all on public.csf_admin_badges from public, anon, authenticated;
grant select on public.csf_admin_badges to anon, authenticated;

-- Hiérarchie du conseil -------------------------------------------------------

create or replace function public.csf_admin_hierarchy()
returns table (
  assignment_id uuid,
  member_id uuid,
  nickname text,
  community_code text,
  avatar_path text,
  role text,
  hierarchy_rank int,
  mentor_id uuid,
  granted_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.csf_is_staff() then
    raise exception 'CSFMMPH: hiérarchie réservée au conseil.' using errcode = 'insufficient_privilege';
  end if;

  return query
    select a.id,
           a.member_id,
           m.nickname,
           m.community_code,
           m.avatar_path,
           a.role,
           coalesce(a.hierarchy_rank, 999),
           a.mentor_id,
           a.granted_at
    from public.csf_admin_assignments a
    join public.csf_members m on m.id = a.member_id
    where a.revoked_at is null
      and a.role in ('principal', 'council')
    order by coalesce(a.hierarchy_rank, 999), a.granted_at;
end;
$$;
revoke execute on function public.csf_admin_hierarchy() from public, anon;
grant execute on function public.csf_admin_hierarchy() to authenticated;

commit;
