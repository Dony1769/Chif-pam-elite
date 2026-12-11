-- CSFMMPH — archive sportive v2.

begin;

create or replace function public.csf_season_archive_payload(p_season_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'version', 2,
    'season', (
      select jsonb_build_object(
        'id', s.id, 'label', s.label, 'championship_id', s.championship_id,
        'championship_name', c.name, 'championship_kind', c.kind,
        'start_date', s.start_date, 'end_date', s.end_date,
        'format', s.settings_snapshot, 'edition_no', s.edition_no
      )
      from public.csf_seasons s
      join public.csf_championships c on c.id = s.championship_id
      where s.id = p_season_id
    ),
    'champion', (select champion_participation_id from public.csf_seasons where id = p_season_id),
    'runner_up', (select runner_up_participation_id from public.csf_seasons where id = p_season_id),
    'third_place', (select third_place_participation_id from public.csf_seasons where id = p_season_id),
    'phases', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'ordinal', p.ordinal, 'code', p.code, 'name', p.name,
        'type', p.phase_type, 'status', p.status, 'settings', p.settings
      ) order by p.ordinal)
      from public.csf_season_phases p where p.season_id = p_season_id
    ), '[]'::jsonb),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'phase_id', g.phase_id, 'code', g.code,
        'name', g.name, 'ordinal', g.ordinal
      ) order by g.ordinal)
      from public.csf_phase_groups g
      join public.csf_season_phases p on p.id = g.phase_id
      where p.season_id = p_season_id
    ), '[]'::jsonb),
    'phase_standings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'phase_id', p.id, 'phase_code', p.code, 'phase_type', p.phase_type,
        'rows', coalesce((select jsonb_agg(to_jsonb(st)) from public.csf_phase_standings(p.id) st), '[]'::jsonb)
      ) order by p.ordinal)
      from public.csf_season_phases p where p.season_id = p_season_id
    ), '[]'::jsonb),
    'ties', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.round_no, t.bracket_slot)
      from public.csf_ties t
      join public.csf_season_phases p on p.id = t.phase_id
      where p.season_id = p_season_id
    ), '[]'::jsonb),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'stage', m.stage, 'round', m.round_label, 'round_no', m.round_no,
        'matchday', m.matchday, 'group', m.group_name, 'bracket_slot', m.bracket_slot,
        'leg', m.leg, 'home', m.home_participation_id, 'away', m.away_participation_id,
        'home_score', r.home_score, 'away_score', r.away_score,
        'home_penalties', r.home_penalties, 'away_penalties', r.away_penalties,
        'win_method', r.win_method, 'status', m.status, 'validated_at', r.validated_at
      ) order by m.round_no nulls last, m.matchday nulls last, m.bracket_slot nulls last, m.id)
      from public.csf_matches m
      left join public.csf_match_results r on r.match_id = m.id and r.is_current
      where m.season_id = p_season_id
    ), '[]'::jsonb),
    'participations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'member_id', p.member_id, 'display_name', p.display_name,
        'club_id', p.club_id, 'club_name', p.club_name_snapshot,
        'club_short_name', p.club_short_name_snapshot, 'club_logo', p.club_logo_path_snapshot,
        'entry_source', p.entry_source, 'status', p.status
      ) order by p.id)
      from public.csf_participations p where p.season_id = p_season_id
    ), '[]'::jsonb),
    'final_ranking', coalesce((
      select jsonb_agg(to_jsonb(fr) order by fr."position")
      from public.csf_season_final_ranking fr where fr.season_id = p_season_id
    ), '[]'::jsonb),
    'awards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'trophy', t.code, 'category', t.category, 'member', a.member_id,
        'participation', a.participation_id, 'awarded_at', a.awarded_at
      ) order by t.code, a.member_id)
      from public.csf_trophy_awards a
      join public.csf_trophies t on t.id = a.trophy_id
      where a.season_id = p_season_id
    ), '[]'::jsonb),
    'qualifications', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'member_id', q.member_id, 'final_position', q.final_position,
        'type', q.qualification_type, 'target_championship_id', q.target_championship_id,
        'target_season_id', q.target_season_id, 'status', q.status,
        'rule', q.rule_snapshot
      ))
      from public.csf_qualifications q where q.source_season_id = p_season_id
    ), '[]'::jsonb),
    'generated_at', now()
  );
$$;
revoke all on function public.csf_season_archive_payload(uuid) from public, anon, authenticated;

commit;
