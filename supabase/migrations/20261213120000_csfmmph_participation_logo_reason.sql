-- CSFMMPH — logos de participation : motif d'audit accepté.
--
-- Le client appelle les deux RPC avec `p_reason`, mais aucune ne le déclarait.
-- PostgREST résout une fonction par le nom de ses arguments : la clé inconnue
-- faisait échouer l'appel avec « Could not find the function … in the schema
-- cache » et le logo n'était jamais enregistré. Les signatures portent
-- désormais `p_reason` et le motif est écrit dans le journal d'audit.

begin;

drop function if exists public.csf_attach_participation_logo(uuid, text, text, int, int, int, text);
drop function if exists public.csf_attach_participation_logo(uuid, text, text, int, int, int, text, text);

create function public.csf_attach_participation_logo(
  p_participation_id uuid, p_storage_path text, p_mime_type text default null,
  p_byte_size int default null, p_width int default null, p_height int default null,
  p_sha256 text default null, p_reason text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_p public.csf_participations;
  v_asset uuid;
begin
  select * into v_p from public.csf_participations where id = p_participation_id;
  if v_p.id is null then
    raise exception 'CSFMMPH: participation introuvable.' using errcode = 'no_data_found';
  end if;
  if not public.csf_can_manage_season(v_p.season_id) then
    raise exception 'CSFMMPH: droits insuffisants.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_storage_path), '') = '' then
    raise exception 'CSFMMPH: chemin du logo invalide.' using errcode = 'check_violation';
  end if;

  insert into public.csf_participation_assets
    (season_id, member_id, storage_path, mime_type, byte_size, width, height, sha256, uploaded_by)
  values (v_p.season_id, v_p.member_id, btrim(p_storage_path), p_mime_type, p_byte_size,
          p_width, p_height, p_sha256, (select auth.uid()))
  returning id into v_asset;

  update public.csf_participations set logo_asset_id = v_asset where id = p_participation_id;

  perform public.csf_log_audit('participation.logo', 'csf_participations', p_participation_id::text,
    jsonb_build_object('logo_asset_id', v_p.logo_asset_id),
    jsonb_build_object('logo_asset_id', v_asset),
    p_reason);
  return v_asset;
end;
$$;

revoke all on function public.csf_attach_participation_logo(uuid, text, text, int, int, int, text, text)
  from public, anon;
grant execute on function public.csf_attach_participation_logo(uuid, text, text, int, int, int, text, text)
  to authenticated;

drop function if exists public.csf_clear_participation_logo(uuid);
drop function if exists public.csf_clear_participation_logo(uuid, text);

create function public.csf_clear_participation_logo(p_participation_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_p public.csf_participations;
begin
  select * into v_p from public.csf_participations where id = p_participation_id for update;
  if v_p.id is null then
    raise exception 'CSFMMPH: participation introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_p.season_id);

  update public.csf_participations set logo_asset_id = null where id = p_participation_id;

  perform public.csf_log_audit('participation.logo.remove', 'csf_participations', p_participation_id::text,
    jsonb_build_object('logo_asset_id', v_p.logo_asset_id),
    jsonb_build_object('logo_asset_id', null),
    p_reason);
end;
$$;

revoke all on function public.csf_clear_participation_logo(uuid, text) from public, anon;
grant execute on function public.csf_clear_participation_logo(uuid, text) to authenticated;

-- Les deux fonctions changent d'identité (drop + create) : PostgREST doit
-- recharger son cache avant que le client ne les appelle.
notify pgrst, 'reload schema';

commit;
