-- CSFMMPH — helpers, catégories de championnats et formats v2.
-- Migration additive, sans suppression de données.

begin;

create or replace function public.csf_require_member()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'CSFMMPH: session requise.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.csf_members m where m.id = v_uid and m.status = 'active') then
    raise exception 'CSFMMPH: profil actif introuvable.' using errcode = 'no_data_found';
  end if;
  return v_uid;
end;
$$;
revoke execute on function public.csf_require_member() from public, anon, authenticated;

create or replace function public.csf_assert_season_editable(p_season_id uuid)
returns public.csf_seasons language plpgsql stable security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
begin
  select * into v_season from public.csf_seasons where id = p_season_id;
  if v_season.id is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;
  if v_season.archived_at is not null
     and coalesce(current_setting('csf.allow_archive_mutation', true), '') <> p_season_id::text then
    raise exception 'CSFMMPH: saison archivée, modification interdite.' using errcode = 'restrict_violation';
  end if;
  return v_season;
end;
$$;
revoke execute on function public.csf_assert_season_editable(uuid) from public, anon, authenticated;

create or replace function public.csf_assert_season_manager(p_season_id uuid)
returns public.csf_seasons language plpgsql stable security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
begin
  v_season := public.csf_assert_season_editable(p_season_id);
  if not public.csf_can_manage_season(p_season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur cette saison.' using errcode = 'insufficient_privilege';
  end if;
  return v_season;
end;
$$;
revoke execute on function public.csf_assert_season_manager(uuid) from public, anon, authenticated;

create or replace function public.csf_season_capacity(p_season_id uuid)
returns table (used int, maximum int, remaining int)
language sql stable security definer set search_path = '' as $$
  select
    (select count(*)::int from public.csf_participations p
      where p.season_id = p_season_id and p.status = 'active'),
    s.max_participants,
    case when s.max_participants is null then null
         else greatest(s.max_participants - (
           select count(*)::int from public.csf_participations p
           where p.season_id = p_season_id and p.status = 'active'
         ), 0)
    end
  from public.csf_season_registration_settings s
  where s.season_id = p_season_id;
$$;
revoke execute on function public.csf_season_capacity(uuid) from public, anon, authenticated;

create or replace function public.csf_create_championship_v2(
  p_slug text, p_name text, p_kind text default 'league', p_tier int default null,
  p_description text default null, p_short_name text default null,
  p_is_permanent boolean default true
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
  if p_kind not in ('league', 'cup', 'special') then
    raise exception 'CSFMMPH: catégorie de championnat invalide.' using errcode = 'check_violation';
  end if;

  insert into public.csf_championships
    (slug, name, short_name, description, kind, tier, is_permanent, created_by)
  values
    (v_slug, btrim(p_name), nullif(btrim(coalesce(p_short_name, '')), ''),
     nullif(btrim(coalesce(p_description, '')), ''), p_kind, p_tier,
     coalesce(p_is_permanent, true), (select auth.uid()))
  returning id into v_id;

  perform public.csf_log_audit('championship.create', 'csf_championships', v_id::text, null,
    jsonb_build_object('slug', v_slug, 'name', p_name, 'kind', p_kind, 'tier', p_tier));
  return v_id;
end;
$$;
grant execute on function public.csf_create_championship_v2(text, text, text, int, text, text, boolean) to authenticated;

commit;
