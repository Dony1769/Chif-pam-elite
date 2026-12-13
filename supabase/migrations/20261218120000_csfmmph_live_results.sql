-- CSFMMPH — résultat provisoire : le match reste « ouvert » tant qu'il n'est pas terminé.
--
-- Trois états lisibles pour un match :
--   en attente (scheduled / pending / postponed) : pas encore joué ;
--   ouvert     (live)                            : score saisi, match en cours, modifiable ;
--   terminé    (validated / forfeit)             : résultat officiel, compté au classement.
--
-- Le statut `submitted` reste utilisé pour un résultat soumis qui attend validation.
-- Aucun résultat provisoire n'est compté : les classements ne lisent que `validated_at`.

begin;

create or replace function public.csf_save_live_result(
  p_match_id uuid, p_home_score int, p_away_score int,
  p_home_penalties int default null, p_away_penalties int default null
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
     is_current, submitted_by)
  values (p_match_id, v_version, p_home_score, p_away_score,
          p_home_penalties, p_away_penalties, true, (select auth.uid()))
  returning id into v_result;

  update public.csf_matches set status = 'live', closed_at = null, winner_participation_id = null
   where id = p_match_id;

  perform public.csf_log_audit('match.result.live', 'csf_matches', p_match_id::text, null,
    jsonb_build_object('home_score', p_home_score, 'away_score', p_away_score,
                       'home_penalties', p_home_penalties, 'away_penalties', p_away_penalties,
                       'version', v_version));
  return v_result;
end;
$$;
grant execute on function public.csf_save_live_result(uuid, int, int, int, int) to authenticated;

commit;
