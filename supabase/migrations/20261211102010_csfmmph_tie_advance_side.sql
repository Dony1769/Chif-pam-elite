-- CSFMMPH — sens d'alimentation du tableau.
-- Convention du constructeur : la finale occupe le slot 1, les demi-finales 2-3,
-- les quarts 4-7. Le vainqueur d'un slot pair monte côté domicile, un slot impair
-- monte côté extérieur.

begin;

create or replace function public.csf_advance_tie(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_tie public.csf_ties;
  v_legs int;
  v_done int;
  v_agg_home int;
  v_agg_away int;
  v_winner uuid;
  v_loser uuid;
  v_last public.csf_match_results;
  v_next public.csf_ties;
  v_third public.csf_ties;
begin
  select * into v_match from public.csf_matches where id = p_match_id;
  if v_match.id is null or v_match.tie_id is null then
    return;
  end if;
  select * into v_tie from public.csf_ties where id = v_match.tie_id for update;
  if v_tie.id is null then
    return;
  end if;

  select count(*), count(*) filter (where m.status in ('validated', 'forfeit'))
  into v_legs, v_done
  from public.csf_matches m where m.tie_id = v_tie.id;

  select
    coalesce(sum(case when m.home_participation_id = v_tie.home_participation_id
                      then r.home_score else r.away_score end), 0),
    coalesce(sum(case when m.home_participation_id = v_tie.home_participation_id
                      then r.away_score else r.home_score end), 0)
  into v_agg_home, v_agg_away
  from public.csf_matches m
  join public.csf_match_results r on r.match_id = m.id and r.is_current
  where m.tie_id = v_tie.id and m.status in ('validated', 'forfeit');

  update public.csf_ties
     set aggregate_home = v_agg_home,
         aggregate_away = v_agg_away,
         status = case when v_done >= v_legs and v_legs > 0 then 'complete' else 'running' end
   where id = v_tie.id;

  if v_done < v_legs or v_legs = 0 then
    return;
  end if;

  if v_agg_home > v_agg_away then
    v_winner := v_tie.home_participation_id;
  elsif v_agg_home < v_agg_away then
    v_winner := v_tie.away_participation_id;
  else
    select * into v_last from public.csf_match_results r
    join public.csf_matches m on m.id = r.match_id
    where m.tie_id = v_tie.id and r.is_current
    order by m.leg desc limit 1;
    if v_last.home_penalties is not null and v_last.away_penalties is not null
       and v_last.home_penalties <> v_last.away_penalties then
      v_winner := case when v_last.home_penalties > v_last.away_penalties
        then (select home_participation_id from public.csf_matches where id = v_last.match_id)
        else (select away_participation_id from public.csf_matches where id = v_last.match_id) end;
    elsif coalesce((v_tie.settings ->> 'away_goals')::boolean, false) then
      v_winner := null;
    end if;
  end if;

  update public.csf_ties
     set winner_participation_id = v_winner,
         completed_at = case when v_winner is not null then now() else completed_at end
   where id = v_tie.id;

  if v_winner is null then
    return;
  end if;

  select * into v_next from public.csf_ties
  where phase_id = v_tie.phase_id
    and round_no = v_tie.round_no - 1
    and bracket_slot = floor(v_tie.bracket_slot / 2.0)::int
  limit 1;
  if v_next.id is null then
    return;
  end if;
  if exists (
    select 1 from public.csf_matches m
    join public.csf_match_results r on r.match_id = m.id
    where m.tie_id = v_next.id
  ) then
    raise exception 'CSFMMPH: conflit de dépendance, le tour suivant possède déjà un résultat.'
      using errcode = 'check_violation';
  end if;

  if v_tie.bracket_slot % 2 = 0 then
    update public.csf_ties set home_participation_id = v_winner where id = v_next.id;
    update public.csf_matches set home_participation_id = v_winner
      where tie_id = v_next.id and home_participation_id is null;
  else
    update public.csf_ties set away_participation_id = v_winner where id = v_next.id;
    update public.csf_matches set away_participation_id = v_winner
      where tie_id = v_next.id and away_participation_id is null;
  end if;

  if v_tie.round_no = 2 then
    select * into v_third from public.csf_ties
    where phase_id = v_tie.phase_id
      and coalesce((settings ->> 'placement')::boolean, false)
    limit 1;
    if v_third.id is not null
       and not exists (select 1 from public.csf_match_results r
                       join public.csf_matches m on m.id = r.match_id
                       where m.tie_id = v_third.id) then
      v_loser := case when v_winner = v_tie.home_participation_id
                      then v_tie.away_participation_id else v_tie.home_participation_id end;
      if v_tie.bracket_slot % 2 = 0 then
        update public.csf_ties set home_participation_id = v_loser where id = v_third.id;
        update public.csf_matches set home_participation_id = v_loser
          where tie_id = v_third.id and home_participation_id is null;
      else
        update public.csf_ties set away_participation_id = v_loser where id = v_third.id;
        update public.csf_matches set away_participation_id = v_loser
          where tie_id = v_third.id and away_participation_id is null;
      end if;
    end if;
  end if;
end;
$$;
revoke execute on function public.csf_advance_tie(uuid) from public, anon, authenticated;

commit;
