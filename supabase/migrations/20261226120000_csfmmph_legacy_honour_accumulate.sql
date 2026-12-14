-- CSFMMPH — un titre historique remporté plusieurs fois s'additionne.
--
-- `csf_set_legacy_honour` remplace le total : ressaisir un titre déjà présent
-- l'écrasait. `csf_add_legacy_honour` incrémente la même ligne, ce qui permet
-- de saisir chaque édition (deux Coupes du Monde = ×2) sans perdre la première.
-- La correction d'une erreur de saisie reste possible via `csf_set_legacy_honour`.

begin;

create or replace function public.csf_add_legacy_honour(
  p_member_id uuid,
  p_championship_id uuid,
  p_trophy_code text,
  p_titles_count int default 1,
  p_period_label text default null,
  p_note text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_trophy public.csf_trophies;
  v_id uuid;
  v_before jsonb;
  v_after jsonb;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: palmarès historique réservé aux ADM principaux.'
      using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.csf_members m where m.id = p_member_id) then
    raise exception 'CSFMMPH: player introuvable.' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.csf_championships c where c.id = p_championship_id) then
    raise exception 'CSFMMPH: championnat introuvable.' using errcode = 'no_data_found';
  end if;

  select * into v_trophy from public.csf_trophies t where t.code = btrim(coalesce(p_trophy_code, ''));
  if v_trophy.id is null then
    raise exception 'CSFMMPH: distinction inconnue (%).', p_trophy_code using errcode = 'no_data_found';
  end if;
  if p_titles_count is null or p_titles_count < 1 or p_titles_count > 99 then
    raise exception 'CSFMMPH: nombre de titres invalide.' using errcode = 'check_violation';
  end if;

  select to_jsonb(h) into v_before
  from public.csf_legacy_honours h
  where h.member_id = p_member_id
    and h.championship_id = p_championship_id
    and h.trophy_id = v_trophy.id;

  insert into public.csf_legacy_honours
    (member_id, championship_id, trophy_id, titles_count, period_label, note, created_by)
  values (
    p_member_id, p_championship_id, v_trophy.id, p_titles_count,
    nullif(btrim(coalesce(p_period_label, '')), ''),
    nullif(btrim(coalesce(p_note, '')), ''),
    (select auth.uid())
  )
  on conflict (member_id, championship_id, trophy_id) do update
    set titles_count = least(99, public.csf_legacy_honours.titles_count + excluded.titles_count),
        period_label = coalesce(excluded.period_label, public.csf_legacy_honours.period_label),
        note = coalesce(excluded.note, public.csf_legacy_honours.note),
        updated_at = now()
  returning id into v_id;

  select to_jsonb(h) into v_after from public.csf_legacy_honours h where h.id = v_id;

  perform public.csf_log_audit(
    'legacy_honour.add', 'csf_legacy_honours', v_id::text, v_before, v_after, null);

  return v_id;
end;
$$;

revoke all on function public.csf_add_legacy_honour(uuid, uuid, text, int, text, text) from public, anon;
grant execute on function public.csf_add_legacy_honour(uuid, uuid, text, int, text, text) to authenticated;

commit;
