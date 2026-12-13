-- CSFMMPH — une saison naît avec son catalogue de clubs.
--
-- Constat : une saison créée par le cycle automatique (ou par `csf_create_season_v2`)
-- n'avait aucun club dans `csf_season_clubs`. La page publique affichait donc
-- « Clubs en préparation » et `csf_submit_application` refusait toute candidature,
-- alors que la saison était ouverte aux inscriptions.
--
-- 1. `csf_seed_season_clubs` remplit une saison vide : catalogue de la saison
--    précédente du même championnat, sinon clubs dont `league_name` porte le nom
--    du championnat. Idempotent : une sélection existante n'est jamais touchée.
-- 2. Un trigger sur `csf_seasons` applique la règle à toute création future.
-- 3. `csf_fill_season_clubs` expose l'action aux gestionnaires de la saison.
-- 4. Rattrapage des saisons déjà ouvertes sans club.

begin;

create or replace function public.csf_seed_season_clubs(p_season_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
  v_source uuid;
  v_count int := 0;
begin
  select * into v_season from public.csf_seasons where id = p_season_id;
  if v_season.id is null then
    return 0;
  end if;
  if exists (
    select 1 from public.csf_season_clubs
    where season_id = p_season_id and active
  ) then
    return 0;
  end if;

  select s.id into v_source
    from public.csf_seasons s
   where s.championship_id = v_season.championship_id
     and s.id <> p_season_id
     and exists (
       select 1 from public.csf_season_clubs sc
       where sc.season_id = s.id and sc.active
     )
   order by s.created_at desc
   limit 1;

  if v_source is not null then
    insert into public.csf_season_clubs (season_id, club_id, active)
    select p_season_id, sc.club_id, true
      from public.csf_season_clubs sc
     where sc.season_id = v_source and sc.active
    on conflict (season_id, club_id) do nothing;
  else
    insert into public.csf_season_clubs (season_id, club_id, active)
    select p_season_id, c.id, true
      from public.csf_clubs c
      join public.csf_championships ch on ch.id = v_season.championship_id
     where c.active and c.league_name = ch.name
    on conflict (season_id, club_id) do nothing;
  end if;
  get diagnostics v_count = row_count;

  if v_count > 0 then
    perform public.csf_log_audit('season.clubs.seed', 'csf_seasons', p_season_id::text, null,
      jsonb_build_object('clubs', v_count, 'source_season', v_source));
  end if;
  return v_count;
end;
$$;
revoke execute on function public.csf_seed_season_clubs(uuid) from public, anon, authenticated;

create or replace function public.csf_fill_season_clubs(p_season_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
begin
  perform public.csf_assert_season_manager(p_season_id);
  return public.csf_seed_season_clubs(p_season_id);
end;
$$;
grant execute on function public.csf_fill_season_clubs(uuid) to authenticated;

create or replace function public.csf_seasons_seed_clubs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.csf_seed_season_clubs(new.id);
  return new;
end;
$$;
revoke execute on function public.csf_seasons_seed_clubs() from public, anon, authenticated;

drop trigger if exists csf_seasons_seed_clubs on public.csf_seasons;
create trigger csf_seasons_seed_clubs
  after insert on public.csf_seasons
  for each row execute function public.csf_seasons_seed_clubs();

do $$
declare
  v_season uuid;
begin
  for v_season in
    select s.id
      from public.csf_seasons s
     where s.status <> 'archived'
       and not exists (
         select 1 from public.csf_season_clubs sc
         where sc.season_id = s.id and sc.active
       )
  loop
    perform public.csf_seed_season_clubs(v_season);
  end loop;
end $$;

commit;
