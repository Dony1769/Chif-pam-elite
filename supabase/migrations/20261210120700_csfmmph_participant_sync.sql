-- CSFMMPH — synchronisation de la sélection des participants.
-- Le formulaire d'administration présente des cases à cocher : la sélection
-- envoyée devient la liste exacte des participants, tant que le calendrier
-- n'est pas généré.

begin;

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

commit;
