-- CSFMMPH — constructeur de formats multi-phases.

begin;

create or replace function public.csf_validate_format_plan(p_plan jsonb)
returns void language plpgsql immutable as $$
declare
  v_phase jsonb;
  v_code text;
  v_type text;
  v_codes text[] := array[]::text[];
  v_count int := 0;
begin
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' then
    raise exception 'CSFMMPH: plan de compétition invalide.' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_plan -> 'phases') <> 'array'
     or jsonb_array_length(p_plan -> 'phases') < 1 then
    raise exception 'CSFMMPH: au moins une phase est requise.' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_plan -> 'phases') > 12 then
    raise exception 'CSFMMPH: douze phases maximum.' using errcode = 'check_violation';
  end if;

  for v_phase in select value from jsonb_array_elements(p_plan -> 'phases') loop
    v_count := v_count + 1;
    v_code := nullif(btrim(coalesce(v_phase ->> 'code', '')), '');
    v_type := nullif(btrim(coalesce(v_phase ->> 'type', '')), '');
    if v_code is null then
      raise exception 'CSFMMPH: chaque phase doit avoir un code.' using errcode = 'check_violation';
    end if;
    if v_code = any(v_codes) then
      raise exception 'CSFMMPH: code de phase dupliqué (%).', v_code using errcode = 'check_violation';
    end if;
    v_codes := array_append(v_codes, v_code);
    if v_type is null or v_type not in ('league', 'group', 'knockout', 'playoff', 'placement') then
      raise exception 'CSFMMPH: type de phase inconnu (%).', coalesce(v_type, 'null') using errcode = 'check_violation';
    end if;
    if v_type = 'group' then
      if coalesce((v_phase ->> 'groups')::int, 0) < 1 then
        raise exception 'CSFMMPH: au moins un groupe est requis.' using errcode = 'check_violation';
      end if;
      if coalesce((v_phase ->> 'qualifiers_per_group')::int, 0) < 1 then
        raise exception 'CSFMMPH: qualifiés par groupe invalides.' using errcode = 'check_violation';
      end if;
    end if;
    if v_type in ('knockout', 'playoff', 'placement') then
      if (v_phase ->> 'two_legged') is not null
         and jsonb_typeof(v_phase -> 'two_legged') <> 'boolean' then
        raise exception 'CSFMMPH: paramètre aller-retour invalide.' using errcode = 'check_violation';
      end if;
      if (v_phase ->> 'third_place') is not null
         and jsonb_typeof(v_phase -> 'third_place') <> 'boolean' then
        raise exception 'CSFMMPH: paramètre troisième place invalide.' using errcode = 'check_violation';
      end if;
    end if;
    if v_type = 'placement' and v_count = 1 then
      raise exception 'CSFMMPH: une phase de classement ne peut pas être la première.' using errcode = 'check_violation';
    end if;
  end loop;

  if p_plan ? 'links' and jsonb_typeof(p_plan -> 'links') <> 'array' then
    raise exception 'CSFMMPH: liens de phases invalides.' using errcode = 'check_violation';
  end if;
end;
$$;
grant execute on function public.csf_validate_format_plan(jsonb) to authenticated;

create or replace function public.csf_create_format_v2(
  p_name text, p_plan jsonb, p_description text default null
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
  perform public.csf_validate_format_plan(p_plan);

  insert into public.csf_championship_formats (name, kind, description, created_by)
  values (btrim(p_name), 'custom', nullif(btrim(coalesce(p_description, '')), ''), (select auth.uid()))
  returning id into v_id;

  insert into public.csf_format_versions (format_id, version, settings, created_by)
  values (v_id, 1, p_plan || jsonb_build_object('version', 2, 'kind', 'custom'), (select auth.uid()));

  perform public.csf_log_audit('format.create_v2', 'csf_championship_formats', v_id::text,
    null, jsonb_build_object('name', p_name, 'plan', p_plan));
  return v_id;
end;
$$;
grant execute on function public.csf_create_format_v2(text, jsonb, text) to authenticated;

create or replace function public.csf_new_format_version_v2(p_format_id uuid, p_plan jsonb)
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
  perform public.csf_validate_format_plan(p_plan);
  select coalesce(max(version), 0) + 1 into v_next
  from public.csf_format_versions where format_id = p_format_id;
  insert into public.csf_format_versions (format_id, version, settings, created_by)
  values (p_format_id, v_next, p_plan || jsonb_build_object('version', 2, 'kind', 'custom'), (select auth.uid()))
  returning id into v_id;
  perform public.csf_log_audit('format.version_v2', 'csf_format_versions', v_id::text,
    null, jsonb_build_object('format_id', p_format_id, 'version', v_next, 'plan', p_plan));
  return v_id;
end;
$$;
grant execute on function public.csf_new_format_version_v2(uuid, jsonb) to authenticated;

commit;
