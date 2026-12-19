-- CSFMMPH — Hall of Fame : retrait motivé et intronisation automatique ------
--
-- 1. `csf_remove_hall_of_fame` donne une sortie au Hall of Fame. Jusqu'ici une
--    intronisation erronée ne pouvait pas être corrigée : la plaque restait.
-- 2. La publication d'un Ballon d'Or intronise son lauréat (catégorie
--    `ballon_dor`). L'intronisation n'est plus seulement manuelle.

begin;

create or replace function public.csf_remove_hall_of_fame(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_row public.csf_hall_of_fame;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'CSFMMPH: motif obligatoire.' using errcode = 'check_violation';
  end if;

  select * into v_row from public.csf_hall_of_fame where id = p_id;
  if v_row.id is null then
    raise exception 'CSFMMPH: plaque introuvable.' using errcode = 'no_data_found';
  end if;

  delete from public.csf_hall_of_fame where id = p_id;

  perform public.csf_log_audit('hall_of_fame.remove', 'csf_hall_of_fame', p_id::text,
    to_jsonb(v_row), null, btrim(p_reason));
end;
$$;

grant execute on function public.csf_remove_hall_of_fame(uuid, text) to authenticated;

-- Intronisation automatique du lauréat --------------------------------------

create or replace function public.csf_publish_ballon_dor(p_edition_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_edition public.csf_ballon_dor_editions;
  v_winner uuid;
  v_trophy uuid;
  v_year int := extract(year from now())::int;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_edition from public.csf_ballon_dor_editions where id = p_edition_id;
  if v_edition.id is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;
  if v_edition.status = 'published' then
    return v_edition.winner_member_id;
  end if;
  if v_edition.status = 'voting' and now() < v_edition.closes_at then
    raise exception 'CSFMMPH: le vote est encore ouvert.' using errcode = 'check_violation';
  end if;

  select t.member_id into v_winner
  from public.csf_ballon_dor_tally(p_edition_id) t
  limit 1;

  if v_winner is null then
    raise exception 'CSFMMPH: aucun bulletin, aucun lauréat.' using errcode = 'no_data_found';
  end if;

  update public.csf_ballon_dor_editions
     set status = 'published',
         winner_member_id = v_winner,
         published_at = now(),
         published_by = (select auth.uid())
   where id = p_edition_id;

  select t.id into v_trophy from public.csf_trophies t where t.code = 'ballon_dor';

  if v_trophy is not null and v_edition.anchor_season_id is not null then
    insert into public.csf_trophy_awards (trophy_id, season_id, member_id, awarded_by, note)
    values (v_trophy, v_edition.anchor_season_id, v_winner, (select auth.uid()), v_edition.label)
    on conflict (season_id, trophy_id, member_id) do nothing;
  end if;

  insert into public.csf_hall_of_fame (member_id, category, induction_year, justification, approved_by)
  values (v_winner, 'ballon_dor', v_year, v_edition.label, (select auth.uid()))
  on conflict (member_id, category) do update
    set induction_year = excluded.induction_year,
        justification = excluded.justification,
        approved_by = excluded.approved_by;

  insert into public.csf_member_events (member_id, event_type, label, description)
  values (v_winner, 'ballon_dor', 'Ballon d’Or', v_edition.label);

  perform public.csf_notify(v_winner, 'honor', 'Ballon d’Or',
    'Vous remportez le ' || v_edition.label || '.', '/csfmmph/ballon-dor');

  perform public.csf_log_audit('ballon_dor.publish', 'csf_ballon_dor_editions', p_edition_id::text, null,
    jsonb_build_object('winner', v_winner, 'label', v_edition.label));

  return v_winner;
end;
$$;

grant execute on function public.csf_publish_ballon_dor(uuid) to authenticated;

commit;
