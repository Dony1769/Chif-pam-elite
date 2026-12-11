-- CSFMMPH — annulation du cloisonnement de l'inscription.
-- Restaure tous les déclencheurs ChifPam d'origine depuis la sauvegarde prise
-- par 20261210120500_csfmmph_auth_router.sql, puis retire le déclencheur CSFMMPH.
-- À exécuter uniquement si le routeur d'inscription doit être retiré.

begin;

drop trigger if exists csf_provision_member_after on auth.users;

do $$
declare
  backup record;
  v_restored int := 0;
begin
  for backup in
    select distinct on (trigger_name) trigger_name, trigger_def
    from public.csf_auth_trigger_backup
    order by trigger_name, id desc
  loop
    execute format('drop trigger if exists %I on auth.users', backup.trigger_name);
    execute backup.trigger_def;
    v_restored := v_restored + 1;
    raise notice 'CSFMMPH: déclencheur % restauré.', backup.trigger_name;
  end loop;

  if v_restored = 0 then
    raise exception 'CSFMMPH: aucune sauvegarde de déclencheur disponible.';
  end if;
end $$;

commit;
