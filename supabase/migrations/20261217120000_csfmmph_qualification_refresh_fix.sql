-- CSFMMPH — rafraîchissement des qualifiés lors d'une correction de résultat.
--
-- La première version de csf_refresh_qualifications supprimait les participations
-- qualifiées sans purger leurs dépendances (statistiques, entrées de phase,
-- classement final, qualifications sortantes) et vérifiait une colonne absente
-- de csf_participation_assets. Cette version corrige le nettoyage et la garde.

create or replace function public.csf_refresh_qualifications(p_season_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_source public.csf_seasons;
  v_targets uuid[];
  v_prepared int;
  v_stale uuid[];
begin
  select * into v_source from public.csf_seasons where id = p_season_id;
  if v_source.id is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;

  select coalesce(array_agg(distinct t), '{}'::uuid[]) into v_targets
  from (
    select q.target_season_id as t
    from public.csf_qualifications q
    where q.source_season_id = p_season_id and q.target_season_id is not null
    union
    select s.id
    from public.csf_seasons s
    join public.csf_championship_qualification_rules r on r.target_championship_id = s.championship_id
    where r.source_championship_id = v_source.championship_id
      and r.active
      and s.status = 'registration'
  ) targets;

  if cardinality(v_targets) > 0 then
    select count(*) into v_prepared
    from public.csf_participations p
    where p.season_id = any (v_targets)
      and p.entry_source in ('qualification_direct', 'qualification_playoff')
      and exists (select 1 from public.csf_matches m where m.season_id = p.season_id);
    if v_prepared > 0 then
      raise exception 'CSFMMPH: les qualifiés sont déjà préparés, correction impossible.'
        using errcode = 'restrict_violation';
    end if;

    select coalesce(array_agg(p.id), '{}'::uuid[]) into v_stale
    from public.csf_participations p
    where p.season_id = any (v_targets)
      and p.entry_source in ('qualification_direct', 'qualification_playoff');

    if cardinality(v_stale) > 0 then
      delete from public.csf_participation_stats where participation_id = any (v_stale);
      delete from public.csf_phase_entries where participation_id = any (v_stale);
      delete from public.csf_season_final_ranking where participation_id = any (v_stale);
      delete from public.csf_qualifications where source_participation_id = any (v_stale);
      delete from public.csf_participations where id = any (v_stale);
    end if;
  end if;

  delete from public.csf_qualifications where source_season_id = p_season_id;
  perform public.csf_apply_qualifications(p_season_id);
  return cardinality(v_targets);
end;
$$;

revoke all on function public.csf_refresh_qualifications(uuid) from public, anon, authenticated;
