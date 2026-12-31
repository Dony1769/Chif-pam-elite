-- CSFMMPH — la Coupe du Nouvel An touche les mêmes choses que le Week-end Challenge.
--
-- Les deux compétitions hors cycle personnalisables ont leur propre numérotation
-- d'édition (`1`, `2`, …) et ne partagent pas l'`edition_no` de la saison
-- principale. On les rattache donc à l'édition principale par la même fenêtre
-- temporelle. La note garde son barème propre : 0,5 pour la Coupe du Nouvel An
-- (une coupe pleine), 0,45 pour le Week-end Challenge. La performance Ballon
-- d'Or les pèse pareil : 0,50 pour la Coupe du Nouvel An (au lieu de l'exclure),
-- 0,45 pour le Week-end Challenge.
--
-- 1. `csf_award_edition_honours` : la Coupe du Nouvel An entre dans le périmètre
--    du Soulier d'Or et de la meilleure défense globale de l'édition.
-- 2. `csf_member_honours` : son titre compte dans le palmarès de l'édition.
-- 3. `csf_ballon_dor_ranking` : sa saison est retenue comme celle du Week-end
--    Challenge (la plus récente dans la fenêtre de l'édition, archivée
--    comprise) et pèse 0,50 dans la performance.

begin;

create or replace function public.csf_award_edition_honours(p_edition_no text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_edition text := btrim(coalesce(p_edition_no, ''));
  v_is_main boolean;
  v_seasons uuid[];
  v_golden uuid;
  v_defence uuid;
  v_first boolean;
  v_min_played int;
  v_awards jsonb;
begin
  if not public.csf_is_principal()
     and coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'CSFMMPH: cérémonie réservée aux ADM principaux.'
      using errcode = 'insufficient_privilege';
  end if;
  if v_edition = '' then
    raise exception 'CSFMMPH: édition obligatoire.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.csf_seasons s where s.edition_no = v_edition) then
    raise exception 'CSFMMPH: édition % introuvable.', v_edition using errcode = 'no_data_found';
  end if;

  select exists (
    select 1
      from public.csf_seasons s
      join public.csf_championships c on c.id = s.championship_id
     where s.edition_no = v_edition
       and c.category = 'main'
  ) into v_is_main;

  if not v_is_main then
    delete from public.csf_edition_awards a
     using public.csf_trophies t
     where a.trophy_id = t.id
       and a.edition_no = v_edition
       and t.code in ('golden_boot', 'best_defence_global');

    delete from public.csf_member_events e
     where e.event_type = 'honour'
       and e.metadata ->> 'edition_no' = v_edition
       and e.metadata ->> 'trophy' in ('golden_boot', 'best_defence_global');

    delete from public.csf_edition_award_ceremonies c where c.edition_no = v_edition;

    return jsonb_build_object('edition', v_edition, 'skipped', 'not_main', 'awards', '[]'::jsonb);
  end if;

  if exists (
    select 1
      from public.csf_seasons s
      join public.csf_championships c on c.id = s.championship_id
     where s.edition_no = v_edition
       and c.category = 'main'
       and s.closed_at is null
       and s.status not in ('archived', 'completed', 'cancelled')
       and exists (
         select 1 from public.csf_participations p
          where p.season_id = s.id and p.status = 'active'
       )
       and (
         not exists (select 1 from public.csf_matches m where m.season_id = s.id)
         or exists (
           select 1 from public.csf_matches m
            where m.season_id = s.id
              and m.status not in ('validated', 'forfeit', 'cancelled')
         )
       )
  ) then
    return jsonb_build_object('edition', v_edition, 'skipped', 'seasons_open', 'awards', '[]'::jsonb);
  end if;

  perform public.csf_ensure_trophy_catalog();
  select t.id into v_golden from public.csf_trophies t where t.code = 'golden_boot';
  select t.id into v_defence from public.csf_trophies t where t.code = 'best_defence_global';
  if v_golden is null or v_defence is null then
    raise exception 'CSFMMPH: catalogue de distinctions incomplet.' using errcode = 'no_data_found';
  end if;

  with scope as (
    select s.id
      from public.csf_seasons s
      join public.csf_championships c on c.id = s.championship_id
     where s.edition_no = v_edition
        or (
          c.slug in ('week-end-challenge', 'coupe-nouvel-an')
          and s.created_at >= (
            select min(base.created_at) from public.csf_seasons base
             where base.edition_no = v_edition
          )
          and s.created_at <= coalesce((
            select max(base.closed_at) from public.csf_seasons base
             where base.edition_no = v_edition
          ), now())
        )
  )
  select coalesce(array_agg(id), '{}'::uuid[]) into v_seasons from scope;

  perform public.csf_recalc_participation_stats(sid)
    from unnest(v_seasons) as sid;

  v_first := not exists (
    select 1 from public.csf_edition_award_ceremonies c where c.edition_no = v_edition
  );

  delete from public.csf_edition_awards a
   using public.csf_trophies t
   where a.trophy_id = t.id
     and a.edition_no = v_edition
     and t.code in ('golden_boot', 'best_defence_global');

  with totals as (
    select p.member_id,
           sum(coalesce(st.played, 0))::int as played,
           sum(coalesce(st.goals_for, 0))::int as goals_for,
           sum(coalesce(st.goals_against, 0))::int as goals_against,
           count(distinct s.championship_id)::int as competitions
      from public.csf_participations p
      join public.csf_seasons s on s.id = p.season_id
      left join public.csf_participation_stats st on st.participation_id = p.id
     where s.id = any (v_seasons)
       and p.status = 'active'
     group by p.member_id
  ), best as (
    select * from totals
     where played > 0
       and goals_for > 0
       and goals_for = (select max(goals_for) from totals where played > 0)
  )
  insert into public.csf_edition_awards (edition_no, trophy_id, member_id, value, details)
  select v_edition, v_golden, b.member_id, b.goals_for,
         jsonb_build_object(
           'goals', b.goals_for,
           'matches', b.played,
           'competitions', b.competitions,
           'perMatch', round(b.goals_for::numeric / greatest(b.played, 1), 2)
         )
    from best b
  on conflict (edition_no, trophy_id, member_id) do update
    set value = excluded.value, details = excluded.details;

  v_min_played := case when exists (
    select 1
      from (
        select sum(coalesce(st.played, 0))::int as played
          from public.csf_participations p
          join public.csf_seasons s on s.id = p.season_id
          left join public.csf_participation_stats st on st.participation_id = p.id
         where s.id = any (v_seasons)
           and p.status = 'active'
         group by p.member_id
      ) t
     where played >= 3
  ) then 3 else 1 end;

  with totals as (
    select p.member_id,
           sum(coalesce(st.played, 0))::int as played,
           sum(coalesce(st.goals_against, 0))::int as goals_against,
           count(distinct s.championship_id)::int as competitions
      from public.csf_participations p
      join public.csf_seasons s on s.id = p.season_id
      left join public.csf_participation_stats st on st.participation_id = p.id
     where s.id = any (v_seasons)
       and p.status = 'active'
     group by p.member_id
  ), pool as (
    select *, round(goals_against::numeric / greatest(played, 1), 3) as per_match
      from totals
     where played >= v_min_played
  ), best as (
    select * from pool
     where per_match = (select min(per_match) from pool)
  )
  insert into public.csf_edition_awards (edition_no, trophy_id, member_id, value, details)
  select v_edition, v_defence, b.member_id, b.goals_against,
         jsonb_build_object(
           'goalsAgainst', b.goals_against,
           'matches', b.played,
           'competitions', b.competitions,
           'perMatch', b.per_match
         )
    from best b
  on conflict (edition_no, trophy_id, member_id) do update
    set value = excluded.value, details = excluded.details;

  delete from public.csf_member_events e
   where e.event_type = 'honour'
     and e.metadata ->> 'edition_no' = v_edition;

  insert into public.csf_member_events
    (member_id, event_type, label, description, metadata)
  select a.member_id, 'honour',
         t.name || ' — ' || v_edition,
         t.description,
         jsonb_build_object(
           'edition_no', v_edition,
           'trophy', t.code,
           'value', a.value,
           'details', a.details
         )
    from public.csf_edition_awards a
    join public.csf_trophies t on t.id = a.trophy_id
   where a.edition_no = v_edition;

  if v_first then
    insert into public.csf_notifications (member_id, type, title, body, link)
    select a.member_id, 'award',
           t.name || ' — ' || v_edition,
           'Distinction CSFMMPH de la saison.',
           '/csfmmph/trophies'
      from public.csf_edition_awards a
      join public.csf_trophies t on t.id = a.trophy_id
     where a.edition_no = v_edition;
  end if;

  insert into public.csf_edition_award_ceremonies (edition_no, published_at, published_by)
  values (v_edition, now(), (select auth.uid()))
  on conflict (edition_no) do nothing;

  with x as (
    select a.member_id, count(*)::numeric as v
      from public.csf_edition_awards a
      join public.csf_trophies t on t.id = a.trophy_id
     where t.code = 'golden_boot'
     group by a.member_id
  ), best as (
    select * from x order by v desc, member_id asc limit 1
  )
  insert into public.csf_records (code, label, holder_member_id, value, unit, data, computed_at)
  select 'most_golden_boots', 'Plus grand nombre de Souliers d''Or', member_id, v, 'Souliers d''Or', '{}'::jsonb, now()
    from best
  on conflict (code) do update set holder_member_id = excluded.holder_member_id,
    value = excluded.value, data = excluded.data, computed_at = now();

  with x as (
    select a.member_id, count(*)::numeric as v
      from public.csf_edition_awards a
      join public.csf_trophies t on t.id = a.trophy_id
     where t.code = 'best_defence_global'
     group by a.member_id
  ), best as (
    select * from x order by v desc, member_id asc limit 1
  )
  insert into public.csf_records (code, label, holder_member_id, value, unit, data, computed_at)
  select 'most_best_defences', 'Plus grand nombre de meilleures défenses CSFMMPH', member_id, v, 'titres', '{}'::jsonb, now()
    from best
  on conflict (code) do update set holder_member_id = excluded.holder_member_id,
    value = excluded.value, data = excluded.data, computed_at = now();

  select coalesce(jsonb_agg(jsonb_build_object(
           'memberId', a.member_id,
           'code', t.code,
           'name', t.name,
           'value', a.value,
           'details', a.details
         ) order by t.code, a.member_id), '[]'::jsonb)
    into v_awards
    from public.csf_edition_awards a
    join public.csf_trophies t on t.id = a.trophy_id
   where a.edition_no = v_edition;

  perform public.csf_log_audit('edition.awards', 'csf_edition_awards', v_edition,
    '{}'::jsonb, jsonb_build_object('awards', v_awards));

  return jsonb_build_object('edition', v_edition, 'first', v_first, 'awards', v_awards);
end;
$$;
revoke execute on function public.csf_award_edition_honours(text) from public, anon;
grant execute on function public.csf_award_edition_honours(text) to authenticated;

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
           c.slug in ('week-end-challenge', 'coupe-nouvel-an')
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
       and a.edition_no = p_edition_no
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
           'careerTitles', coalesce(c.career_titles, 0),
           'careerHonours', coalesce(c.career_awards, 0) + coalesce(ce.career_edition_awards, 0),
           'legacyTitles', coalesce(l.legacy_titles, 0),
           'legacyHonours', coalesce(l.legacy_honours, 0),
           'items', coalesce(i.items, '[]'::jsonb)
         )), '[]'::jsonb)
    from members m
    left join edition_counts ec on ec.member_id = m.member_id
    left join career c on c.member_id = m.member_id
    left join career_edition ce on ce.member_id = m.member_id
    left join legacy l on l.member_id = m.member_id
    left join items i on i.member_id = m.member_id;
$$;

create or replace function public.csf_ballon_dor_ranking(p_edition_id uuid)
returns table (
  place int,
  member_id uuid,
  nickname text,
  community_code text,
  club text,
  vote_points numeric,
  player_points numeric,
  admin_points numeric,
  rating numeric,
  matches int,
  performance numeric,
  honours numeric,
  score numeric,
  firsts int,
  ballots int
) language plpgsql stable security definer set search_path = '' as $$
declare
  v_status text;
  v_anchor text;
begin
  select e.status, anchor.edition_no into v_status, v_anchor
    from public.csf_ballon_dor_editions e
    left join public.csf_seasons anchor on anchor.id = e.anchor_season_id
   where e.id = p_edition_id;

  if v_status is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;
  if v_status not in ('closed', 'published') and not public.csf_is_principal() then
    raise exception 'CSFMMPH: dépouillement réservé aux ADM principaux avant la clôture.'
      using errcode = 'insufficient_privilege';
  end if;

  return query
  with votes as (
    select v.candidate_member_id as candidate,
           sum((case v.rank when 1 then 5 when 2 then 3 else 1 end) * v.weight) as points,
           sum((case v.rank when 1 then 5 when 2 then 3 else 1 end) * v.weight)
             filter (where v.phase = 'player') as player_points,
           sum((case v.rank when 1 then 5 when 2 then 3 else 1 end) * v.weight)
             filter (where v.phase = 'admin') as admin_points,
           count(*) filter (where v.rank = 1) as firsts,
           count(distinct v.voter_member_id) as ballots
      from public.csf_ballon_dor_votes v
     where v.edition_id = p_edition_id
     group by v.candidate_member_id
  ),
  rolling_season as (
    select distinct on (c2.slug) c2.slug, s.id
      from public.csf_seasons s
      join public.csf_championships c2 on c2.id = s.championship_id
      join public.csf_ballon_dor_editions e on e.id = p_edition_id
     where c2.slug in ('week-end-challenge', 'coupe-nouvel-an')
       and s.created_at <= coalesce(e.closes_at, now())
       and (
         v_anchor is null
         or s.created_at >= (
           select min(base.created_at) from public.csf_seasons base
            where base.edition_no = v_anchor
         )
       )
     order by c2.slug,
              case s.status
                when 'running' then 0
                when 'scheduled' then 1
                when 'registration' then 2
                when 'ready_to_close' then 3
                when 'suspended' then 4
                when 'completed' then 5
                when 'draft' then 6
                else 7
              end,
              coalesce(s.start_date, s.created_at::date) desc,
              s.created_at desc
  ),
  perf as (
    select p.member_id,
           sum(coalesce(st.points, 0) * w.weight)::numeric
             / greatest(sum(coalesce(st.played, 0) * w.weight), 1) as points_per_match,
           sum(coalesce(st.goals_for, 0) * w.weight)::numeric
             / greatest(sum(coalesce(st.played, 0) * w.weight), 1) as goals_for_per_match,
           sum(coalesce(st.goals_against, 0) * w.weight)::numeric
             / greatest(sum(coalesce(st.played, 0) * w.weight), 1) as goals_against_per_match,
           sum(coalesce(st.played, 0) * w.weight)::numeric as weighted_played,
           max(p.club_name_snapshot) as club
      from public.csf_participations p
      join public.csf_seasons s on s.id = p.season_id
      join public.csf_championships c on c.id = s.championship_id
      left join public.csf_season_stats st on st.participation_id = p.id
      cross join lateral (
        select case
          when c.category = 'main'
           and c.kind = 'league'
           and c.name not ilike '%barrage%' then 1.00
          when c.slug = 'week-end-challenge' then 0.45
          when c.slug = 'coupe-nouvel-an' then 0.50
          else 0.00
        end as weight
      ) w
     where p.member_id in (
             select cand.member_id from public.csf_ballon_dor_candidates cand
              where cand.edition_id = p_edition_id
           )
       and w.weight > 0
       and (
         (
           c.category = 'main'
           and c.kind = 'league'
           and c.name not ilike '%barrage%'
           and (v_anchor is null or s.edition_no = v_anchor)
         )
         or (
           c.slug in ('week-end-challenge', 'coupe-nouvel-an')
           and s.id in (select id from rolling_season)
         )
       )
     group by p.member_id
  ),
  base as (
    select cand.member_id,
           m.nickname,
           m.community_code,
           cand.seed_rating,
           cand.seed_matches,
           coalesce(v.points, 0) as vote_points,
           coalesce(v.player_points, 0) as player_points,
           coalesce(v.admin_points, 0) as admin_points,
           coalesce(v.firsts, 0)::int as firsts,
           coalesce(v.ballots, 0)::int as ballots,
           coalesce(pr.club, 'Sans club') as club,
           case
             when coalesce(pr.weighted_played, 0) > 0 then
               round(100.0 * (
                 0.75 * (
                   0.45 * least(1.0, pr.points_per_match / 3.0)
                 + 0.30 * least(1.0, least(pr.goals_for_per_match, 4.0) / 4.0)
                 + 0.25 * least(1.0, greatest(0.0, 1.0 - least(pr.goals_against_per_match, 4.0) / 4.0))
                 )
               + 0.25 * least(1.0, pr.weighted_played / 15.0)
               ), 1)
             else 0
           end as performance,
           coalesce((
             select least(100.0,
               30.0 * coalesce((h ->> 'goldenBoots')::numeric, 0)
             + 20.0 * coalesce((h ->> 'bestDefences')::numeric, 0)
             + 12.0 * coalesce((h ->> 'leagueTopScorers')::numeric, 0)
             + 10.0 * coalesce((h ->> 'leagueBestDefences')::numeric, 0)
             + 10.0 * coalesce((h ->> 'titles')::numeric, 0)
             +  8.0 * coalesce((h ->> 'cups')::numeric, 0)
             +  5.0 * coalesce((h ->> 'mvp')::numeric, 0)
             +  5.0 * coalesce((h ->> 'revelation')::numeric, 0)
             )
               from jsonb_array_elements(
                 public.csf_member_honours(array[cand.member_id], v_anchor)
               ) h
           ), 0) as honours
      from public.csf_ballon_dor_candidates cand
      join public.csf_members m on m.id = cand.member_id
      left join votes v on v.candidate = cand.member_id
      left join perf pr on pr.member_id = cand.member_id
     where cand.edition_id = p_edition_id
  ),
  scored as (
    select b.*,
           100.0 * b.vote_points / greatest(max(b.vote_points) over (), 1) as vote_norm,
           least(100.0, greatest(0.0, (b.seed_rating - 4.0) / 4.0 * 100.0)) as rating_norm
      from base b
  )
  select (row_number() over (
            order by 0.35 * scored.vote_norm + 0.25 * scored.rating_norm
                   + 0.30 * scored.performance + 0.10 * scored.honours desc,
                     scored.vote_points desc, scored.seed_rating desc,
                     scored.performance desc, scored.nickname
          ))::int,
         scored.member_id, scored.nickname, scored.community_code, scored.club,
         round(scored.vote_points, 2), round(scored.player_points, 2), round(scored.admin_points, 2),
         round(scored.seed_rating, 2), scored.seed_matches,
         round(scored.performance, 1), round(scored.honours, 1),
         round(0.35 * scored.vote_norm + 0.25 * scored.rating_norm
             + 0.30 * scored.performance + 0.10 * scored.honours, 2),
         scored.firsts, scored.ballots
    from scored;
end;
$$;

grant execute on function public.csf_ballon_dor_ranking(uuid) to anon, authenticated;

comment on function public.csf_ballon_dor_ranking(uuid) is
  'Classement final : 35 % vote, 25 % note, 30 % performance (Week-end Challenge à 0,45, Coupe du Nouvel An à 0,50), 10 % palmarès.';

commit;
