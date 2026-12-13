-- CSFMMPH — Barrage de la Ligue des Champions.
--
-- La LdC réunit 24 players : les 4 premiers de chaque championnat national
-- (5 × 4 = 20) et les 4 premiers du barrage (10 players, 2 par championnat).
-- Le barrage est une compétition à part : sa saison suit l'édition de la LdC.

begin;

do $$
declare
  v_cl uuid;
  v_barrage uuid;
  v_format uuid;
  v_version uuid;
  v_season record;
  v_rule record;
  v_plan jsonb := jsonb_build_object(
    'version', 2,
    'kind', 'league_single',
    'legacy_kind', 'league_single',
    'cycle_kind', 'league_single',
    'points_win', 3, 'points_draw', 1, 'points_loss', 0, 'forfeit_score', 3,
    'tiebreakers', jsonb_build_array('points', 'h2h', 'h2h_diff', 'goal_diff', 'wins', 'goals_for', 'fewest_conceded'),
    'phases', jsonb_build_array(
      jsonb_build_object('code', 'league', 'name', 'Championnat', 'type', 'league', 'double_round', false)
    )
  );
begin
  select c.id into v_cl
  from public.csf_championships c
  where c.name ~* 'champions' and c.name !~* 'barrage'
  order by c.created_at
  limit 1;
  if v_cl is null then
    return;
  end if;

  select c.id into v_barrage
  from public.csf_championships c
  where c.slug = 'barrage-ligue-des-champions' or c.name ~* 'barrage'
  order by c.created_at
  limit 1;

  if v_barrage is null then
    insert into public.csf_championships (slug, name, short_name, description, status)
    values (
      'barrage-ligue-des-champions',
      'Barrage Ligue des Champions',
      'Barrage LdC',
      'Play-in de la Ligue des Champions : les 4 premiers rejoignent la phase de groupes.',
      'registration_open'
    )
    returning id into v_barrage;
  end if;

  select f.id into v_format
  from public.csf_championship_formats f
  where f.name = 'Cycle · Barrage LdC'
  limit 1;

  if v_format is null then
    insert into public.csf_championship_formats (name, kind, description)
    values ('Cycle · Barrage LdC', 'league_single', 'Format généré par le cycle de saison CSFMMPH.')
    returning id into v_format;
  end if;

  select fv.id into v_version
  from public.csf_format_versions fv
  where fv.format_id = v_format
  order by fv.version desc
  limit 1;

  if v_version is null then
    insert into public.csf_format_versions (format_id, version, settings)
    values (v_format, 1, v_plan)
    returning id into v_version;
  end if;

  for v_season in
    select s.id, s.label, s.edition_no
    from public.csf_seasons s
    where s.championship_id = v_cl
      and s.status in ('draft', 'registration')
      and not exists (
        select 1 from public.csf_seasons b
        where b.championship_id = v_barrage and b.edition_no is not distinct from s.edition_no
      )
  loop
    insert into public.csf_seasons
      (championship_id, label, format_version_id, settings_snapshot, edition_no, phase_count, status)
    values
      (v_barrage, v_season.label, v_version, v_plan, v_season.edition_no, 1, 'registration');

    insert into public.csf_season_registration_settings
      (season_id, min_participants, max_participants, waitlist_enabled, team_selection_enabled,
       allow_duplicate_clubs, auto_accept_applications, requires_approval, notes)
    select b.id, 2, 10, true, false, false, false, true, 'Barrage Ligue des Champions'
    from public.csf_seasons b
    where b.championship_id = v_barrage and b.edition_no is not distinct from v_season.edition_no
    on conflict (season_id) do nothing;

    insert into public.csf_season_phases (season_id, ordinal, code, name, phase_type, settings)
    select b.id, 1, 'league', 'Championnat', 'league',
           jsonb_build_object('code', 'league', 'name', 'Championnat', 'type', 'league', 'double_round', false)
    from public.csf_seasons b
    where b.championship_id = v_barrage and b.edition_no is not distinct from v_season.edition_no
      and not exists (select 1 from public.csf_season_phases p where p.season_id = b.id);
  end loop;

  -- Les places de barrage ne visent plus la LdC mais le barrage.
  for v_rule in
    select r.*
    from public.csf_championship_qualification_rules r
    where r.active
      and r.qualification_type = 'playoff'
      and r.target_championship_id = v_cl
  loop
    insert into public.csf_championship_qualification_rules
      (source_championship_id, position_from, position_to, qualification_type,
       target_championship_id, priority, active, notes)
    values
      (v_rule.source_championship_id, v_rule.position_from, v_rule.position_to, 'direct',
       v_barrage, 20, true, 'Barrage Ligue des Champions')
    on conflict (source_championship_id, position_from, position_to, qualification_type, target_championship_id)
    do update set active = true;

    update public.csf_championship_qualification_rules
       set active = false,
           notes = 'Remplacé par le barrage Ligue des Champions'
     where id = v_rule.id;
  end loop;

  -- Les 4 premiers du barrage rejoignent la LdC.
  insert into public.csf_championship_qualification_rules
    (source_championship_id, position_from, position_to, qualification_type,
     target_championship_id, priority, active, notes)
  values (v_barrage, 1, 4, 'direct', v_cl, 5, true, 'Barrage Ligue des Champions')
  on conflict (source_championship_id, position_from, position_to, qualification_type, target_championship_id)
  do update set active = true;

  perform public.csf_log_audit('champions.barrage', 'csf_championships', v_barrage::text, null,
    jsonb_build_object('champions_league', v_cl, 'qualifiers', 4, 'teams', 10));
end;
$$;

commit;
