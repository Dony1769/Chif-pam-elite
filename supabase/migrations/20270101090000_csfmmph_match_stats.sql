-- CSFMMPH — statistiques avancées d'un match -------------------------------
--
-- Cinq relevés facultatifs par camp : tirs (dont cadrés), possession, précision
-- des passes, fautes, hors-jeu. Ils alimentent les notes des players, donc les
-- onze type et le Ballon d'Or.
--
-- La table ne porte aucune politique d'écriture : elle s'écrit uniquement par
-- `csf_set_match_stats`, qui vérifie les droits du championnat côté serveur.
-- Chaque colonne est nullable : un relevé partiel reste exploitable, la note
-- traite les valeurs absentes comme neutres.

begin;

create table if not exists public.csf_match_stats (
  match_id uuid primary key references public.csf_matches (id) on delete cascade,
  home_shots int,
  home_shots_on_target int,
  home_possession int,
  home_pass_accuracy int,
  home_fouls int,
  home_offsides int,
  away_shots int,
  away_shots_on_target int,
  away_possession int,
  away_pass_accuracy int,
  away_fouls int,
  away_offsides int,
  entered_by uuid references public.csf_members (id),
  entered_at timestamptz not null default now(),
  constraint csf_match_stats_shots_range check (
    coalesce(home_shots, 0) between 0 and 80
    and coalesce(away_shots, 0) between 0 and 80
  ),
  constraint csf_match_stats_targets_range check (
    coalesce(home_shots_on_target, 0) between 0 and 80
    and coalesce(away_shots_on_target, 0) between 0 and 80
  ),
  constraint csf_match_stats_targets_within_shots check (
    (home_shots is null or home_shots_on_target is null or home_shots_on_target <= home_shots)
    and (away_shots is null or away_shots_on_target is null or away_shots_on_target <= away_shots)
  ),
  constraint csf_match_stats_possession_range check (
    coalesce(home_possession, 50) between 0 and 100
    and coalesce(away_possession, 50) between 0 and 100
  ),
  constraint csf_match_stats_possession_total check (
    home_possession is null or away_possession is null or home_possession + away_possession = 100
  ),
  constraint csf_match_stats_passes_range check (
    coalesce(home_pass_accuracy, 75) between 0 and 100
    and coalesce(away_pass_accuracy, 75) between 0 and 100
  ),
  constraint csf_match_stats_discipline_range check (
    coalesce(home_fouls, 0) between 0 and 60
    and coalesce(away_fouls, 0) between 0 and 60
    and coalesce(home_offsides, 0) between 0 and 40
    and coalesce(away_offsides, 0) between 0 and 40
  )
);

comment on table public.csf_match_stats is
  'Relevés facultatifs d''un match (tirs, possession, passes, fautes, hors-jeu). Écriture par RPC uniquement.';

alter table public.csf_match_stats enable row level security;

-- Convention du projet : les rôles Supabase n'héritent d'aucun privilège par
-- défaut, la politique RLS ne suffit pas à ouvrir la lecture.
revoke all on table public.csf_match_stats from anon, authenticated;
grant select on table public.csf_match_stats to anon, authenticated;

drop policy if exists csf_match_stats_read on public.csf_match_stats;
create policy csf_match_stats_read on public.csf_match_stats
  for select to anon, authenticated using (true);

-- Lecture d'un entier éventuel dans le payload JSON : une valeur absente ou
-- illisible devient NULL, donc « non relevé ».
create or replace function public.csf_try_int(p_value text)
returns int language plpgsql immutable set search_path = '' as $$
begin
  if p_value is null or btrim(p_value) = '' then
    return null;
  end if;
  return btrim(p_value)::int;
exception when others then
  return null;
end;
$$;

revoke execute on function public.csf_try_int(text) from public, anon;

create or replace function public.csf_set_match_stats(p_match_id uuid, p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_season uuid;
  v_status text;
  v_home_shots int := public.csf_try_int(p_payload ->> 'homeShots');
  v_home_targets int := public.csf_try_int(p_payload ->> 'homeShotsOnTarget');
  v_home_possession int := public.csf_try_int(p_payload ->> 'homePossession');
  v_home_passes int := public.csf_try_int(p_payload ->> 'homePassAccuracy');
  v_home_fouls int := public.csf_try_int(p_payload ->> 'homeFouls');
  v_home_offsides int := public.csf_try_int(p_payload ->> 'homeOffsides');
  v_away_shots int := public.csf_try_int(p_payload ->> 'awayShots');
  v_away_targets int := public.csf_try_int(p_payload ->> 'awayShotsOnTarget');
  v_away_possession int := public.csf_try_int(p_payload ->> 'awayPossession');
  v_away_passes int := public.csf_try_int(p_payload ->> 'awayPassAccuracy');
  v_away_fouls int := public.csf_try_int(p_payload ->> 'awayFouls');
  v_away_offsides int := public.csf_try_int(p_payload ->> 'awayOffsides');
begin
  select m.season_id, m.status into v_season, v_status
  from public.csf_matches m
  where m.id = p_match_id;

  if v_season is null then
    raise exception 'CSFMMPH: match introuvable.' using errcode = 'no_data_found';
  end if;
  if not public.csf_can_manage_season(v_season) then
    raise exception 'CSFMMPH: droits insuffisants sur ce championnat.' using errcode = 'insufficient_privilege';
  end if;
  if v_status in ('cancelled', 'postponed') then
    raise exception 'CSFMMPH: match annulé ou reporté, aucune statistique à saisir.' using errcode = 'check_violation';
  end if;
  if v_home_targets is not null and v_home_shots is not null and v_home_targets > v_home_shots then
    raise exception 'CSFMMPH: les tirs cadrés ne peuvent pas dépasser les tirs (domicile).' using errcode = 'check_violation';
  end if;
  if v_away_targets is not null and v_away_shots is not null and v_away_targets > v_away_shots then
    raise exception 'CSFMMPH: les tirs cadrés ne peuvent pas dépasser les tirs (extérieur).' using errcode = 'check_violation';
  end if;
  if v_home_possession is not null and v_away_possession is not null
     and v_home_possession + v_away_possession <> 100 then
    raise exception 'CSFMMPH: la possession doit totaliser 100 %%.' using errcode = 'check_violation';
  end if;

  insert into public.csf_match_stats (
    match_id, home_shots, home_shots_on_target, home_possession, home_pass_accuracy,
    home_fouls, home_offsides, away_shots, away_shots_on_target, away_possession,
    away_pass_accuracy, away_fouls, away_offsides, entered_by, entered_at
  ) values (
    p_match_id, v_home_shots, v_home_targets, v_home_possession, v_home_passes,
    v_home_fouls, v_home_offsides, v_away_shots, v_away_targets, v_away_possession,
    v_away_passes, v_away_fouls, v_away_offsides, (select auth.uid()), now()
  )
  on conflict (match_id) do update set
    home_shots = excluded.home_shots,
    home_shots_on_target = excluded.home_shots_on_target,
    home_possession = excluded.home_possession,
    home_pass_accuracy = excluded.home_pass_accuracy,
    home_fouls = excluded.home_fouls,
    home_offsides = excluded.home_offsides,
    away_shots = excluded.away_shots,
    away_shots_on_target = excluded.away_shots_on_target,
    away_possession = excluded.away_possession,
    away_pass_accuracy = excluded.away_pass_accuracy,
    away_fouls = excluded.away_fouls,
    away_offsides = excluded.away_offsides,
    entered_by = excluded.entered_by,
    entered_at = now();

  perform public.csf_log_audit('match.stats', 'csf_match_stats', p_match_id::text, null,
    jsonb_build_object(
      'home_shots', v_home_shots, 'home_shots_on_target', v_home_targets,
      'home_possession', v_home_possession, 'home_pass_accuracy', v_home_passes,
      'home_fouls', v_home_fouls, 'home_offsides', v_home_offsides,
      'away_shots', v_away_shots, 'away_shots_on_target', v_away_targets,
      'away_possession', v_away_possession, 'away_pass_accuracy', v_away_passes,
      'away_fouls', v_away_fouls, 'away_offsides', v_away_offsides
    ));
end;
$$;

grant execute on function public.csf_set_match_stats(uuid, jsonb) to authenticated;

create or replace function public.csf_clear_match_stats(p_match_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_season uuid;
begin
  select m.season_id into v_season from public.csf_matches m where m.id = p_match_id;
  if v_season is null then
    raise exception 'CSFMMPH: match introuvable.' using errcode = 'no_data_found';
  end if;
  if not public.csf_can_manage_season(v_season) then
    raise exception 'CSFMMPH: droits insuffisants sur ce championnat.' using errcode = 'insufficient_privilege';
  end if;

  delete from public.csf_match_stats where match_id = p_match_id;
  perform public.csf_log_audit('match.stats.clear', 'csf_match_stats', p_match_id::text, null, null);
end;
$$;

grant execute on function public.csf_clear_match_stats(uuid) to authenticated;

commit;
