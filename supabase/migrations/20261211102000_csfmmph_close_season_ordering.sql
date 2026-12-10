-- CSFMMPH — clôture : figer les objets sportifs avant le statut archive.
-- Le garde d'archive interdit toute modification d'une saison déjà archivée ;
-- les matchs et phases doivent donc être clos avant le passage à 'archived'.

begin;

create or replace function public.csf_close_season_v2(p_season_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_season public.csf_seasons;
  v_pending int;
  v_participants int;
  v_champ uuid;
  v_runner uuid;
  v_third uuid;
  v_payload jsonb;
  v_hash text;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: clôture réservée aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_season from public.csf_seasons where id = p_season_id for update;
  if v_season.id is null then
    raise exception 'CSFMMPH: saison introuvable.' using errcode = 'no_data_found';
  end if;
  if v_season.closed_at is not null then
    return coalesce(
      (select a.payload from public.csf_season_archives a where a.season_id = p_season_id),
      jsonb_build_object('already_closed', true, 'season_id', p_season_id));
  end if;

  select count(*) into v_pending from public.csf_matches
  where season_id = p_season_id and status not in ('validated', 'forfeit', 'cancelled');
  if v_pending > 0 then
    raise exception 'CSFMMPH: % match(s) non validé(s).', v_pending using errcode = 'check_violation';
  end if;
  select count(*) into v_participants from public.csf_participations
  where season_id = p_season_id and status = 'active';
  if v_participants < 2 then
    raise exception 'CSFMMPH: au moins deux participants sont requis.' using errcode = 'check_violation';
  end if;

  perform public.csf_recalc_participation_stats(p_season_id);
  select champion, runner_up, third_place into v_champ, v_runner, v_third
  from public.csf_season_podium_v2(p_season_id);

  if v_champ is null and not exists (
    select 1 from public.csf_season_phases where season_id = p_season_id
  ) then
    select champion, runner_up, third_place into v_champ, v_runner, v_third
    from public.csf_season_podium(p_season_id);
  end if;

  perform public.csf_compute_final_ranking(p_season_id);
  perform public.csf_award_season_trophies(p_season_id, v_champ, v_runner, v_third);
  perform public.csf_apply_qualifications(p_season_id);

  update public.csf_season_phases
     set status = 'complete', completed_at = coalesce(completed_at, now())
   where season_id = p_season_id;

  update public.csf_matches
     set closed_at = coalesce(closed_at, now())
   where season_id = p_season_id and status in ('validated', 'forfeit', 'cancelled');

  v_payload := public.csf_season_archive_payload(p_season_id);
  v_hash := encode(sha256(convert_to(v_payload::text, 'UTF8')), 'hex');

  insert into public.csf_season_archives (season_id, payload, content_hash, frozen_by)
  values (p_season_id, v_payload, v_hash, (select auth.uid()))
  on conflict (season_id) do nothing;

  update public.csf_seasons
     set champion_participation_id = v_champ,
         runner_up_participation_id = v_runner,
         third_place_participation_id = v_third,
         status = 'archived',
         closed_at = now(),
         archived_at = now(),
         ready_to_close_at = null,
         final_ranking_ready = true,
         match_count = (select count(*) from public.csf_matches where season_id = p_season_id)
   where id = p_season_id;

  perform public.csf_recompute_records();

  perform public.csf_log_audit('season.close', 'csf_seasons', p_season_id::text,
    jsonb_build_object('status', v_season.status),
    jsonb_build_object('status', 'archived', 'champion', v_champ, 'archive_hash', v_hash));
  return v_payload;
end;
$$;
grant execute on function public.csf_close_season_v2(uuid) to authenticated;

commit;
