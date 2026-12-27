-- CSFMMPH — palmarès de la saison : pas de distinction mondiale avant la fin
-- de la saison principale, et séparation entre le palmarès du site et les
-- titres historiques antérieurs.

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
          c.slug = 'week-end-challenge'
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

delete from public.csf_edition_awards a
 using public.csf_trophies t
 where a.trophy_id = t.id
   and t.code in ('golden_boot', 'best_defence_global')
   and not exists (
     select 1
       from public.csf_seasons s
       join public.csf_championships c on c.id = s.championship_id
      where s.edition_no = a.edition_no
        and c.category = 'main'
   );

delete from public.csf_member_events e
 where e.event_type = 'honour'
   and e.metadata ->> 'trophy' in ('golden_boot', 'best_defence_global')
   and not exists (
     select 1
       from public.csf_seasons s
       join public.csf_championships c on c.id = s.championship_id
      where s.edition_no = e.metadata ->> 'edition_no'
        and c.category = 'main'
   );

delete from public.csf_edition_award_ceremonies c
 where not exists (
   select 1
     from public.csf_seasons s
     join public.csf_championships ch on ch.id = s.championship_id
    where s.edition_no = c.edition_no
      and ch.category = 'main'
 );

delete from public.csf_records where code in ('most_golden_boots', 'most_best_defences');

commit;
