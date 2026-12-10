-- CSFMMPH — podium des formats à élimination.
-- Pour une finale validée, le champion et le vice-champion viennent du match,
-- pas du classement cumulé des groupes.

begin;

create or replace function public.csf_season_podium(p_season_id uuid)
returns table (champion uuid, runner_up uuid, third_place uuid)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind text;
  v_final public.csf_matches;
begin
  select s.settings_snapshot ->> 'kind' into v_kind
  from public.csf_seasons s where s.id = p_season_id;
  if v_kind is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;

  if v_kind in ('knockout_single', 'groups_knockout') then
    select * into v_final from public.csf_matches
     where season_id = p_season_id and stage = 'knockout' and bracket_slot = 1
       and status in ('validated', 'forfeit')
     limit 1;
    if v_final.id is null or v_final.winner_participation_id is null then
      raise exception 'CSFMMPH: finale non validée, clôture impossible.' using errcode = 'check_violation';
    end if;

    champion := v_final.winner_participation_id;
    runner_up := case
      when champion = v_final.home_participation_id then v_final.away_participation_id
      else v_final.home_participation_id
    end;
    third_place := null;
    return next;
    return;
  end if;

  select st.participation_id into champion
  from public.csf_season_standings(p_season_id) st where st."position" = 1;
  select st.participation_id into runner_up
  from public.csf_season_standings(p_season_id) st where st."position" = 2;
  select st.participation_id into third_place
  from public.csf_season_standings(p_season_id) st where st."position" = 3;
  return next;
end;
$$;
revoke all on function public.csf_season_podium(uuid) from public, anon;
grant execute on function public.csf_season_podium(uuid) to authenticated;

create or replace function public.csf_close_season(p_season_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
  v_championship public.csf_championships;
  v_pending int;
  v_participants int;
  v_champ uuid;
  v_runner uuid;
  v_third uuid;
  v_standings jsonb;
  v_payload jsonb;
  v_hash text;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: clôture réservée aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_season from public.csf_seasons where id = p_season_id for update;
  if v_season.id is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;
  if v_season.closed_at is not null then
    return coalesce(
      (select a.payload from public.csf_season_archives a where a.season_id = p_season_id),
      jsonb_build_object('already_closed', true, 'season_id', p_season_id));
  end if;

  select count(*) into v_pending from public.csf_matches
  where season_id = p_season_id and status not in ('validated', 'forfeit', 'cancelled');
  if v_pending > 0 then
    raise exception 'CSFMMPH: % match(s) non validé(s).', v_pending using errcode = 'check_violation';
  end if;

  select count(*) into v_participants from public.csf_participations
  where season_id = p_season_id and status = 'active';
  if v_participants < 2 then
    raise exception 'CSFMMPH: au moins deux participants sont requis.' using errcode = 'check_violation';
  end if;

  perform public.csf_recalc_participation_stats(p_season_id);
  perform public.csf_ensure_trophy_catalog();

  select p.champion, p.runner_up, p.third_place
  into v_champ, v_runner, v_third
  from public.csf_season_podium(p_season_id) p;

  select jsonb_agg(to_jsonb(s) order by s."position")
  into v_standings
  from public.csf_season_standings(p_season_id) s;

  insert into public.csf_season_stats
    (season_id, participation_id, position, played, wins, draws, losses,
     goals_for, goals_against, goal_diff, points)
  select p_season_id, st.participation_id, st."position", st.played, st.wins, st.draws,
         st.losses, st.goals_for, st.goals_against, st.goal_diff, st.points
  from public.csf_season_standings(p_season_id) st
  on conflict (season_id, participation_id) do update set
    position = excluded.position, played = excluded.played, wins = excluded.wins,
    draws = excluded.draws, losses = excluded.losses, goals_for = excluded.goals_for,
    goals_against = excluded.goals_against, goal_diff = excluded.goal_diff,
    points = excluded.points;

  insert into public.csf_trophy_awards (trophy_id, season_id, participation_id, member_id, awarded_by)
  select t.id, p_season_id, p.id, p.member_id, (select auth.uid())
  from public.csf_trophies t
  join public.csf_participations p on p.id = v_champ
  where t.code = 'champion'
  on conflict do nothing;

  insert into public.csf_trophy_awards (trophy_id, season_id, participation_id, member_id, awarded_by)
  select t.id, p_season_id, p.id, p.member_id, (select auth.uid())
  from public.csf_trophies t
  join public.csf_participations p on p.id = v_runner
  where t.code = 'runner_up'
  on conflict do nothing;

  insert into public.csf_trophy_awards (trophy_id, season_id, participation_id, member_id, awarded_by)
  select t.id, p_season_id, p.id, p.member_id, (select auth.uid())
  from public.csf_trophies t
  join public.csf_participations p on p.id = v_third
  where t.code = 'third_place'
  on conflict do nothing;

  with st as (select * from public.csf_season_standings(p_season_id))
  insert into public.csf_trophy_awards (trophy_id, season_id, participation_id, member_id, awarded_by)
  select t.id, p_season_id, st.participation_id, st.member_id, (select auth.uid())
  from st join public.csf_trophies t on t.code = 'top_scorer'
  where st.played > 0 and st.goals_for = (select max(goals_for) from st where played > 0)
  on conflict do nothing;

  with st as (select * from public.csf_season_standings(p_season_id))
  insert into public.csf_trophy_awards (trophy_id, season_id, participation_id, member_id, awarded_by)
  select t.id, p_season_id, st.participation_id, st.member_id, (select auth.uid())
  from st join public.csf_trophies t on t.code = 'best_attack'
  where st.played > 0 and st.goals_for = (select max(goals_for) from st where played > 0)
  on conflict do nothing;

  with st as (select * from public.csf_season_standings(p_season_id))
  insert into public.csf_trophy_awards (trophy_id, season_id, participation_id, member_id, awarded_by)
  select t.id, p_season_id, st.participation_id, st.member_id, (select auth.uid())
  from st join public.csf_trophies t on t.code = 'best_defense'
  where st.played > 0 and st.goals_against = (select min(goals_against) from st where played > 0)
  on conflict do nothing;

  insert into public.csf_member_events
    (member_id, event_type, label, description, championship_id, season_id)
  select p.member_id, 'season', 'Saison disputée — ' || v_season.label,
         'Participation enregistrée.', v_season.championship_id, p_season_id
  from public.csf_participations p
  where p.season_id = p_season_id and p.status = 'active';

  if v_champ is not null then
    insert into public.csf_member_events
      (member_id, event_type, label, description, championship_id, season_id)
    select p.member_id, 'title', 'Titre de champion — ' || v_season.label,
           'Champion de la saison.', v_season.championship_id, p_season_id
    from public.csf_participations p where p.id = v_champ;
  end if;

  select * into v_championship from public.csf_championships where id = v_season.championship_id;

  v_payload := jsonb_build_object(
    'season', jsonb_build_object(
      'id', v_season.id, 'label', v_season.label,
      'championship_id', v_season.championship_id,
      'championship_name', v_championship.name,
      'start_date', v_season.start_date, 'end_date', v_season.end_date,
      'format', v_season.settings_snapshot
    ),
    'champion', v_champ,
    'runner_up', v_runner,
    'third_place', v_third,
    'standings', coalesce(v_standings, '[]'::jsonb),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'stage', m.stage, 'round', m.round_label, 'matchday', m.matchday,
        'home', m.home_participation_id, 'away', m.away_participation_id,
        'home_score', r.home_score, 'away_score', r.away_score,
        'status', m.status, 'validated_at', r.validated_at
      ) order by m.matchday nulls last, m.bracket_slot nulls last, m.id)
      from public.csf_matches m
      left join public.csf_match_results r on r.match_id = m.id and r.is_current
      where m.season_id = p_season_id
    ), '[]'::jsonb),
    'awards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'trophy', t.code, 'member', a.member_id, 'participation', a.participation_id
      ) order by t.code, a.member_id)
      from public.csf_trophy_awards a
      join public.csf_trophies t on t.id = a.trophy_id
      where a.season_id = p_season_id
    ), '[]'::jsonb),
    'generated_at', now()
  );

  v_hash := encode(sha256(convert_to(v_payload::text, 'UTF8')), 'hex');

  insert into public.csf_season_archives (season_id, payload, content_hash, frozen_by)
  values (p_season_id, v_payload, v_hash, (select auth.uid()))
  on conflict (season_id) do nothing;

  update public.csf_seasons
     set champion_participation_id = v_champ,
         runner_up_participation_id = v_runner,
         third_place_participation_id = v_third,
         status = 'archived',
         closed_at = now(),
         archived_at = now(),
         match_count = (select count(*) from public.csf_matches where season_id = p_season_id)
   where id = p_season_id;

  perform public.csf_recompute_records();

  perform public.csf_log_audit('season.close', 'csf_seasons', p_season_id::text,
    jsonb_build_object('status', v_season.status),
    jsonb_build_object('status', 'archived', 'champion', v_champ, 'archive_hash', v_hash));

  return v_payload;
end;
$$;

grant execute on function public.csf_close_season(uuid) to authenticated;

commit;
