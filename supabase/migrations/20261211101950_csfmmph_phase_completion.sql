-- CSFMMPH — statut de fin de phase.

begin;

create or replace function public.csf_mark_phase_complete(p_phase_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_phase public.csf_season_phases;
  v_pending int;
begin
  select * into v_phase from public.csf_season_phases where id = p_phase_id for update;
  if v_phase.id is null then
    raise exception 'CSFMMPH: phase introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_phase.season_id);
  select count(*) into v_pending from public.csf_matches
  where phase_id = p_phase_id and status not in ('validated', 'forfeit', 'cancelled');
  if v_pending > 0 then
    return false;
  end if;
  update public.csf_season_phases
     set status = 'complete', completed_at = coalesce(completed_at, now())
   where id = p_phase_id;
  perform public.csf_notify(m.member_id, 'phase', 'Phase terminée',
    v_phase.name || ' est terminée.', '/csfmmph/seasons/' || v_phase.season_id::text)
  from public.csf_admin_assignments m
  join public.csf_seasons s on s.championship_id = m.championship_id
  where s.id = v_phase.season_id and m.revoked_at is null;
  return true;
end;
$$;
grant execute on function public.csf_mark_phase_complete(uuid) to authenticated;

commit;
