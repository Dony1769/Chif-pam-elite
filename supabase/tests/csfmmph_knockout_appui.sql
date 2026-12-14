-- CSFMMPH — phase finale en aller-retour et match d'appui.
--
-- Vérifie que le troisième match n'existe que lorsque le cumul des deux
-- manches est à égalité, que la finale reste un match unique et que la
-- correction d'un résultat retire ou recrée l'appui.
--
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_knockout_appui.sql

\set ON_ERROR_STOP on

do $$
declare
  v_admin uuid := '00000000-0000-0000-0000-000000000501';
  v_member uuid;
  v_part uuid;
  v_index int;
begin
  for v_index in 0..16 loop
    v_member := ('00000000-0000-0000-0000-0000000005' || lpad(v_index::text, 2, '0'))::uuid;
    insert into auth.users (id, email)
    values (v_member, 'appui' || v_index || '@test.local')
    on conflict (id) do nothing;
  end loop;

  insert into public.csf_members (id, nickname, community_code)
  values (v_admin, 'KO_ADMIN', 'KO-500')
  on conflict (id) do nothing;
  for v_index in 1..16 loop
    v_member := ('00000000-0000-0000-0000-0000000005' || lpad(v_index::text, 2, '0'))::uuid;
    insert into public.csf_members (id, nickname, community_code)
    values (v_member, 'KO_P' || v_index, 'KO-' || (500 + v_index))
    on conflict (id) do nothing;
  end loop;

  insert into public.csf_admin_assignments (member_id, role)
  select v_admin, 'principal'
  where not exists (
    select 1 from public.csf_admin_assignments
    where member_id = v_admin and role = 'principal' and revoked_at is null
  );
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000501';

do $$
declare
  v_champ uuid := '00000000-0000-0000-0000-000000000601';
  v_season uuid := '00000000-0000-0000-0000-000000000602';
  v_phase uuid := '00000000-0000-0000-0000-000000000603';
  v_parts uuid[] := '{}';
  v_fixtures jsonb := '[]'::jsonb;
  v_slot int;
  v_leg int;
  v_match uuid;
  v_appui uuid;
  v_home uuid;
  v_away uuid;
  v_winner uuid;
  v_agg_home int;
  v_agg_away int;
  v_count int;
  v_label text;
  v_status text;
begin
  insert into public.csf_championships (id, slug, name, kind, category)
  values (v_champ, 'ko-appui-test', 'CSFMMPH Ligue des Champions', 'cup', 'main');

  insert into public.csf_seasons (id, championship_id, label, settings_snapshot, status)
  values (v_season, v_champ, 'Saison appui', '{
    "version": 2, "kind": "custom",
    "phases": [
      {"code": "groupes", "type": "group", "groups": 6, "qualifiers_per_group": 2},
      {"code": "phase_finale", "type": "knockout", "two_legged": true}
    ]
  }'::jsonb, 'running');

  insert into public.csf_season_phases (id, season_id, ordinal, code, name, phase_type, settings)
  values (v_phase, v_season, 2, 'phase_finale', 'Huitièmes de finale', 'knockout',
          '{"two_legged": true}'::jsonb);

  for v_index in 1..16 loop
    v_parts := v_parts || ('00000000-0000-0000-0000-0000000007' || lpad(v_index::text, 2, '0'))::uuid;
    insert into public.csf_participations (id, season_id, member_id, display_name)
    values (v_parts[v_index], v_season,
            ('00000000-0000-0000-0000-0000000005' || lpad(v_index::text, 2, '0'))::uuid,
            'Player ' || v_index);
  end loop;
  update public.csf_seasons set participant_count = 16 where id = v_season;

  -- Huitièmes en aller-retour, puis quarts, demies et finale.
  for v_index in 0..7 loop
    v_slot := 8 + v_index;
    v_home := v_parts[v_index * 2 + 1];
    v_away := v_parts[v_index * 2 + 2];
    v_fixtures := v_fixtures || jsonb_build_array(
      jsonb_build_object('round_label', 'Huitièmes de finale', 'round_no', 4, 'bracket_slot', v_slot,
                         'leg', 1, 'home_participation_id', v_home, 'away_participation_id', v_away),
      jsonb_build_object('round_label', 'Huitièmes de finale (retour)', 'round_no', 4, 'bracket_slot', v_slot,
                         'leg', 2, 'home_participation_id', v_away, 'away_participation_id', v_home));
  end loop;
  for v_index in 0..3 loop
    v_slot := 4 + v_index;
    v_fixtures := v_fixtures || jsonb_build_array(
      jsonb_build_object('round_label', 'Quarts de finale', 'round_no', 3, 'bracket_slot', v_slot, 'leg', 1),
      jsonb_build_object('round_label', 'Quarts de finale (retour)', 'round_no', 3, 'bracket_slot', v_slot, 'leg', 2));
  end loop;
  for v_index in 0..1 loop
    v_slot := 2 + v_index;
    v_fixtures := v_fixtures || jsonb_build_array(
      jsonb_build_object('round_label', 'Demi-finales', 'round_no', 2, 'bracket_slot', v_slot, 'leg', 1),
      jsonb_build_object('round_label', 'Demi-finales (retour)', 'round_no', 2, 'bracket_slot', v_slot, 'leg', 2));
  end loop;
  v_fixtures := v_fixtures || jsonb_build_array(
    jsonb_build_object('round_label', 'Finale', 'round_no', 1, 'bracket_slot', 1, 'leg', 1));

  perform public.csf_add_knockout_fixtures(v_season, v_fixtures);

  select count(*) into v_count from public.csf_matches where season_id = v_season;
  if v_count <> 29 then
    raise exception 'ECHEC: 29 matchs attendus, % générés.', v_count;
  end if;
  select count(*) into v_count from public.csf_ties where phase_id = v_phase;
  if v_count <> 15 then
    raise exception 'ECHEC: 15 confrontations attendues, % créées.', v_count;
  end if;
  select count(*) into v_count from public.csf_matches where season_id = v_season and leg = 3;
  if v_count <> 0 then
    raise exception 'ECHEC: aucun match d''appui ne doit exister à la génération.';
  end if;
  raise notice 'OK — 29 matchs, 15 confrontations, aucun appui';

  -- 1. Cumul décisif : pas d'appui.
  select m.id into v_match from public.csf_matches m
   where m.season_id = v_season and m.bracket_slot = 8 and m.leg = 1;
  perform public.csf_submit_result_v2(v_match, 2, 0, null, null);
  perform public.csf_validate_result_v2(v_match);
  select m.id into v_match from public.csf_matches m
   where m.season_id = v_season and m.bracket_slot = 8 and m.leg = 2;
  perform public.csf_submit_result_v2(v_match, 1, 1, null, null);
  perform public.csf_validate_result_v2(v_match);

  select t.winner_participation_id, t.aggregate_home, t.aggregate_away
    into v_winner, v_agg_home, v_agg_away
  from public.csf_ties t where t.phase_id = v_phase and t.bracket_slot = 8;
  if v_winner <> v_parts[1] or v_agg_home <> 3 or v_agg_away <> 1 then
    raise exception 'ECHEC: cumul 3-1 et vainqueur Player 1 attendus (%, %-%).', v_winner, v_agg_home, v_agg_away;
  end if;
  select count(*) into v_count from public.csf_matches where season_id = v_season and leg = 3;
  if v_count <> 0 then
    raise exception 'ECHEC: appui créé alors que le cumul est décisif.';
  end if;
  raise notice 'OK — manche retour nulle acceptée sans penalties, cumul 3-1';

  -- 2. Cumul à égalité : l'appui est créé et reste ouvert.
  select m.id into v_match from public.csf_matches m
   where m.season_id = v_season and m.bracket_slot = 9 and m.leg = 1;
  perform public.csf_submit_result_v2(v_match, 1, 1, null, null);
  perform public.csf_validate_result_v2(v_match);
  select m.id into v_match from public.csf_matches m
   where m.season_id = v_season and m.bracket_slot = 9 and m.leg = 2;
  perform public.csf_submit_result_v2(v_match, 2, 2, null, null);
  perform public.csf_validate_result_v2(v_match);

  select m.id, m.home_participation_id, m.away_participation_id, m.round_label
    into v_appui, v_home, v_away, v_label
  from public.csf_matches m
  where m.season_id = v_season and m.leg = 3;
  if v_appui is null then
    raise exception 'ECHEC: match d''appui attendu après un cumul à égalité.';
  end if;
  if v_home <> v_parts[3] or v_away <> v_parts[4] then
    raise exception 'ECHEC: domicile de l''appui incorrect.';
  end if;
  select status into v_status from public.csf_ties where phase_id = v_phase and bracket_slot = 9;
  if v_status <> 'running' then
    raise exception 'ECHEC: la confrontation doit rester ouverte (%).', v_status;
  end if;
  select match_count into v_count from public.csf_seasons where id = v_season;
  if v_count <> 30 then
    raise exception 'ECHEC: match_count 30 attendu (%).', v_count;
  end if;
  raise notice 'OK — appui créé au bon moment, confrontation ouverte';

  -- 3. Un appui nul exige des tirs au but.
  perform public.csf_submit_result_v2(v_appui, 1, 1, null, null);
  begin
    perform public.csf_validate_result_v2(v_appui);
    raise exception 'ECHEC: appui nul sans penalties accepté.';
  exception when check_violation then
    null;
  end;
  raise notice 'OK — appui nul sans penalties refusé';

  -- 4. Une correction qui rend le cumul décisif retire l'appui.
  select m.id into v_match from public.csf_matches m
   where m.season_id = v_season and m.bracket_slot = 9 and m.leg = 1;
  perform public.csf_correct_result_v2(v_match, 2, 0, 'Correction test', null, null);
  select count(*) into v_count from public.csf_matches where season_id = v_season and leg = 3;
  if v_count <> 0 then
    raise exception 'ECHEC: appui conservé malgré un cumul décisif.';
  end if;
  select match_count into v_count from public.csf_seasons where id = v_season;
  if v_count <> 29 then
    raise exception 'ECHEC: match_count 29 attendu après retrait (%).', v_count;
  end if;
  raise notice 'OK — appui retiré quand le cumul devient décisif';

  -- 5. Retour à l'égalité : appui recréé puis validé.
  perform public.csf_correct_result_v2(v_match, 1, 1, 'Retour à l''égalité', null, null);
  select m.id into v_appui from public.csf_matches m
   where m.season_id = v_season and m.leg = 3;
  if v_appui is null then
    raise exception 'ECHEC: appui non recréé après retour à l''égalité.';
  end if;
  perform public.csf_submit_result_v2(v_appui, 3, 1, null, null);
  perform public.csf_validate_result_v2(v_appui);
  select winner_participation_id into v_winner
  from public.csf_ties where phase_id = v_phase and bracket_slot = 9;
  if v_winner <> v_parts[3] then
    raise exception 'ECHEC: Player 3 doit être vainqueur après l''appui.';
  end if;
  raise notice 'OK — appui recréé puis décisif';

  -- 6. Tirs au but sur la manche retour quand le cumul est nul.
  select m.id into v_match from public.csf_matches m
   where m.season_id = v_season and m.bracket_slot = 12 and m.leg = 1;
  perform public.csf_submit_result_v2(v_match, 0, 0, 4, 3);
  perform public.csf_validate_result_v2(v_match);
  select m.id into v_match from public.csf_matches m
   where m.season_id = v_season and m.bracket_slot = 12 and m.leg = 2;
  perform public.csf_submit_result_v2(v_match, 0, 0, 5, 4);
  perform public.csf_validate_result_v2(v_match);
  select winner_participation_id into v_winner
  from public.csf_ties where phase_id = v_phase and bracket_slot = 12;
  if v_winner <> v_parts[10] then
    raise exception 'ECHEC: Player 10 doit passer aux tirs au but.';
  end if;
  raise notice 'OK — cumul nul départagé aux tirs au but, sans appui';

  -- 7. Fin du tableau : les côtés du tour suivant respectent l'aller-retour.
  for v_slot in 10..15 loop
    if v_slot = 12 then continue; end if;
    select m.id into v_match from public.csf_matches m
     where m.season_id = v_season and m.bracket_slot = v_slot and m.leg = 1;
    perform public.csf_submit_result_v2(v_match, 2, 0, null, null);
    perform public.csf_validate_result_v2(v_match);
    select m.id into v_match from public.csf_matches m
     where m.season_id = v_season and m.bracket_slot = v_slot and m.leg = 2;
    perform public.csf_submit_result_v2(v_match, 0, 1, null, null);
    perform public.csf_validate_result_v2(v_match);
  end loop;

  select m.home_participation_id, m.away_participation_id into v_home, v_away
  from public.csf_matches m
  where m.season_id = v_season and m.bracket_slot = 4 and m.leg = 1;
  if v_home <> v_parts[1] or v_away <> v_parts[3] then
    raise exception 'ECHEC: quart de finale mal alimenté (aller).';
  end if;
  select m.home_participation_id, m.away_participation_id into v_home, v_away
  from public.csf_matches m
  where m.season_id = v_season and m.bracket_slot = 4 and m.leg = 2;
  if v_home <> v_parts[3] or v_away <> v_parts[1] then
    raise exception 'ECHEC: quart de finale mal alimenté (retour).';
  end if;
  raise notice 'OK — manche retour inversée à chaque tour';

  for v_slot in 4..7 loop
    select m.id into v_match from public.csf_matches m
     where m.season_id = v_season and m.bracket_slot = v_slot and m.leg = 1;
    perform public.csf_submit_result_v2(v_match, 1, 0, null, null);
    perform public.csf_validate_result_v2(v_match);
    select m.id into v_match from public.csf_matches m
     where m.season_id = v_season and m.bracket_slot = v_slot and m.leg = 2;
    perform public.csf_submit_result_v2(v_match, 0, 0, null, null);
    perform public.csf_validate_result_v2(v_match);
  end loop;
  for v_slot in 2..3 loop
    select m.id into v_match from public.csf_matches m
     where m.season_id = v_season and m.bracket_slot = v_slot and m.leg = 1;
    perform public.csf_submit_result_v2(v_match, 1, 0, null, null);
    perform public.csf_validate_result_v2(v_match);
    select m.id into v_match from public.csf_matches m
     where m.season_id = v_season and m.bracket_slot = v_slot and m.leg = 2;
    perform public.csf_submit_result_v2(v_match, 0, 0, null, null);
    perform public.csf_validate_result_v2(v_match);
  end loop;
  select count(*) into v_count from public.csf_matches where season_id = v_season and leg = 3;
  if v_count <> 1 then
    raise exception 'ECHEC: un seul appui attendu sur toute la compétition (%).', v_count;
  end if;

  -- 8. La finale reste un match unique et se décide sur le terrain.
  select count(*) into v_count from public.csf_matches where season_id = v_season and bracket_slot = 1;
  if v_count <> 1 then
    raise exception 'ECHEC: la finale doit rester un match unique.';
  end if;
  select m.id into v_match from public.csf_matches m
   where m.season_id = v_season and m.bracket_slot = 1;
  perform public.csf_submit_result_v2(v_match, 1, 1, null, null);
  begin
    perform public.csf_validate_result_v2(v_match);
    raise exception 'ECHEC: finale nulle sans penalties acceptée.';
  exception when check_violation then
    null;
  end;
  perform public.csf_submit_result_v2(v_match, 2, 1, null, null);
  perform public.csf_validate_result_v2(v_match);
  select winner_participation_id into v_winner from public.csf_matches where id = v_match;
  raise notice 'OK — finale en match unique';

  -- 9. Clôture : le champion vient de la finale.
  perform public.csf_close_season_v2(v_season);
  select champion_participation_id into v_home from public.csf_seasons where id = v_season;
  if v_home <> v_winner then
    raise exception 'ECHEC: champion incohérent avec la finale.';
  end if;
  raise notice 'OK — champion issu de la finale, saison archivée';
end $$;
