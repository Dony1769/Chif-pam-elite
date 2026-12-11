-- CSFMMPH — verrouillage réel des archives et correction exceptionnelle.

begin;

create or replace function public.csf_guard_archived_season()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_season_id uuid := coalesce(new.season_id, old.season_id);
  v_archived timestamptz;
begin
  select s.archived_at into v_archived
  from public.csf_seasons s where s.id = v_season_id;
  if v_archived is not null
     and coalesce(current_setting('csf.allow_archive_mutation', true), '') <> v_season_id::text then
    raise exception 'CSFMMPH: saison archivée, modification interdite.' using errcode = 'restrict_violation';
  end if;
  return coalesce(new, old);
end;
$$;

create or replace function public.csf_refresh_closure_readiness(p_season_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
  v_pending int;
  v_participants int;
begin
  v_season := public.csf_assert_season_manager(p_season_id);
  if v_season.closed_at is not null then
    return true;
  end if;
  select count(*) into v_pending from public.csf_matches
  where season_id = p_season_id and status not in ('validated', 'forfeit', 'cancelled');
  select count(*) into v_participants from public.csf_participations
  where season_id = p_season_id and status = 'active';
  if v_pending = 0 and v_participants >= 2 and v_season.status in ('scheduled', 'running', 'ready_to_close') then
    update public.csf_seasons
       set status = 'ready_to_close', ready_to_close_at = coalesce(ready_to_close_at, now())
     where id = p_season_id;
    perform public.csf_notify(m.member_id, 'season', 'Saison prête à clôturer',
      'Tous les résultats sont validés.', '/csfmmph/seasons/' || p_season_id::text)
    from public.csf_admin_assignments m
    join public.csf_seasons s on s.championship_id = m.championship_id
    where s.id = p_season_id and m.revoked_at is null;
    return true;
  end if;
  return false;
end;
$$;
grant execute on function public.csf_refresh_closure_readiness(uuid) to authenticated;

create or replace function public.csf_exception_correct_result(
  p_match_id uuid, p_home_score int, p_away_score int, p_reason text,
  p_home_penalties int default null, p_away_penalties int default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_season public.csf_seasons;
  v_payload jsonb;
  v_hash text;
  v_version int;
  v_champ uuid;
  v_runner uuid;
  v_third uuid;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: correction historique réservée aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'CSFMMPH: justification obligatoire.' using errcode = 'check_violation';
  end if;
  select * into v_match from public.csf_matches where id = p_match_id;
  if v_match.id is null then
    raise exception 'CSFMMPH: match introuvable.' using errcode = 'no_data_found';
  end if;
  select * into v_season from public.csf_seasons where id = v_match.season_id for update;
  if v_season.archived_at is null then
    raise exception 'CSFMMPH: la saison n''est pas archivée.' using errcode = 'check_violation';
  end if;

  perform set_config('csf.allow_archive_mutation', v_season.id::text, true);
  perform public.csf_correct_result_v2(p_match_id, p_home_score, p_away_score, p_reason,
                                       p_home_penalties, p_away_penalties);

  select champion, runner_up, third_place into v_champ, v_runner, v_third
  from public.csf_season_podium_v2(v_season.id);
  if v_champ is null then
    select champion, runner_up, third_place into v_champ, v_runner, v_third
    from public.csf_season_podium(v_season.id);
  end if;
  update public.csf_seasons
     set champion_participation_id = v_champ,
         runner_up_participation_id = v_runner,
         third_place_participation_id = v_third
   where id = v_season.id;
  perform public.csf_compute_final_ranking(v_season.id);

  v_payload := public.csf_season_archive_payload(v_season.id);
  v_hash := encode(sha256(convert_to(v_payload::text, 'UTF8')), 'hex');
  select coalesce(max(version), 0) + 1 into v_version
  from public.csf_season_archive_revisions where season_id = v_season.id;
  insert into public.csf_season_archive_revisions
    (season_id, version, payload, content_hash, reason, created_by)
  values (v_season.id, v_version, v_payload, v_hash, btrim(p_reason), (select auth.uid()));

  perform public.csf_log_audit('season.exception_correction', 'csf_seasons', v_season.id::text,
    null, jsonb_build_object('match_id', p_match_id, 'revision', v_version, 'hash', v_hash),
    btrim(p_reason));
  return v_payload;
end;
$$;
grant execute on function public.csf_exception_correct_result(uuid, int, int, text, int, int) to authenticated;

commit;
