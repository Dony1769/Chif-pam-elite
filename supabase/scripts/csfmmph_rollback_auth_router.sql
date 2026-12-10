-- CSFMMPH — annulation du cloisonnement de l'inscription.
-- Restaure le déclencheur ChifPam d'origine depuis la sauvegarde prise par
-- 20261210120500_csfmmph_auth_router.sql, puis retire le déclencheur CSFMMPH.
-- À exécuter uniquement si le routeur d'inscription doit être retiré.

begin;

drop trigger if exists csf_provision_member_after on auth.users;

do $$
declare
  backup record;
begin
  select * into backup
  from public.csf_auth_trigger_backup
  order by id desc
  limit 1;

  if backup.id is null then
    raise exception 'CSFMMPH: aucune sauvegarde de déclencheur disponible.';
  end if;

  execute format('drop trigger if exists %I on auth.users', backup.trigger_name);
  execute backup.trigger_def;

  raise notice 'CSFMMPH: déclencheur % restauré.', backup.trigger_name;
end $$;

commit;
