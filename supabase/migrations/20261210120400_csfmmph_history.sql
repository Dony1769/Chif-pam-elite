-- CSFMMPH — clôture de saison, archives, trophées, records, mémoire.

begin;

create or replace function public.csf_ensure_trophy_catalog()
returns void language sql security definer set search_path = '' as $$
  insert into public.csf_trophies (code, name, description, category) values
    ('champion', 'Champion', 'Titre de champion de la saison.', 'title'),
    ('runner_up', 'Vice-champion', 'Deuxième du classement final.', 'runner_up'),
    ('third_place', 'Troisième place', 'Troisième du classement final.', 'third_place'),
    ('top_scorer', 'Meilleur buteur', 'Plus grand nombre de buts marqués.', 'top_scorer'),
    ('best_attack', 'Meilleure attaque', 'Plus grand nombre de buts marqués.', 'best_attack'),
    ('best_defense', 'Meilleure défense', 'Plus petit nombre de buts encaissés.', 'best_defense')
  on conflict (code) do nothing;
$$;
revoke execute on function public.csf_ensure_trophy_catalog() from public, anon, authenticated;

-- Clôture -------------------------------------------------------------------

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

  select
    (select participation_id from public.csf_season_standings(p_season_id) where "position" = 1),
    (select participation_id from public.csf_season_standings(p_season_id) where "position" = 2),
    (select participation_id from public.csf_season_standings(p_season_id) where "position" = 3)
  into v_champ, v_runner, v_third;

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

-- Records -------------------------------------------------------------------

create or replace function public.csf_recompute_records()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not public.csf_is_principal() then
    raise exception 'CSFMMPH: recalcul réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;

  with x as (
    select a.member_id, count(*)::numeric as v
    from public.csf_trophy_awards a
    join public.csf_trophies t on t.id = a.trophy_id
    where t.category = 'title'
    group by a.member_id
  ), best as (
    select * from x order by v desc, member_id asc limit 1
  )
  insert into public.csf_records (code, label, holder_member_id, value, unit, data, computed_at)
  select 'most_titles', 'Plus grand nombre de titres', member_id, v, 'titres', '{}'::jsonb, now()
  from best
  on conflict (code) do update set holder_member_id = excluded.holder_member_id,
    value = excluded.value, data = excluded.data, computed_at = now();

  with x as (
    select participation_id, sum(wins)::numeric as v
    from public.csf_season_stats group by participation_id
  ), best as (
    select p.member_id, x.v from x
    join public.csf_participations p on p.id = x.participation_id
    order by x.v desc, p.member_id asc limit 1
  )
  insert into public.csf_records (code, label, holder_member_id, value, unit, data, computed_at)
  select 'most_wins', 'Plus grand nombre de victoires', member_id, v, 'victoires', '{}'::jsonb, now()
  from best
  on conflict (code) do update set holder_member_id = excluded.holder_member_id,
    value = excluded.value, data = excluded.data, computed_at = now();

  with x as (
    select participation_id, sum(goals_for)::numeric as v
    from public.csf_season_stats group by participation_id
  ), best as (
    select p.member_id, x.v from x
    join public.csf_participations p on p.id = x.participation_id
    order by x.v desc, p.member_id asc limit 1
  )
  insert into public.csf_records (code, label, holder_member_id, value, unit, data, computed_at)
  select 'most_goals', 'Plus grand nombre de buts', member_id, v, 'buts', '{}'::jsonb, now()
  from best
  on conflict (code) do update set holder_member_id = excluded.holder_member_id,
    value = excluded.value, data = excluded.data, computed_at = now();

  with x as (
    select member_id, count(*)::numeric as v from public.csf_participations group by member_id
  ), best as (
    select * from x order by v desc, member_id asc limit 1
  )
  insert into public.csf_records (code, label, holder_member_id, value, unit, data, computed_at)
  select 'most_participations', 'Plus grand nombre de participations', member_id, v,
         'participations', '{}'::jsonb, now()
  from best
  on conflict (code) do update set holder_member_id = excluded.holder_member_id,
    value = excluded.value, data = excluded.data, computed_at = now();

  with x as (
    select participation_id, sum(wins)::numeric as wins, sum(played)::numeric as played
    from public.csf_season_stats group by participation_id
  ), best as (
    select p.member_id, (x.wins / nullif(x.played, 0) * 100)::numeric as v, x.played
    from x join public.csf_participations p on p.id = x.participation_id
    where x.played >= 20
    order by v desc, x.played desc, p.member_id asc limit 1
  )
  insert into public.csf_records (code, label, holder_member_id, value, unit, data, computed_at)
  select 'best_win_rate', 'Meilleur taux de victoire (20 matchs minimum)', member_id,
         round(v, 2), '%', jsonb_build_object('played', played), now()
  from best
  on conflict (code) do update set holder_member_id = excluded.holder_member_id,
    value = excluded.value, data = excluded.data, computed_at = now();

  with best as (
    select o.participation_id, p.member_id,
           (o.goals_for - o.goals_against)::numeric as v, o.match_id, o.season_id
    from public.csf_match_outcomes o
    join public.csf_participations p on p.id = o.participation_id
    order by v desc, o.validated_at asc limit 1
  )
  insert into public.csf_records
    (code, label, holder_member_id, value, unit, season_id, match_id, data, computed_at)
  select 'biggest_win_margin', 'Plus grande différence de buts sur un match',
         member_id, v, 'buts', season_id, match_id, '{}'::jsonb, now()
  from best
  on conflict (code) do update set holder_member_id = excluded.holder_member_id,
    value = excluded.value, season_id = excluded.season_id, match_id = excluded.match_id,
    data = excluded.data, computed_at = now();

  with o as (select * from public.csf_match_outcomes),
  w as (
    select participation_id, match_id, validated_at, goals_for, goals_against,
      row_number() over (partition by participation_id order by validated_at, match_id) as rn,
      row_number() over (partition by participation_id, (goals_for > goals_against)
                         order by validated_at, match_id) as grp
    from o
  ), streaks as (
    select participation_id, count(*)::numeric as len,
           min(validated_at) as started_at, max(validated_at) as ended_at
    from w where goals_for > goals_against
    group by participation_id, (rn - grp)
  ), best as (
    select s.*, p.member_id from streaks s
    join public.csf_participations p on p.id = s.participation_id
    order by s.len desc, s.participation_id asc limit 1
  )
  insert into public.csf_records (code, label, holder_member_id, value, unit, data, computed_at)
  select 'longest_win_streak', 'Plus longue série de victoires', member_id, len, 'matchs',
         jsonb_build_object('from', started_at, 'to', ended_at), now()
  from best
  on conflict (code) do update set holder_member_id = excluded.holder_member_id,
    value = excluded.value, data = excluded.data, computed_at = now();

  with o as (select * from public.csf_match_outcomes),
  w as (
    select participation_id, match_id, validated_at, goals_for, goals_against,
      row_number() over (partition by participation_id order by validated_at, match_id) as rn,
      row_number() over (partition by participation_id, (goals_for >= goals_against)
                         order by validated_at, match_id) as grp
    from o
  ), streaks as (
    select participation_id, count(*)::numeric as len,
           min(validated_at) as started_at, max(validated_at) as ended_at
    from w where goals_for >= goals_against
    group by participation_id, (rn - grp)
  ), best as (
    select s.*, p.member_id from streaks s
    join public.csf_participations p on p.id = s.participation_id
    order by s.len desc, s.participation_id asc limit 1
  )
  insert into public.csf_records (code, label, holder_member_id, value, unit, data, computed_at)
  select 'longest_unbeaten_streak', 'Plus longue série sans défaite', member_id, len, 'matchs',
         jsonb_build_object('from', started_at, 'to', ended_at), now()
  from best
  on conflict (code) do update set holder_member_id = excluded.holder_member_id,
    value = excluded.value, data = excluded.data, computed_at = now();
end;
$$;
grant execute on function public.csf_recompute_records() to authenticated;

-- Actualités ----------------------------------------------------------------

create or replace function public.csf_save_announcement(
  p_id uuid, p_slug text, p_title text, p_excerpt text, p_body text,
  p_category text default 'official', p_status text default 'draft', p_image_path text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_slug text := lower(btrim(coalesce(p_slug, '')));
begin
  if not public.csf_is_staff() then
    raise exception 'CSFMMPH: réservé aux administrateurs.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_title), '') = '' or coalesce(btrim(p_body), '') = '' then
    raise exception 'CSFMMPH: titre et contenu obligatoires.' using errcode = 'check_violation';
  end if;
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'CSFMMPH: identifiant d''article invalide.' using errcode = 'check_violation';
  end if;
  if p_status not in ('draft', 'published', 'archived') then
    raise exception 'CSFMMPH: statut invalide.' using errcode = 'check_violation';
  end if;
  if p_category not in ('official', 'registration', 'schedule', 'result', 'champion', 'rules', 'statement') then
    raise exception 'CSFMMPH: catégorie invalide.' using errcode = 'check_violation';
  end if;

  if p_id is null then
    insert into public.csf_announcements
      (slug, title, excerpt, body, image_path, category, status, author_id, published_at)
    values
      (v_slug, btrim(p_title), nullif(btrim(coalesce(p_excerpt, '')), ''), p_body,
       p_image_path, p_category, p_status, (select auth.uid()),
       case when p_status = 'published' then now() else null end)
    returning id into v_id;
  else
    update public.csf_announcements
       set slug = v_slug, title = btrim(p_title),
           excerpt = nullif(btrim(coalesce(p_excerpt, '')), ''),
           body = p_body, image_path = p_image_path, category = p_category,
           status = p_status,
           published_at = case when p_status = 'published'
                               then coalesce(published_at, now()) else published_at end
     where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'CSFMMPH: article introuvable.' using errcode = 'no_data_found';
    end if;
  end if;

  perform public.csf_log_audit('announcement.save', 'csf_announcements', v_id::text, null,
    jsonb_build_object('slug', v_slug, 'status', p_status));
  return v_id;
end;
$$;
grant execute on function public.csf_save_announcement(uuid, text, text, text, text, text, text, text)
  to authenticated;

-- Hall of Fame --------------------------------------------------------------

create or replace function public.csf_induct_hall_of_fame(
  p_member_id uuid, p_category text, p_induction_year int, p_justification text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_justification), '') = '' then
    raise exception 'CSFMMPH: justification obligatoire.' using errcode = 'check_violation';
  end if;
  if p_induction_year < 2000 or p_induction_year > extract(year from now())::int + 1 then
    raise exception 'CSFMMPH: année invalide.' using errcode = 'check_violation';
  end if;

  insert into public.csf_hall_of_fame
    (member_id, category, induction_year, justification, approved_by)
  values (p_member_id, btrim(p_category), p_induction_year, btrim(p_justification),
          (select auth.uid()))
  returning id into v_id;

  insert into public.csf_member_events (member_id, event_type, label, description)
  values (p_member_id, 'hall_of_fame', 'Entrée au Hall of Fame', btrim(p_justification));

  perform public.csf_notify(p_member_id, 'honor', 'Hall of Fame',
    'Vous entrez au Hall of Fame de la CSFMMPH.', '/csfmmph/hall-of-fame');
  perform public.csf_log_audit('hall_of_fame.induct', 'csf_hall_of_fame', v_id::text, null,
    jsonb_build_object('member_id', p_member_id, 'category', p_category,
                       'year', p_induction_year), p_justification);
  return v_id;
end;
$$;
grant execute on function public.csf_induct_hall_of_fame(uuid, text, int, text) to authenticated;

commit;
