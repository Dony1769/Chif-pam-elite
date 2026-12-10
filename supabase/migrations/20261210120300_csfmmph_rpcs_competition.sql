-- CSFMMPH — matchs, classements, forfaits, contestations.

begin;

-- Résultats validés, vus comme des lignes par participant --------------------

create or replace view public.csf_match_outcomes
with (security_invoker = true)
as
select
  m.season_id, m.id as match_id,
  m.home_participation_id as participation_id,
  m.away_participation_id as opponent_id,
  r.home_score as goals_for, r.away_score as goals_against,
  m.scheduled_at, r.validated_at
from public.csf_matches m
join public.csf_match_results r on r.match_id = m.id and r.is_current
where m.status in ('validated', 'forfeit')
  and m.home_participation_id is not null
  and m.away_participation_id is not null
union all
select
  m.season_id, m.id,
  m.away_participation_id,
  m.home_participation_id,
  r.away_score, r.home_score,
  m.scheduled_at, r.validated_at
from public.csf_matches m
join public.csf_match_results r on r.match_id = m.id and r.is_current
where m.status in ('validated', 'forfeit')
  and m.home_participation_id is not null
  and m.away_participation_id is not null;

grant select on public.csf_match_outcomes to anon, authenticated;

-- Classement ----------------------------------------------------------------

create or replace function public.csf_season_standings(p_season_id uuid)
returns table (
  "position" int, participation_id uuid, member_id uuid, nickname text,
  community_code text, display_name text, logo_path text,
  played int, wins int, draws int, losses int,
  goals_for int, goals_against int, goal_diff int, points int, h2h_points int
)
language sql stable security invoker as $$
with cfg as (
  select
    coalesce((s.settings_snapshot ->> 'points_win')::int, 3) as pw,
    coalesce((s.settings_snapshot ->> 'points_draw')::int, 1) as pd,
    coalesce((s.settings_snapshot ->> 'points_loss')::int, 0) as pl,
    coalesce(s.settings_snapshot -> 'tiebreakers',
      '["points","h2h","goal_diff","goals_for","wins"]'::jsonb) as tb
  from public.csf_seasons s where s.id = p_season_id
),
parts as (
  select p.id, p.member_id, m.nickname, m.community_code, p.display_name,
         a.storage_path as logo_path
  from public.csf_participations p
  join public.csf_members m on m.id = p.member_id
  left join public.csf_participation_assets a on a.id = p.logo_asset_id
  where p.season_id = p_season_id and p.status = 'active'
),
agg as (
  select parts.id,
    count(o.match_id)::int as played,
    count(*) filter (where o.goals_for > o.goals_against)::int as wins,
    count(*) filter (where o.goals_for = o.goals_against)::int as draws,
    count(*) filter (where o.goals_for < o.goals_against)::int as losses,
    coalesce(sum(o.goals_for), 0)::int as goals_for,
    coalesce(sum(o.goals_against), 0)::int as goals_against
  from parts
  left join public.csf_match_outcomes o
    on o.participation_id = parts.id and o.season_id = p_season_id
  group by parts.id
),
scored as (
  select parts.*, agg.played, agg.wins, agg.draws, agg.losses,
         agg.goals_for, agg.goals_against,
         (agg.wins * cfg.pw + agg.draws * cfg.pd + agg.losses * cfg.pl)::int as pts
  from parts join agg on agg.id = parts.id cross join cfg
),
h2h as (
  select s.id,
    coalesce((
      select sum(case when o.goals_for > o.goals_against then 3
                      when o.goals_for = o.goals_against then 1 else 0 end)
      from public.csf_match_outcomes o
      join scored s2 on s2.id = o.opponent_id
      where o.participation_id = s.id and o.season_id = p_season_id and s2.pts = s.pts
    ), 0)::int as h2h_points
  from scored s
),
keyed as (
  select s.*, h.h2h_points,
    (
      select array_agg(
        case t.value
          when 'points' then s.pts::numeric
          when 'h2h' then h.h2h_points::numeric
          when 'goal_diff' then (s.goals_for - s.goals_against)::numeric
          when 'goals_for' then s.goals_for::numeric
          when 'wins' then s.wins::numeric
          when 'fewest_conceded' then (-s.goals_against)::numeric
          else 0::numeric
        end
        order by t.ord
      )
      from jsonb_array_elements_text(
        coalesce((select tb from cfg), '["points","h2h","goal_diff","goals_for","wins"]'::jsonb)
      ) with ordinality as t(value, ord)
    ) as sort_key
  from scored s join h2h h on h.id = s.id
),
ranked as (
  select k.*, row_number() over (order by k.sort_key desc, lower(k.nickname) asc) as pos
  from keyed k
)
select pos::int as "position", id, member_id, nickname, community_code, display_name, logo_path,
       played, wins, draws, losses, goals_for, goals_against,
       (goals_for - goals_against)::int, pts, h2h_points
from ranked order by pos;
$$;

grant execute on function public.csf_season_standings(uuid) to anon, authenticated;

-- Recalcul des statistiques -------------------------------------------------

create or replace function public.csf_recalc_participation_stats(p_season_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_pw int; v_pd int; v_pl int;
begin
  select
    coalesce((settings_snapshot ->> 'points_win')::int, 3),
    coalesce((settings_snapshot ->> 'points_draw')::int, 1),
    coalesce((settings_snapshot ->> 'points_loss')::int, 0)
  into v_pw, v_pd, v_pl
  from public.csf_seasons where id = p_season_id;

  insert into public.csf_participation_stats
    (participation_id, played, wins, draws, losses, goals_for, goals_against, points, updated_at)
  select
    p.id,
    count(o.match_id)::int,
    count(*) filter (where o.goals_for > o.goals_against)::int,
    count(*) filter (where o.goals_for = o.goals_against)::int,
    count(*) filter (where o.goals_for < o.goals_against)::int,
    coalesce(sum(o.goals_for), 0)::int,
    coalesce(sum(o.goals_against), 0)::int,
    coalesce(sum(case when o.goals_for > o.goals_against then v_pw
                      when o.goals_for = o.goals_against then v_pd
                      else v_pl end), 0)::int,
    now()
  from public.csf_participations p
  left join public.csf_match_outcomes o
    on o.participation_id = p.id and o.season_id = p_season_id
  where p.season_id = p_season_id
  group by p.id
  on conflict (participation_id) do update set
    played = excluded.played, wins = excluded.wins, draws = excluded.draws,
    losses = excluded.losses, goals_for = excluded.goals_for,
    goals_against = excluded.goals_against, points = excluded.points,
    updated_at = now();
end;
$$;
revoke execute on function public.csf_recalc_participation_stats(uuid)
  from public, anon, authenticated;

-- Garde de gestion ----------------------------------------------------------

create or replace function public.csf_assert_match_manager(p_match_id uuid)
returns public.csf_matches language plpgsql stable security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
begin
  select * into v_match from public.csf_matches where id = p_match_id;
  if v_match.id is null then
    raise exception 'CSFMMPH: match introuvable.' using errcode = 'no_data_found';
  end if;
  if not public.csf_can_manage_season(v_match.season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur ce championnat.' using errcode = 'insufficient_privilege';
  end if;
  return v_match;
end;
$$;
revoke execute on function public.csf_assert_match_manager(uuid) from public, anon, authenticated;

-- Soumission / validation / correction -------------------------------------

create or replace function public.csf_submit_result(
  p_match_id uuid, p_home_score int, p_away_score int,
  p_home_penalties int default null, p_away_penalties int default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_version int;
  v_result uuid;
begin
  v_match := public.csf_assert_match_manager(p_match_id);
  if v_match.status not in ('scheduled', 'pending', 'live', 'submitted', 'disputed') then
    raise exception 'CSFMMPH: match non saisissable (statut %).', v_match.status using errcode = 'check_violation';
  end if;
  if v_match.home_participation_id is null or v_match.away_participation_id is null then
    raise exception 'CSFMMPH: participants non déterminés.' using errcode = 'check_violation';
  end if;
  if p_home_score is null or p_away_score is null or p_home_score < 0 or p_away_score < 0 then
    raise exception 'CSFMMPH: score invalide.' using errcode = 'check_violation';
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

  update public.csf_matches set status = 'submitted' where id = p_match_id;

  perform public.csf_notify(p.member_id, 'match', 'Résultat soumis',
    'Un résultat est en attente de validation.', '/csfmmph/matches/' || p_match_id::text)
  from public.csf_participations p
  where p.id in (v_match.home_participation_id, v_match.away_participation_id);

  perform public.csf_log_audit('match.result.submit', 'csf_matches', p_match_id::text, null,
    jsonb_build_object('home_score', p_home_score, 'away_score', p_away_score, 'version', v_version));
  return v_result;
end;
$$;
grant execute on function public.csf_submit_result(uuid, int, int, int, int) to authenticated;

create or replace function public.csf_advance_knockout(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_kind text;
  v_next_slot int;
  v_next_id uuid;
  v_winner uuid;
begin
  select * into v_match from public.csf_matches where id = p_match_id;
  if v_match.id is null or v_match.stage <> 'knockout' or v_match.bracket_slot is null then
    return;
  end if;
  select s.settings_snapshot ->> 'kind' into v_kind
  from public.csf_seasons s where s.id = v_match.season_id;
  if v_kind not in ('knockout_single', 'groups_knockout') then
    return;
  end if;
  if v_match.winner_participation_id is null then
    return;
  end if;

  v_winner := v_match.winner_participation_id;
  v_next_slot := ceil(v_match.bracket_slot / 2.0)::int;

  select id into v_next_id from public.csf_matches
  where season_id = v_match.season_id and stage = 'knockout' and bracket_slot = v_next_slot
  limit 1;
  if v_next_id is null then
    return;
  end if;

  if v_match.bracket_slot % 2 = 1 then
    update public.csf_matches set home_participation_id = v_winner where id = v_next_id;
  else
    update public.csf_matches set away_participation_id = v_winner where id = v_next_id;
  end if;
end;
$$;
revoke execute on function public.csf_advance_knockout(uuid) from public, anon, authenticated;

create or replace function public.csf_validate_result(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_result public.csf_match_results;
  v_winner uuid;
begin
  v_match := public.csf_assert_match_manager(p_match_id);
  select * into v_result from public.csf_match_results
   where match_id = p_match_id and is_current for update;
  if v_result.id is null then
    raise exception 'CSFMMPH: aucun résultat à valider.' using errcode = 'no_data_found';
  end if;
  if v_result.validated_at is not null then
    raise exception 'CSFMMPH: résultat déjà validé.' using errcode = 'check_violation';
  end if;

  if v_result.home_score > v_result.away_score then
    v_winner := v_match.home_participation_id;
  elsif v_result.home_score < v_result.away_score then
    v_winner := v_match.away_participation_id;
  elsif v_result.home_penalties is not null and v_result.away_penalties is not null then
    v_winner := case when v_result.home_penalties > v_result.away_penalties
                     then v_match.home_participation_id else v_match.away_participation_id end;
  end if;

  update public.csf_match_results
     set validated_by = (select auth.uid()), validated_at = now()
   where id = v_result.id;

  update public.csf_matches
     set status = 'validated', winner_participation_id = v_winner
   where id = p_match_id;

  perform public.csf_recalc_participation_stats(v_match.season_id);
  perform public.csf_advance_knockout(p_match_id);

  perform public.csf_notify(p.member_id, 'match', 'Résultat validé',
    'Le résultat du match est officiel.', '/csfmmph/matches/' || p_match_id::text)
  from public.csf_participations p
  where p.id in (v_match.home_participation_id, v_match.away_participation_id);

  perform public.csf_log_audit('match.result.validate', 'csf_matches', p_match_id::text,
    jsonb_build_object('result_id', v_result.id),
    jsonb_build_object('home_score', v_result.home_score, 'away_score', v_result.away_score,
                       'winner', v_winner));
end;
$$;
grant execute on function public.csf_validate_result(uuid) to authenticated;

create or replace function public.csf_correct_result(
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
  v_match := public.csf_assert_match_manager(p_match_id);
  if v_match.status not in ('validated', 'forfeit', 'disputed') then
    raise exception 'CSFMMPH: match non corrigeable (statut %).', v_match.status using errcode = 'check_violation';
  end if;

  select * into v_previous from public.csf_match_results
   where match_id = p_match_id and is_current for update;

  update public.csf_match_results set is_current = false
   where match_id = p_match_id and is_current;

  select coalesce(max(version), 0) + 1 into v_version
  from public.csf_match_results where match_id = p_match_id;

  insert into public.csf_match_results
    (match_id, version, home_score, away_score, home_penalties, away_penalties,
     is_current, submitted_by, validated_by, validated_at, correction_reason)
  values (p_match_id, v_version, p_home_score, p_away_score, p_home_penalties, p_away_penalties,
          true, (select auth.uid()), (select auth.uid()), now(), btrim(p_reason))
  returning id into v_result;

  if p_home_score > p_away_score then
    v_winner := v_match.home_participation_id;
  elsif p_home_score < p_away_score then
    v_winner := v_match.away_participation_id;
  elsif p_home_penalties is not null and p_away_penalties is not null then
    v_winner := case when p_home_penalties > p_away_penalties
                     then v_match.home_participation_id else v_match.away_participation_id end;
  end if;

  update public.csf_matches
     set status = 'validated', winner_participation_id = v_winner
   where id = p_match_id;

  perform public.csf_recalc_participation_stats(v_match.season_id);
  perform public.csf_advance_knockout(p_match_id);

  perform public.csf_log_audit('match.result.correct', 'csf_matches', p_match_id::text,
    case when v_previous.id is null then null
         else jsonb_build_object('home_score', v_previous.home_score,
                                 'away_score', v_previous.away_score) end,
    jsonb_build_object('home_score', p_home_score, 'away_score', p_away_score,
                       'version', v_version),
    btrim(p_reason));
  return v_result;
end;
$$;
grant execute on function public.csf_correct_result(uuid, int, int, text, int, int) to authenticated;

create or replace function public.csf_declare_forfeit(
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
  v_match := public.csf_assert_match_manager(p_match_id);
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
     submitted_by, validated_by, validated_at, correction_reason)
  values (p_match_id, v_version, v_home, v_away, true,
          (select auth.uid()), (select auth.uid()), now(), 'Forfait: ' || btrim(p_reason));

  update public.csf_matches
     set status = 'forfeit', winner_participation_id = p_winner_participation_id
   where id = p_match_id;

  perform public.csf_recalc_participation_stats(v_match.season_id);
  perform public.csf_advance_knockout(p_match_id);

  perform public.csf_notify(p.member_id, 'match', 'Forfait enregistré',
    btrim(p_reason), '/csfmmph/matches/' || p_match_id::text)
  from public.csf_participations p
  where p.id in (v_match.home_participation_id, v_match.away_participation_id);

  perform public.csf_log_audit('match.forfeit', 'csf_matches', p_match_id::text, null,
    jsonb_build_object('winner', p_winner_participation_id, 'home_score', v_home,
                       'away_score', v_away), btrim(p_reason));
end;
$$;
grant execute on function public.csf_declare_forfeit(uuid, uuid, text) to authenticated;

create or replace function public.csf_set_match_status(
  p_match_id uuid, p_status text, p_scheduled_at timestamptz default null
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.csf_assert_match_manager(p_match_id);
  if p_status not in ('scheduled', 'pending', 'live', 'postponed', 'cancelled') then
    raise exception 'CSFMMPH: statut de match invalide.' using errcode = 'check_violation';
  end if;
  update public.csf_matches
     set status = p_status, scheduled_at = coalesce(p_scheduled_at, scheduled_at)
   where id = p_match_id;
  perform public.csf_log_audit('match.status', 'csf_matches', p_match_id::text, null,
    jsonb_build_object('status', p_status));
end;
$$;
grant execute on function public.csf_set_match_status(uuid, text, timestamptz) to authenticated;

-- Contestations -------------------------------------------------------------

create or replace function public.csf_open_dispute(p_match_id uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_id uuid;
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'CSFMMPH: motif obligatoire.' using errcode = 'check_violation';
  end if;
  select * into v_match from public.csf_matches where id = p_match_id;
  if v_match.id is null then
    raise exception 'CSFMMPH: match introuvable.' using errcode = 'no_data_found';
  end if;
  if not exists (
    select 1 from public.csf_participations p
    where p.id in (v_match.home_participation_id, v_match.away_participation_id)
      and p.member_id = (select auth.uid())
  ) then
    raise exception 'CSFMMPH: seul un participant peut contester.' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.csf_result_disputes
             where match_id = p_match_id and status = 'open') then
    raise exception 'CSFMMPH: contestation déjà ouverte.' using errcode = 'unique_violation';
  end if;

  insert into public.csf_result_disputes (match_id, opened_by, reason)
  values (p_match_id, (select auth.uid()), btrim(p_reason))
  returning id into v_id;

  update public.csf_matches set status = 'disputed' where id = p_match_id;
  perform public.csf_log_audit('match.dispute', 'csf_matches', p_match_id::text, null,
    jsonb_build_object('reason', btrim(p_reason)));
  return v_id;
end;
$$;
grant execute on function public.csf_open_dispute(uuid, text) to authenticated;

create or replace function public.csf_resolve_dispute(
  p_dispute_id uuid, p_status text, p_resolution text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_dispute public.csf_result_disputes;
begin
  if p_status not in ('accepted', 'rejected') then
    raise exception 'CSFMMPH: décision invalide.' using errcode = 'check_violation';
  end if;
  select * into v_dispute from public.csf_result_disputes where id = p_dispute_id for update;
  if v_dispute.id is null then
    raise exception 'CSFMMPH: contestation introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_match_manager(v_dispute.match_id);

  update public.csf_result_disputes
     set status = p_status, resolution = btrim(p_resolution),
         resolved_by = (select auth.uid()), resolved_at = now()
   where id = p_dispute_id;

  if p_status = 'rejected' then
    update public.csf_matches set status = 'validated' where id = v_dispute.match_id;
  end if;

  perform public.csf_log_audit('match.dispute.resolve', 'csf_result_disputes', p_dispute_id::text,
    jsonb_build_object('status', v_dispute.status), jsonb_build_object('status', p_status),
    p_resolution);
end;
$$;
grant execute on function public.csf_resolve_dispute(uuid, text, text) to authenticated;

commit;
