-- CSFMMPH — correction d'un résultat sur une saison clôturée.
--
-- Une saison clôturée reste corrigeable tant que la suite n'est pas lancée :
-- aucune saison plus récente du même championnat n'a de calendrier et les
-- qualifiés n'ont pas encore joué. Les ADM principaux et les ADM du
-- championnat y ont droit, comme sur une saison ouverte.
--
-- La correction recalcule le classement, le podium, le champion, les qualifiés
-- et ajoute une révision d'archive justifiée.

create or replace function public.csf_assert_correction_window(p_season_id uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
begin
  select * into v_season from public.csf_seasons where id = p_season_id;
  if v_season.id is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;

  if exists (
    select 1
    from public.csf_seasons s
    join public.csf_matches m on m.season_id = s.id
    where s.championship_id = v_season.championship_id
      and s.id <> v_season.id
      and s.created_at > v_season.created_at
  ) then
    raise exception 'CSFMMPH: la saison suivante est déjà lancée, correction impossible.'
      using errcode = 'restrict_violation';
  end if;

  if exists (
    select 1
    from public.csf_qualifications q
    join public.csf_matches m on m.season_id = q.target_season_id
    where q.source_season_id = v_season.id
  ) then
    raise exception 'CSFMMPH: les qualifiés ont déjà joué, correction impossible.'
      using errcode = 'restrict_violation';
  end if;
end;
$$;
revoke all on function public.csf_assert_correction_window(uuid) from public, anon, authenticated;

create or replace function public.csf_refresh_qualifications(p_season_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_source public.csf_seasons;
  v_targets uuid[];
  v_prepared int;
begin
  select * into v_source from public.csf_seasons where id = p_season_id;
  if v_source.id is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;

  select coalesce(array_agg(distinct t), '{}'::uuid[]) into v_targets
  from (
    select q.target_season_id as t
    from public.csf_qualifications q
    where q.source_season_id = p_season_id and q.target_season_id is not null
    union
    select s.id
    from public.csf_seasons s
    join public.csf_championship_qualification_rules r on r.target_championship_id = s.championship_id
    where r.source_championship_id = v_source.championship_id
      and r.active
      and s.status = 'registration'
  ) targets;

  if cardinality(v_targets) > 0 then
    select count(*) into v_prepared
    from public.csf_participations p
    where p.season_id = any (v_targets)
      and p.entry_source in ('qualification_direct', 'qualification_playoff')
      and (
        exists (select 1 from public.csf_participation_assets a where a.participation_id = p.id)
        or exists (select 1 from public.csf_matches m where m.season_id = p.season_id)
      );
    if v_prepared > 0 then
      raise exception 'CSFMMPH: les qualifiés sont déjà préparés, correction impossible.'
        using errcode = 'restrict_violation';
    end if;

    delete from public.csf_participations p
    where p.season_id = any (v_targets)
      and p.entry_source in ('qualification_direct', 'qualification_playoff');
  end if;

  delete from public.csf_qualifications where source_season_id = p_season_id;
  perform public.csf_apply_qualifications(p_season_id);
  return cardinality(v_targets);
end;
$$;
revoke all on function public.csf_refresh_qualifications(uuid) from public, anon, authenticated;

-- Le calcul final suit désormais le gestionnaire de la saison : un ADM de
-- championnat peut recalculer le classement de sa propre saison.
create or replace function public.csf_compute_final_ranking(p_season_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_champ uuid;
  v_runner uuid;
  v_third uuid;
begin
  if not public.csf_can_manage_season(p_season_id) then
    raise exception 'CSFMMPH: calcul final réservé aux gestionnaires de la saison.' using errcode = 'insufficient_privilege';
  end if;
  perform public.csf_assert_season_editable(p_season_id);
  select champion, runner_up, third_place into v_champ, v_runner, v_third
  from public.csf_season_podium_v2(p_season_id);

  delete from public.csf_season_final_ranking where season_id = p_season_id;

  with parts as (
    select p.id, p.member_id, m.nickname,
           coalesce(st.points, 0) as points,
           coalesce(st.goal_diff, 0) as goal_diff,
           coalesce(st.goals_for, 0) as goals_for,
           coalesce(st.played, 0) as played,
           coalesce(st.wins, 0) as wins,
           coalesce(st.draws, 0) as draws,
           coalesce(st.losses, 0) as losses,
           coalesce(st.goals_against, 0) as goals_against,
           (select g.name from public.csf_phase_entries e
             join public.csf_phase_groups g on g.id = e.group_id
             where e.participation_id = p.id order by e.created_at limit 1) as group_name
    from public.csf_participations p
    join public.csf_members m on m.id = p.member_id
    left join public.csf_participation_stats st on st.participation_id = p.id
    where p.season_id = p_season_id and p.status = 'active'
  ),
  ranked as (
    select parts.*,
      row_number() over (
        order by
          case when id = v_champ then 0
               when id = v_runner then 1
               when id = v_third then 2
               else 3 end,
          points desc, goal_diff desc, goals_for desc, lower(nickname) asc
      ) as pos
    from parts
  )
  insert into public.csf_season_final_ranking
    (season_id, participation_id, position, group_name, phase_reached,
     played, wins, draws, losses, goals_for, goals_against, points, is_champion)
  select p_season_id, id, pos, group_name,
         case when id = v_champ then 'champion'
              when id = v_runner then 'finaliste'
              when id = v_third then 'troisième'
              else 'participant' end,
         played, wins, draws, losses, goals_for, goals_against, points,
         coalesce(id = v_champ, false)
  from ranked;
end;
$$;
revoke all on function public.csf_compute_final_ranking(uuid) from public, anon, authenticated;

create or replace function public.csf_correct_result_v2(
  p_match_id uuid, p_home_score int, p_away_score int, p_reason text,
  p_home_penalties int default null, p_away_penalties int default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_season public.csf_seasons;
  v_previous public.csf_match_results;
  v_version int;
  v_result uuid;
  v_winner uuid;
  v_archived boolean;
  v_champ uuid;
  v_runner uuid;
  v_third uuid;
  v_payload jsonb;
  v_hash text;
  v_revision int;
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'CSFMMPH: justification obligatoire pour une correction.' using errcode = 'check_violation';
  end if;
  select * into v_match from public.csf_matches where id = p_match_id for update;
  if v_match.id is null then
    raise exception 'CSFMMPH: match introuvable.' using errcode = 'no_data_found';
  end if;
  select * into v_season from public.csf_seasons where id = v_match.season_id;
  if not public.csf_can_manage_season(v_match.season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur cette saison.' using errcode = 'insufficient_privilege';
  end if;

  v_archived := v_season.archived_at is not null;
  if v_archived then
    perform public.csf_assert_correction_window(v_season.id);
    perform set_config('csf.allow_archive_mutation', v_season.id::text, true);
  end if;

  if v_match.status not in ('validated', 'forfeit', 'disputed') then
    raise exception 'CSFMMPH: match non corrigeable (statut %).', v_match.status using errcode = 'check_violation';
  end if;
  if p_home_score is null or p_away_score is null or p_home_score < 0 or p_away_score < 0 then
    raise exception 'CSFMMPH: score invalide.' using errcode = 'check_violation';
  end if;
  if (p_home_penalties is null) <> (p_away_penalties is null) then
    raise exception 'CSFMMPH: les deux séries de penalties sont requises.' using errcode = 'check_violation';
  end if;

  select * into v_previous from public.csf_match_results
   where match_id = p_match_id and is_current for update;
  update public.csf_match_results set is_current = false
   where match_id = p_match_id and is_current;
  select coalesce(max(version), 0) + 1 into v_version
  from public.csf_match_results where match_id = p_match_id;

  if p_home_score > p_away_score then
    v_winner := v_match.home_participation_id;
  elsif p_home_score < p_away_score then
    v_winner := v_match.away_participation_id;
  elsif p_home_penalties is not null then
    v_winner := case when p_home_penalties > p_away_penalties
                     then v_match.home_participation_id else v_match.away_participation_id end;
  end if;

  insert into public.csf_match_results
    (match_id, version, home_score, away_score, home_penalties, away_penalties,
     is_current, submitted_by, validated_by, validated_at, correction_reason, win_method)
  values (p_match_id, v_version, p_home_score, p_away_score, p_home_penalties, p_away_penalties,
          true, (select auth.uid()), (select auth.uid()), now(), btrim(p_reason),
          case when p_home_penalties is not null then 'penalties'
               when exists (
                 select 1 from public.csf_matches m
                 where m.tie_id = v_match.tie_id and m.id <> p_match_id
               ) then 'aggregate'
               else 'regular' end)
  returning id into v_result;

  update public.csf_matches
     set status = 'validated', winner_participation_id = v_winner, closed_at = now()
   where id = p_match_id;

  perform public.csf_recalc_participation_stats(v_match.season_id);
  perform public.csf_advance_tie(p_match_id);

  perform public.csf_log_audit('match.result.correct', 'csf_matches', p_match_id::text,
    case when v_previous.id is null then null
         else jsonb_build_object('home_score', v_previous.home_score,
                                 'away_score', v_previous.away_score,
                                 'home_penalties', v_previous.home_penalties,
                                 'away_penalties', v_previous.away_penalties) end,
    jsonb_build_object('home_score', p_home_score, 'away_score', p_away_score,
                       'home_penalties', p_home_penalties, 'away_penalties', p_away_penalties,
                       'version', v_version),
    btrim(p_reason));

  if v_archived then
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
    if v_champ is not null then
      perform public.csf_compute_final_ranking(v_season.id);
      perform public.csf_refresh_qualifications(v_season.id);
    end if;

    v_payload := public.csf_season_archive_payload(v_season.id);
    v_hash := encode(sha256(convert_to(v_payload::text, 'UTF8')), 'hex');
    select coalesce(max(version), 0) + 1 into v_revision
    from public.csf_season_archive_revisions where season_id = v_season.id;
    insert into public.csf_season_archive_revisions
      (season_id, version, payload, content_hash, reason, created_by)
    values (v_season.id, v_revision, v_payload, v_hash, btrim(p_reason), (select auth.uid()));

    perform public.csf_log_audit('season.exception_correction', 'csf_seasons', v_season.id::text,
      null, jsonb_build_object('match_id', p_match_id, 'revision', v_revision, 'hash', v_hash),
      btrim(p_reason));
    perform set_config('csf.allow_archive_mutation', '', true);
  end if;

  return v_result;
end;
$$;
grant execute on function public.csf_correct_result_v2(uuid, int, int, text, int, int) to authenticated;
