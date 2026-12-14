-- CSFMMPH — phase finale à double confrontation et match d'appui.
--
-- Les tours éliminatoires se jouent en aller-retour. Si le cumul des deux
-- manches est à égalité, un troisième match (l'appui) départage la
-- confrontation. Cet appui n'existe pas à la génération du calendrier : il est
-- créé au moment où il devient nécessaire, et seulement dans ce cas.
--
-- La finale reste un match unique : elle n'a jamais d'aller-retour ni d'appui.

begin;

-- Une confrontation ne peut pas avoir deux matchs de la même manche.
create unique index if not exists csf_matches_tie_leg_key
  on public.csf_matches (tie_id, leg) where tie_id is not null;

-- La manche 3 (appui) doit être acceptée : on remplace toute contrainte qui
-- porte sur `leg`, quel que soit son nom généré.
do $$
declare
  v_name text;
begin
  for v_name in
    select c.conname
    from pg_catalog.pg_constraint c
    where c.conrelid = 'public.csf_matches'::regclass
      and c.contype = 'c'
      and pg_catalog.pg_get_constraintdef(c.oid) ~ '\mleg\M'
  loop
    execute format('alter table public.csf_matches drop constraint %I', v_name);
  end loop;
end;
$$;

alter table public.csf_matches
  add constraint csf_matches_leg_check check (leg between 1 and 3);

-- 1. Génération du tableau ----------------------------------------------------
-- Le tableau crée désormais une confrontation (`csf_ties`) par slot, ce qui
-- permet le cumul des manches et l'avancement automatique des vainqueurs.

create or replace function public.csf_add_knockout_fixtures(p_season_id uuid, p_fixtures jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  v_phase public.csf_season_phases;
  v_item jsonb;
  v_home uuid;
  v_away uuid;
  v_slot int;
  v_leg int;
  v_round int;
  v_tie_id uuid;
  v_count int := 0;
begin
  if not public.csf_can_manage_season(p_season_id) then
    raise exception 'CSFMMPH: droits insuffisants sur cette saison.' using errcode = 'insufficient_privilege';
  end if;

  select s.status into v_status from public.csf_seasons s where s.id = p_season_id for update;
  if v_status is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;
  if v_status not in ('scheduled', 'running') then
    raise exception 'CSFMMPH: phase finale indisponible (statut %).', v_status using errcode = 'check_violation';
  end if;

  select p.* into v_phase
  from public.csf_season_phases p
  where p.season_id = p_season_id and p.phase_type = 'knockout'
  order by p.ordinal
  limit 1;
  if v_phase.id is null then
    raise exception 'CSFMMPH: format sans phase finale.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.csf_matches where season_id = p_season_id and stage = 'knockout') then
    raise exception 'CSFMMPH: phase finale déjà générée.' using errcode = 'check_violation';
  end if;
  if p_fixtures is null or jsonb_typeof(p_fixtures) <> 'array' then
    raise exception 'CSFMMPH: tableau invalide.' using errcode = 'check_violation';
  end if;

  for v_item in select * from jsonb_array_elements(p_fixtures) loop
    v_home := nullif(v_item ->> 'home_participation_id', '')::uuid;
    v_away := nullif(v_item ->> 'away_participation_id', '')::uuid;
    v_slot := nullif(v_item ->> 'bracket_slot', '')::int;
    if v_slot is null or v_slot < 1 then
      raise exception 'CSFMMPH: slot de tableau invalide.' using errcode = 'check_violation';
    end if;
    if v_home is not null and not exists (
      select 1 from public.csf_participations where id = v_home and season_id = p_season_id
    ) then
      raise exception 'CSFMMPH: qualifié domicile hors saison.' using errcode = 'check_violation';
    end if;
    if v_away is not null and not exists (
      select 1 from public.csf_participations where id = v_away and season_id = p_season_id
    ) then
      raise exception 'CSFMMPH: qualifié extérieur hors saison.' using errcode = 'check_violation';
    end if;
    if v_home is not null and v_home = v_away then
      raise exception 'CSFMMPH: un player ne peut pas s''affronter.' using errcode = 'check_violation';
    end if;

    v_leg := coalesce(nullif(v_item ->> 'leg', '')::int, 1);
    -- Disposition en tas : la finale occupe le slot 1, les demies 2-3, etc.
    v_round := coalesce(
      nullif(v_item ->> 'round_no', '')::int,
      floor(log(2::numeric, v_slot::numeric))::int + 1
    );

    insert into public.csf_ties (phase_id, round_no, bracket_slot, settings)
    values (v_phase.id, v_round, v_slot, coalesce(v_phase.settings, '{}'::jsonb))
    on conflict (phase_id, round_no, bracket_slot) do nothing;

    select t.id into v_tie_id
    from public.csf_ties t
    where t.phase_id = v_phase.id and t.round_no = v_round and t.bracket_slot = v_slot;

    if v_leg = 1 then
      update public.csf_ties
         set home_participation_id = coalesce(home_participation_id, v_home),
             away_participation_id = coalesce(away_participation_id, v_away)
       where id = v_tie_id;
    end if;

    insert into public.csf_matches
      (season_id, phase_id, stage, round_label, round_no, matchday, group_name, bracket_slot, leg,
       tie_id, home_participation_id, away_participation_id, created_by)
    values
      (p_season_id, v_phase.id, 'knockout', nullif(v_item ->> 'round_label', ''), v_round, null, null,
       v_slot, v_leg, v_tie_id, v_home, v_away, (select auth.uid()));
    v_count := v_count + 1;
  end loop;

  if v_count < 1 then
    raise exception 'CSFMMPH: aucun match de phase finale.' using errcode = 'check_violation';
  end if;

  update public.csf_seasons
     set match_count = match_count + v_count,
         status = case when status = 'scheduled' then 'running' else status end
   where id = p_season_id;

  perform public.csf_log_audit('season.knockout', 'csf_seasons', p_season_id::text, null,
    jsonb_build_object('matches', v_count));

  return v_count;
end;
$$;
revoke all on function public.csf_add_knockout_fixtures(uuid, jsonb) from public, anon;
grant execute on function public.csf_add_knockout_fixtures(uuid, jsonb) to authenticated;

-- 2. Avancement : cumul des manches, puis appui si le cumul est à égalité -----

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
  v_appui public.csf_matches;
  v_appui_id uuid;
  v_label text;
begin
  select * into v_match from public.csf_matches where id = p_match_id;
  if v_match.id is null or v_match.tie_id is null then
    return;
  end if;
  select * into v_tie from public.csf_ties where id = v_match.tie_id for update;
  if v_tie.id is null then
    return;
  end if;

  select m.* into v_appui
  from public.csf_matches m
  where m.tie_id = v_tie.id and m.leg >= 3 and m.status <> 'cancelled'
  order by m.leg desc
  limit 1;

  select count(*), count(*) filter (where m.status in ('validated', 'forfeit'))
  into v_legs, v_done
  from public.csf_matches m
  where m.tie_id = v_tie.id and m.status <> 'cancelled';

  select
    coalesce(sum(case when m.home_participation_id = v_tie.home_participation_id
                      then r.home_score else r.away_score end), 0),
    coalesce(sum(case when m.home_participation_id = v_tie.home_participation_id
                      then r.away_score else r.home_score end), 0)
  into v_agg_home, v_agg_away
  from public.csf_matches m
  join public.csf_match_results r on r.match_id = m.id and r.is_current
  where m.tie_id = v_tie.id and m.status in ('validated', 'forfeit') and m.leg < 3;

  -- Une correction peut rendre le cumul décisif : l'appui encore vierge est
  -- retiré, il n'a plus de raison d'exister.
  if v_appui.id is not null
     and v_appui.status not in ('validated', 'forfeit')
     and v_agg_home <> v_agg_away
     and not exists (select 1 from public.csf_result_disputes d where d.match_id = v_appui.id)
     and (select count(*) from public.csf_matches m
           where m.tie_id = v_tie.id and m.leg < 3 and m.status in ('validated', 'forfeit')) >= 2 then
    -- L'appui n'a pas encore de résultat validé : ses saisies en cours partent
    -- avec lui.
    delete from public.csf_match_results where match_id = v_appui.id;
    delete from public.csf_matches where id = v_appui.id;
    v_appui := null;
    select count(*), count(*) filter (where m.status in ('validated', 'forfeit'))
    into v_legs, v_done
    from public.csf_matches m
    where m.tie_id = v_tie.id and m.status <> 'cancelled';
    update public.csf_seasons
       set match_count = greatest(match_count - 1, 0)
     where id = v_match.season_id;
  end if;

  update public.csf_ties
     set aggregate_home = v_agg_home,
         aggregate_away = v_agg_away,
         status = case when v_done >= v_legs and v_legs > 0 then 'complete' else 'running' end
   where id = v_tie.id;

  if v_done < v_legs or v_legs = 0 then
    return;
  end if;

  if v_appui.id is not null then
    select * into v_last from public.csf_match_results r
    where r.match_id = v_appui.id and r.is_current;
    if v_last.id is null then
      return;
    end if;
    if v_last.home_score > v_last.away_score then
      v_winner := v_appui.home_participation_id;
    elsif v_last.home_score < v_last.away_score then
      v_winner := v_appui.away_participation_id;
    elsif v_last.home_penalties is not null and v_last.home_penalties <> v_last.away_penalties then
      v_winner := case when v_last.home_penalties > v_last.away_penalties
                       then v_appui.home_participation_id else v_appui.away_participation_id end;
    end if;
  elsif v_agg_home > v_agg_away then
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
    elsif v_legs = 2
          and v_tie.round_no > 1
          and v_tie.home_participation_id is not null
          and v_tie.away_participation_id is not null then
      -- Deux manches, cumul à égalité : un match d'appui départage.
      select coalesce(m.round_label, 'Tour') into v_label
      from public.csf_matches m
      where m.tie_id = v_tie.id and m.leg = 1
      limit 1;

      insert into public.csf_matches
        (season_id, phase_id, group_id, tie_id, stage, round_label, round_no, matchday,
         group_name, bracket_slot, leg, home_participation_id, away_participation_id,
         status, created_by)
      values
        (v_match.season_id, v_tie.phase_id, null, v_tie.id, v_match.stage,
         coalesce(v_label, 'Tour') || ' · Appui', v_tie.round_no, null, null,
         v_tie.bracket_slot, 3, v_tie.home_participation_id, v_tie.away_participation_id,
         'scheduled', (select auth.uid()))
      returning id into v_appui_id;

      update public.csf_seasons
         set match_count = match_count + 1
       where id = v_match.season_id;

      update public.csf_ties set status = 'running', completed_at = null where id = v_tie.id;

      perform public.csf_notify(p.member_id, 'match', 'Match d''appui',
        'Les deux manches sont à égalité : un match d''appui départage la confrontation.',
        '/csfmmph/matches/' || v_appui_id::text)
      from public.csf_participations p
      where p.id in (v_tie.home_participation_id, v_tie.away_participation_id);

      perform public.csf_log_audit('match.appui', 'csf_matches', v_appui_id::text, null,
        jsonb_build_object('tie_id', v_tie.id, 'aggregate_home', v_agg_home, 'aggregate_away', v_agg_away));
      return;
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

  -- Le côté du tableau est celui de la manche aller ; la manche retour est
  -- toujours inversée, donc le même player s'y place à l'opposé.
  if v_tie.bracket_slot % 2 = 0 then
    update public.csf_ties set home_participation_id = v_winner where id = v_next.id;
    update public.csf_matches set home_participation_id = v_winner
      where tie_id = v_next.id and leg <= 1 and home_participation_id is null;
    update public.csf_matches set away_participation_id = v_winner
      where tie_id = v_next.id and leg = 2 and away_participation_id is null;
  else
    update public.csf_ties set away_participation_id = v_winner where id = v_next.id;
    update public.csf_matches set away_participation_id = v_winner
      where tie_id = v_next.id and leg <= 1 and away_participation_id is null;
    update public.csf_matches set home_participation_id = v_winner
      where tie_id = v_next.id and leg = 2 and home_participation_id is null;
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

-- 3. Validation d'un résultat ------------------------------------------------
-- Les tirs au but ne sont exigés que sur un match décisif à lui seul : la
-- finale, un tour à match unique, ou le match d'appui. Une manche retour nulle
-- est légitime, le cumul peut séparer les deux players.

create or replace function public.csf_validate_result_v2(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_result public.csf_match_results;
  v_tie public.csf_ties;
  v_winner uuid;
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
    select count(*) into v_legs
    from public.csf_matches
    where tie_id = v_tie.id and status <> 'cancelled';
  else
    v_legs := 1;
  end if;

  if v_result.home_score = v_result.away_score
     and v_match.stage in ('knockout', 'playoff', 'placement') then
    if v_legs = 1 or v_match.leg >= 3 then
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
    when v_legs > 1 and v_match.leg < 3 then 'aggregate'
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

-- 4. Ligue des Champions : double confrontation dès les huitièmes ------------
-- La finale (slot 1) reste un match unique, le moteur la traite à part.

do $$
declare
  v_cl uuid;
  v_season record;
  v_plan jsonb;
begin
  select c.id into v_cl
  from public.csf_championships c
  where c.name ~* 'champions' and c.name !~* 'barrage'
  order by c.created_at
  limit 1;
  if v_cl is null then
    return;
  end if;

  for v_season in
    select s.id, s.settings_snapshot
    from public.csf_seasons s
    where s.championship_id = v_cl
      and s.status in ('draft', 'registration')
      and not exists (select 1 from public.csf_matches m where m.season_id = s.id)
  loop
    v_plan := v_season.settings_snapshot;
    if v_plan is null or jsonb_typeof(v_plan -> 'phases') <> 'array' then
      continue;
    end if;

    update public.csf_seasons
       set settings_snapshot = jsonb_set(v_plan, '{phases}', (
         select jsonb_agg(
           case when p ->> 'type' = 'knockout'
                then p || jsonb_build_object('two_legged', true)
                else p end)
         from jsonb_array_elements(v_plan -> 'phases') p))
     where id = v_season.id;

    update public.csf_season_phases
       set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('two_legged', true)
     where season_id = v_season.id and phase_type = 'knockout';

    perform public.csf_log_audit('season.two_legged', 'csf_seasons', v_season.id::text, null,
      jsonb_build_object('two_legged', true));
  end loop;
end;
$$;

commit;
