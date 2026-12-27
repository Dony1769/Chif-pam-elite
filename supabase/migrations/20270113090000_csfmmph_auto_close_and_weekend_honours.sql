-- CSFMMPH — clôture automatique sans ADM principal et palmarès Week-end.
--
-- 1. Un résultat validé par un ADM de championnat doit pouvoir terminer la
--    saison sans attendre un ADM principal : la clôture automatique et
--    `csf_close_season_v2` acceptent la clé de service, utilisée uniquement
--    côté serveur après la validation du dernier match.
-- 2. Le Week-end Challenge a sa propre édition (`edition_no = '1'`). Le
--    palmarès d'une édition principale doit donc aussi lire sa saison, sinon
--    le titre gagné n'apparaît ni dans le profil ni dans le Ballon d'Or.

begin;

create or replace function public.csf_close_season_v2(p_season_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
  v_pending int;
  v_participants int;
  v_champ uuid;
  v_runner uuid;
  v_third uuid;
  v_payload jsonb;
  v_hash text;
begin
  if not public.csf_is_principal()
     and coalesce((select auth.role()), '') <> 'service_role' then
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
  select champion, runner_up, third_place into v_champ, v_runner, v_third
  from public.csf_season_podium_v2(p_season_id);

  if v_champ is null and not exists (
    select 1 from public.csf_season_phases where season_id = p_season_id
  ) then
    select champion, runner_up, third_place into v_champ, v_runner, v_third
    from public.csf_season_podium(p_season_id);
  end if;

  perform public.csf_compute_final_ranking(p_season_id);
  perform public.csf_award_season_trophies(p_season_id, v_champ, v_runner, v_third);
  perform public.csf_apply_qualifications(p_season_id);

  update public.csf_season_phases
     set status = 'complete', completed_at = coalesce(completed_at, now())
   where season_id = p_season_id;

  update public.csf_matches
     set closed_at = coalesce(closed_at, now())
   where season_id = p_season_id and status in ('validated', 'forfeit', 'cancelled');

  v_payload := public.csf_season_archive_payload(p_season_id);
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
         ready_to_close_at = null,
         final_ranking_ready = true,
         match_count = (select count(*) from public.csf_matches where season_id = p_season_id)
   where id = p_season_id;

  perform public.csf_recompute_records();

  perform public.csf_log_audit('season.close', 'csf_seasons', p_season_id::text,
    jsonb_build_object('status', v_season.status),
    jsonb_build_object('status', 'archived', 'champion', v_champ, 'archive_hash', v_hash));
  return v_payload;
end;
$$;

create or replace function public.csf_auto_close_if_complete(p_season_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
  v_pending int;
  v_participants int;
  v_matches int;
  v_open_phases int;
begin
  select * into v_season from public.csf_seasons where id = p_season_id;
  if v_season.id is null or v_season.closed_at is not null then
    return false;
  end if;
  if v_season.status not in ('scheduled', 'running', 'ready_to_close') then
    return false;
  end if;
  select count(*) into v_matches from public.csf_matches where season_id = p_season_id;
  if v_matches = 0 then
    return false;
  end if;
  select count(*) into v_pending from public.csf_matches
   where season_id = p_season_id and status not in ('validated', 'forfeit', 'cancelled');
  if v_pending > 0 then
    return false;
  end if;
  select count(*) into v_participants from public.csf_participations
   where season_id = p_season_id and status = 'active';
  if v_participants < 2 then
    return false;
  end if;

  -- Une phase dont tous les matchs sont terminés est complète.
  update public.csf_season_phases ph
     set status = 'complete', completed_at = coalesce(ph.completed_at, now())
   where ph.season_id = p_season_id
     and ph.status <> 'complete'
     and exists (select 1 from public.csf_matches m where m.phase_id = ph.id)
     and not exists (
       select 1 from public.csf_matches m
       where m.phase_id = ph.id and m.status not in ('validated', 'forfeit', 'cancelled')
     );

  -- Une phase déclarée mais jamais générée (aucun match de son étape) attend
  -- encore : on ne clôture pas. Les tableaux générés par `csf_add_knockout_fixtures`
  -- ne portent pas de `phase_id` : c'est le match validé qui fait foi.
  select count(*) into v_open_phases from public.csf_season_phases ph
   where ph.season_id = p_season_id
     and ph.phase_type <> 'league'
     and ph.status <> 'complete'
     and not exists (
       select 1 from public.csf_matches m
       where m.season_id = p_season_id
         and m.stage = case ph.phase_type when 'playoff' then 'knockout' else ph.phase_type end
     );
  if v_open_phases > 0 then
    return false;
  end if;
  if not public.csf_is_principal()
     and coalesce((select auth.role()), '') <> 'service_role' then
    perform public.csf_refresh_closure_readiness(p_season_id);
    return false;
  end if;

  perform public.csf_close_season_v2(p_season_id);
  return true;
end;
$$;

create or replace function public.csf_member_honours(
  p_member_ids uuid[],
  p_edition_no text default null
)
returns jsonb language sql stable security definer set search_path = '' as $$
  with members as (
    select unnest(p_member_ids) as member_id
  ),
  edition_scope as (
    select s.id as season_id
      from public.csf_seasons s
      join public.csf_championships c on c.id = s.championship_id
     where p_edition_no is not null
       and (
         s.edition_no = p_edition_no
         or (
           c.slug = 'week-end-challenge'
           and s.created_at >= (
             select min(base.created_at) from public.csf_seasons base
              where base.edition_no = p_edition_no
           )
           and s.created_at <= coalesce((
             select max(base.closed_at) from public.csf_seasons base
              where base.edition_no = p_edition_no
           ), now())
         )
       )
  ),
  edition_awards as (
    select a.member_id, t.code, t.name, t.category, a.value, a.details,
           null::text as championship
      from public.csf_edition_awards a
      join public.csf_trophies t on t.id = a.trophy_id
     where p_edition_no is not null
       and a.edition_no in (
         select s.edition_no
           from public.csf_seasons s
          where s.id in (select season_id from edition_scope)
       )
    union all
    select ta.member_id, t.code, t.name, t.category, null::numeric, '{}'::jsonb,
           c.name
      from public.csf_trophy_awards ta
      join edition_scope es on es.season_id = ta.season_id
      join public.csf_trophies t on t.id = ta.trophy_id
      join public.csf_seasons se on se.id = ta.season_id
      join public.csf_championships c on c.id = se.championship_id
  ),
  edition_counts as (
    select m.member_id,
           count(*) filter (where ea.code = 'golden_boot')::int as golden_boots,
           count(*) filter (where ea.code = 'best_defence_global')::int as best_defences,
           count(*) filter (where ea.code = 'top_scorer')::int as league_top_scorers,
           count(*) filter (where ea.code = 'best_defense')::int as league_best_defences,
           count(*) filter (where ea.category = 'title')::int as titles,
           count(*) filter (where ea.category = 'cup')::int as cups,
           count(*) filter (where ea.category = 'runner_up')::int as runner_ups,
           count(*) filter (where ea.category = 'third_place')::int as third_places,
           count(*) filter (where ea.category = 'mvp' and ea.code <> 'ballon_dor')::int as mvp,
           count(*) filter (where ea.category = 'revelation')::int as revelation,
           count(*) filter (where ea.code = 'ballon_dor')::int as ballon_dor
      from members m
      left join edition_awards ea on ea.member_id = m.member_id
     group by m.member_id
  ),
  career as (
    select m.member_id,
           count(ta.trophy_id) filter (where t.category = 'title')::int as career_titles,
           count(ta.trophy_id)::int as career_awards
      from members m
      left join public.csf_trophy_awards ta on ta.member_id = m.member_id
      left join public.csf_trophies t on t.id = ta.trophy_id
     group by m.member_id
  ),
  career_edition as (
    select m.member_id, count(a.id)::int as career_edition_awards
      from members m
      left join public.csf_edition_awards a on a.member_id = m.member_id
     group by m.member_id
  ),
  legacy as (
    select m.member_id,
           coalesce(sum(l.titles_count) filter (where t.category = 'title'), 0)::int as legacy_titles,
           coalesce(sum(l.titles_count), 0)::int as legacy_honours
      from members m
      left join public.csf_legacy_honours l on l.member_id = m.member_id
      left join public.csf_trophies t on t.id = l.trophy_id
     group by m.member_id
  ),
  items as (
    select ea.member_id,
           coalesce(jsonb_agg(jsonb_build_object(
             'code', ea.code,
             'name', ea.name,
             'category', ea.category,
             'value', ea.value,
             'details', ea.details,
             'championship', ea.championship
           ) order by ea.category, ea.name), '[]'::jsonb) as items
      from edition_awards ea
     group by ea.member_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'memberId', m.member_id,
           'editionNo', p_edition_no,
           'goldenBoots', coalesce(ec.golden_boots, 0),
           'bestDefences', coalesce(ec.best_defences, 0),
           'leagueTopScorers', coalesce(ec.league_top_scorers, 0),
           'leagueBestDefences', coalesce(ec.league_best_defences, 0),
           'titles', coalesce(ec.titles, 0),
           'cups', coalesce(ec.cups, 0),
           'runnerUps', coalesce(ec.runner_ups, 0),
           'thirdPlaces', coalesce(ec.third_places, 0),
           'mvp', coalesce(ec.mvp, 0),
           'revelation', coalesce(ec.revelation, 0),
           'ballonDor', coalesce(ec.ballon_dor, 0),
           'careerTitles', coalesce(c.career_titles, 0) + coalesce(l.legacy_titles, 0),
           'careerHonours', coalesce(c.career_awards, 0) + coalesce(ce.career_edition_awards, 0) + coalesce(l.legacy_honours, 0),
           'items', coalesce(i.items, '[]'::jsonb)
         )), '[]'::jsonb)
    from members m
    left join edition_counts ec on ec.member_id = m.member_id
    left join career c on c.member_id = m.member_id
    left join career_edition ce on ce.member_id = m.member_id
    left join legacy l on l.member_id = m.member_id
    left join items i on i.member_id = m.member_id;
$$;

commit;
