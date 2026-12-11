-- CSFMMPH — trophées et événements de clôture.

begin;

create or replace function public.csf_award_season_trophies(
  p_season_id uuid, p_champion uuid, p_runner_up uuid, p_third_place uuid
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
begin
  select * into v_season from public.csf_seasons where id = p_season_id;
  if v_season.id is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_ensure_trophy_catalog();

  insert into public.csf_trophy_awards (trophy_id, season_id, participation_id, member_id, awarded_by)
  select t.id, p_season_id, p.id, p.member_id, (select auth.uid())
  from public.csf_trophies t
  join public.csf_participations p on p.id = p_champion
  where t.code = 'champion'
  on conflict do nothing;

  insert into public.csf_trophy_awards (trophy_id, season_id, participation_id, member_id, awarded_by)
  select t.id, p_season_id, p.id, p.member_id, (select auth.uid())
  from public.csf_trophies t
  join public.csf_participations p on p.id = p_runner_up
  where t.code = 'runner_up'
  on conflict do nothing;

  insert into public.csf_trophy_awards (trophy_id, season_id, participation_id, member_id, awarded_by)
  select t.id, p_season_id, p.id, p.member_id, (select auth.uid())
  from public.csf_trophies t
  join public.csf_participations p on p.id = p_third_place
  where t.code = 'third_place'
  on conflict do nothing;

  with st as (
    select p.id, p.member_id, coalesce(s.goals_for, 0) as goals_for, coalesce(s.goals_against, 0) as goals_against
    from public.csf_participations p
    left join public.csf_participation_stats s on s.participation_id = p.id
    where p.season_id = p_season_id and p.status = 'active'
  )
  insert into public.csf_trophy_awards (trophy_id, season_id, participation_id, member_id, awarded_by)
  select t.id, p_season_id, st.id, st.member_id, (select auth.uid())
  from st join public.csf_trophies t on t.code = 'top_scorer'
  where st.goals_for = (select max(goals_for) from st)
  on conflict do nothing;

  with st as (
    select p.id, p.member_id, coalesce(s.goals_for, 0) as goals_for, coalesce(s.goals_against, 0) as goals_against
    from public.csf_participations p
    left join public.csf_participation_stats s on s.participation_id = p.id
    where p.season_id = p_season_id and p.status = 'active'
  )
  insert into public.csf_trophy_awards (trophy_id, season_id, participation_id, member_id, awarded_by)
  select t.id, p_season_id, st.id, st.member_id, (select auth.uid())
  from st join public.csf_trophies t on t.code = 'best_attack'
  where st.goals_for = (select max(goals_for) from st)
  on conflict do nothing;

  with st as (
    select p.id, p.member_id, coalesce(s.goals_for, 0) as goals_for, coalesce(s.goals_against, 0) as goals_against
    from public.csf_participations p
    left join public.csf_participation_stats s on s.participation_id = p.id
    where p.season_id = p_season_id and p.status = 'active'
  )
  insert into public.csf_trophy_awards (trophy_id, season_id, participation_id, member_id, awarded_by)
  select t.id, p_season_id, st.id, st.member_id, (select auth.uid())
  from st join public.csf_trophies t on t.code = 'best_defense'
  where st.goals_against = (select min(goals_against) from st)
  on conflict do nothing;

  insert into public.csf_member_events
    (member_id, event_type, label, description, championship_id, season_id)
  select p.member_id, 'season', 'Saison disputée — ' || v_season.label,
         'Participation enregistrée.', v_season.championship_id, p_season_id
  from public.csf_participations p
  where p.season_id = p_season_id and p.status = 'active';

  if p_champion is not null then
    insert into public.csf_member_events
      (member_id, event_type, label, description, championship_id, season_id)
    select p.member_id, 'title', 'Titre de champion — ' || v_season.label,
           'Champion de la saison.', v_season.championship_id, p_season_id
    from public.csf_participations p where p.id = p_champion;
  end if;
end;
$$;
revoke all on function public.csf_award_season_trophies(uuid, uuid, uuid, uuid) from public, anon, authenticated;

commit;
