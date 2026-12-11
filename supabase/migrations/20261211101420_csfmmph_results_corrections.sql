-- CSFMMPH — correction et forfait v2.

begin;

create or replace function public.csf_correct_result_v2(
  p_match_id uuid, p_home_score int, p_away_score int, p_reason text,
  p_home_penalties int default null, p_away_penalties int default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_previous public.csf_match_results;
  v_version int;
  v_result uuid;
  v_winner uuid;
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'CSFMMPH: justification obligatoire pour une correction.' using errcode = 'check_violation';
  end if;
  select * into v_match from public.csf_matches where id = p_match_id for update;
  if v_match.id is null then
    raise exception 'CSFMMPH: match introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_match.season_id);
  if v_match.status not in ('validated', 'forfeit', 'disputed') then
    raise exception 'CSFMMPH: match non corrigeable (statut %).', v_match.status using errcode = 'check_violation';
  end if;
  if p_home_score is null or p_away_score is null or p_home_score < 0 or p_away_score < 0 then
    raise exception 'CSFMMPH: score invalide.' using errcode = 'check_violation';
  end if;
  if (p_home_penalties is null) <> (p_away_penalties is null) then
    raise exception 'CSFMMPH: les deux séries de penalties sont requises.' using errcode = 'check_violation';
  end if;

  select * into v_previous from public.csf_match_results
   where match_id = p_match_id and is_current for update;
  update public.csf_match_results set is_current = false
   where match_id = p_match_id and is_current;
  select coalesce(max(version), 0) + 1 into v_version
  from public.csf_match_results where match_id = p_match_id;

  if p_home_score > p_away_score then
    v_winner := v_match.home_participation_id;
  elsif p_home_score < p_away_score then
    v_winner := v_match.away_participation_id;
  elsif p_home_penalties is not null then
    v_winner := case when p_home_penalties > p_away_penalties
                     then v_match.home_participation_id else v_match.away_participation_id end;
  end if;

  insert into public.csf_match_results
    (match_id, version, home_score, away_score, home_penalties, away_penalties,
     is_current, submitted_by, validated_by, validated_at, correction_reason, win_method)
  values (p_match_id, v_version, p_home_score, p_away_score, p_home_penalties, p_away_penalties,
          true, (select auth.uid()), (select auth.uid()), now(), btrim(p_reason),
          case when p_home_penalties is not null then 'penalties'
               when exists (
                 select 1 from public.csf_matches m
                 where m.tie_id = v_match.tie_id and m.id <> p_match_id
               ) then 'aggregate'
               else 'regular' end)
  returning id into v_result;

  update public.csf_matches
     set status = 'validated', winner_participation_id = v_winner, closed_at = now()
   where id = p_match_id;

  perform public.csf_recalc_participation_stats(v_match.season_id);
  perform public.csf_advance_tie(p_match_id);

  perform public.csf_log_audit('match.result.correct', 'csf_matches', p_match_id::text,
    case when v_previous.id is null then null
         else jsonb_build_object('home_score', v_previous.home_score,
                                 'away_score', v_previous.away_score,
                                 'home_penalties', v_previous.home_penalties,
                                 'away_penalties', v_previous.away_penalties) end,
    jsonb_build_object('home_score', p_home_score, 'away_score', p_away_score,
                       'home_penalties', p_home_penalties, 'away_penalties', p_away_penalties,
                       'version', v_version),
    btrim(p_reason));
  return v_result;
end;
$$;
grant execute on function public.csf_correct_result_v2(uuid, int, int, text, int, int) to authenticated;

create or replace function public.csf_declare_forfeit_v2(
  p_match_id uuid, p_winner_participation_id uuid, p_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_score int;
  v_home int;
  v_away int;
  v_version int;
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'CSFMMPH: justification obligatoire.' using errcode = 'check_violation';
  end if;
  select * into v_match from public.csf_matches where id = p_match_id for update;
  if v_match.id is null then
    raise exception 'CSFMMPH: match introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_match.season_id);
  if p_winner_participation_id not in (v_match.home_participation_id, v_match.away_participation_id) then
    raise exception 'CSFMMPH: vainqueur hors match.' using errcode = 'check_violation';
  end if;
  if v_match.status in ('validated', 'forfeit', 'cancelled') then
    raise exception 'CSFMMPH: match déjà clos.' using errcode = 'check_violation';
  end if;

  select coalesce((s.settings_snapshot ->> 'forfeit_score')::int, 3)
  into v_score from public.csf_seasons s where s.id = v_match.season_id;
  v_score := greatest(v_score, 1);

  if p_winner_participation_id = v_match.home_participation_id then
    v_home := v_score; v_away := 0;
  else
    v_home := 0; v_away := v_score;
  end if;

  update public.csf_match_results set is_current = false
   where match_id = p_match_id and is_current;
  select coalesce(max(version), 0) + 1 into v_version
  from public.csf_match_results where match_id = p_match_id;

  insert into public.csf_match_results
    (match_id, version, home_score, away_score, is_current,
     submitted_by, validated_by, validated_at, correction_reason, win_method)
  values (p_match_id, v_version, v_home, v_away, true,
          (select auth.uid()), (select auth.uid()), now(), 'Forfait: ' || btrim(p_reason), 'forfeit');

  update public.csf_matches
     set status = 'forfeit', winner_participation_id = p_winner_participation_id, closed_at = now()
   where id = p_match_id;

  perform public.csf_recalc_participation_stats(v_match.season_id);
  perform public.csf_advance_tie(p_match_id);

  perform public.csf_notify(p.member_id, 'match', 'Forfait enregistré',
    btrim(p_reason), '/csfmmph/matches/' || p_match_id::text)
  from public.csf_participations p
  where p.id in (v_match.home_participation_id, v_match.away_participation_id);

  perform public.csf_log_audit('match.forfeit', 'csf_matches', p_match_id::text, null,
    jsonb_build_object('winner', p_winner_participation_id, 'home_score', v_home,
                       'away_score', v_away), btrim(p_reason));
end;
$$;
grant execute on function public.csf_declare_forfeit_v2(uuid, uuid, text) to authenticated;

commit;
