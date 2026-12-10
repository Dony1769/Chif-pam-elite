-- CSFMMPH — soumission et validation des résultats v2.

begin;

create or replace function public.csf_submit_result_v2(
  p_match_id uuid, p_home_score int, p_away_score int,
  p_home_penalties int default null, p_away_penalties int default null,
  p_win_method text default 'regular'
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_version int;
  v_result uuid;
begin
  select * into v_match from public.csf_matches where id = p_match_id for update;
  if v_match.id is null then
    raise exception 'CSFMMPH: match introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_match.season_id);
  if v_match.status not in ('scheduled', 'pending', 'live', 'submitted', 'disputed') then
    raise exception 'CSFMMPH: match non saisissable (statut %).', v_match.status using errcode = 'check_violation';
  end if;
  if v_match.home_participation_id is null or v_match.away_participation_id is null then
    raise exception 'CSFMMPH: participants non déterminés.' using errcode = 'check_violation';
  end if;
  if p_home_score is null or p_away_score is null or p_home_score < 0 or p_away_score < 0 then
    raise exception 'CSFMMPH: score invalide.' using errcode = 'check_violation';
  end if;
  if (p_home_penalties is null) <> (p_away_penalties is null) then
    raise exception 'CSFMMPH: les deux séries de penalties sont requises.' using errcode = 'check_violation';
  end if;
  if p_home_penalties is not null and (p_home_penalties < 0 or p_away_penalties < 0) then
    raise exception 'CSFMMPH: penalties invalides.' using errcode = 'check_violation';
  end if;

  update public.csf_match_results set is_current = false
   where match_id = p_match_id and is_current;
  select coalesce(max(version), 0) + 1 into v_version
  from public.csf_match_results where match_id = p_match_id;

  insert into public.csf_match_results
    (match_id, version, home_score, away_score, home_penalties, away_penalties,
     is_current, submitted_by, win_method)
  values (p_match_id, v_version, p_home_score, p_away_score,
          p_home_penalties, p_away_penalties, true, (select auth.uid()),
          case when p_home_penalties is not null then 'penalties' else coalesce(p_win_method, 'regular') end)
  returning id into v_result;

  update public.csf_matches set status = 'submitted', closed_at = null where id = p_match_id;

  perform public.csf_notify(p.member_id, 'match', 'Résultat soumis',
    'Un résultat est en attente de validation.', '/csfmmph/matches/' || p_match_id::text)
  from public.csf_participations p
  where p.id in (v_match.home_participation_id, v_match.away_participation_id);

  perform public.csf_log_audit('match.result.submit', 'csf_matches', p_match_id::text, null,
    jsonb_build_object('home_score', p_home_score, 'away_score', p_away_score,
                       'home_penalties', p_home_penalties, 'away_penalties', p_away_penalties,
                       'version', v_version));
  return v_result;
end;
$$;
grant execute on function public.csf_submit_result_v2(uuid, int, int, int, int, text) to authenticated;

create or replace function public.csf_validate_result_v2(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_result public.csf_match_results;
  v_tie public.csf_ties;
  v_phase public.csf_season_phases;
  v_winner uuid;
  v_agg_home int;
  v_agg_away int;
  v_legs int;
  v_method text;
begin
  select * into v_match from public.csf_matches where id = p_match_id for update;
  if v_match.id is null then
    raise exception 'CSFMMPH: match introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_match.season_id);
  select * into v_result from public.csf_match_results
   where match_id = p_match_id and is_current for update;
  if v_result.id is null then
    raise exception 'CSFMMPH: aucun résultat à valider.' using errcode = 'no_data_found';
  end if;
  if v_result.validated_at is not null then
    raise exception 'CSFMMPH: résultat déjà validé.' using errcode = 'check_violation';
  end if;

  if v_match.tie_id is not null then
    select * into v_tie from public.csf_ties where id = v_match.tie_id;
    select count(*) into v_legs from public.csf_matches where tie_id = v_tie.id;
  else
    v_legs := 1;
  end if;

  if v_result.home_score = v_result.away_score
     and v_match.stage in ('knockout', 'playoff', 'placement') then
    if v_legs = 1 or v_match.leg >= v_legs then
      if v_result.home_penalties is null or v_result.away_penalties is null then
        raise exception 'CSFMMPH: un score nul en phase éliminatoire exige des penalties.'
          using errcode = 'check_violation';
      end if;
      if v_result.home_penalties = v_result.away_penalties then
        raise exception 'CSFMMPH: les penalties ne peuvent pas être égaux.' using errcode = 'check_violation';
      end if;
    end if;
  elsif v_result.home_penalties is not null then
    raise exception 'CSFMMPH: penalties interdits sur un score non nul.' using errcode = 'check_violation';
  end if;

  v_method := case
    when v_result.home_penalties is not null then 'penalties'
    when v_legs > 1 then 'aggregate'
    else 'regular' end;

  if v_result.home_score > v_result.away_score then
    v_winner := v_match.home_participation_id;
  elsif v_result.home_score < v_result.away_score then
    v_winner := v_match.away_participation_id;
  elsif v_result.home_penalties is not null then
    v_winner := case when v_result.home_penalties > v_result.away_penalties
                     then v_match.home_participation_id else v_match.away_participation_id end;
  end if;

  update public.csf_match_results
     set validated_by = (select auth.uid()), validated_at = now(), win_method = v_method
   where id = v_result.id;

  update public.csf_matches
     set status = 'validated', winner_participation_id = v_winner, closed_at = now()
   where id = p_match_id;

  perform public.csf_recalc_participation_stats(v_match.season_id);
  perform public.csf_advance_tie(p_match_id);

  perform public.csf_notify(p.member_id, 'match', 'Résultat validé',
    'Le résultat du match est officiel.', '/csfmmph/matches/' || p_match_id::text)
  from public.csf_participations p
  where p.id in (v_match.home_participation_id, v_match.away_participation_id);

  perform public.csf_log_audit('match.result.validate', 'csf_matches', p_match_id::text,
    jsonb_build_object('result_id', v_result.id),
    jsonb_build_object('home_score', v_result.home_score, 'away_score', v_result.away_score,
                       'winner', v_winner, 'method', v_method));
end;
$$;
grant execute on function public.csf_validate_result_v2(uuid) to authenticated;

commit;
