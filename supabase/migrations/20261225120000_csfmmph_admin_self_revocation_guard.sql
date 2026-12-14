-- CSFMMPH — un ADM principal ne peut pas révoquer son propre rôle.
--
-- La révocation du dernier ADM principal était déjà refusée. On protège aussi
-- chaque principal contre lui-même : il doit passer par un autre principal,
-- ce qui garde une trace et évite une perte d'accès par erreur.

begin;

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
    if v_assignment.member_id = (select auth.uid()) then
      raise exception 'CSFMMPH: un ADM principal ne peut pas révoquer son propre rôle.'
        using errcode = 'check_violation';
    end if;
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

commit;
