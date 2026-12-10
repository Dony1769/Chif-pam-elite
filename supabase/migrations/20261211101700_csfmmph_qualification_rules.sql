-- CSFMMPH — règles de qualification et placement.

begin;

create or replace function public.csf_save_qualification_rule(
  p_id uuid, p_source_championship_id uuid, p_position_from int, p_position_to int,
  p_type text, p_target_championship_id uuid, p_target_phase_code text default null,
  p_priority int default 100, p_active boolean default true, p_notes text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if p_position_from is null or p_position_from < 1 or p_position_to < p_position_from then
    raise exception 'CSFMMPH: plage de positions invalide.' using errcode = 'check_violation';
  end if;
  if p_type not in ('direct', 'playoff', 'other') then
    raise exception 'CSFMMPH: type de qualification invalide.' using errcode = 'check_violation';
  end if;
  if p_source_championship_id = p_target_championship_id then
    raise exception 'CSFMMPH: une compétition ne peut pas se qualifier elle-même.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.csf_championships where id = p_source_championship_id)
     or not exists (select 1 from public.csf_championships where id = p_target_championship_id) then
    raise exception 'CSFMMPH: championnat source ou cible introuvable.' using errcode = 'no_data_found';
  end if;

  if v_id is null then
    insert into public.csf_championship_qualification_rules
      (source_championship_id, position_from, position_to, qualification_type,
       target_championship_id, target_phase_code, priority, active, notes, created_by)
    values (p_source_championship_id, p_position_from, p_position_to, p_type,
            p_target_championship_id, nullif(btrim(coalesce(p_target_phase_code, '')), ''),
            coalesce(p_priority, 100), coalesce(p_active, true),
            nullif(btrim(coalesce(p_notes, '')), ''), (select auth.uid()))
    returning id into v_id;
  else
    update public.csf_championship_qualification_rules
       set source_championship_id = p_source_championship_id,
           position_from = p_position_from, position_to = p_position_to,
           qualification_type = p_type, target_championship_id = p_target_championship_id,
           target_phase_code = nullif(btrim(coalesce(p_target_phase_code, '')), ''),
           priority = coalesce(p_priority, 100), active = coalesce(p_active, true),
           notes = nullif(btrim(coalesce(p_notes, '')), '')
     where id = v_id;
    if not found then
      raise exception 'CSFMMPH: règle introuvable.' using errcode = 'no_data_found';
    end if;
  end if;
  perform public.csf_log_audit('qualification.rule.save', 'csf_championship_qualification_rules', v_id::text,
    null, jsonb_build_object('type', p_type, 'from', p_position_from, 'to', p_position_to));
  return v_id;
end;
$$;
grant execute on function public.csf_save_qualification_rule(uuid, uuid, int, int, text, uuid, text, int, boolean, text) to authenticated;

create or replace function public.csf_disable_qualification_rule(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  update public.csf_championship_qualification_rules set active = false where id = p_id;
  if not found then
    raise exception 'CSFMMPH: règle introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_log_audit('qualification.rule.disable', 'csf_championship_qualification_rules',
    p_id::text, null, null, p_reason);
end;
$$;
grant execute on function public.csf_disable_qualification_rule(uuid, text) to authenticated;

commit;
