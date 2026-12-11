-- CSFMMPH — cloisonnement de l'inscription Supabase Auth (Option A).
--
-- À N'APPLIQUER QU'APRÈS avoir exécuté supabase/introspection/csfmmph_preflight.sql
-- et vérifié que chaque déclencheur d'inscription est un déclencheur de ligne
-- INSERT ou UPDATE, sans clause WHEN ni CONSTRAINT TRIGGER.
-- Sinon la migration échoue et n'applique rien (transaction).
--
-- Principe : aucun déclencheur ChifPam n'est renommé ni réécrit. Chaque
-- déclencheur ligne INSERT/UPDATE de auth.users est recréé à l'identique avec
-- une clause WHEN qui l'exclut des comptes CSFMMPH. Un déclencheur
-- supplémentaire provisionne alors le membre CSFMMPH.

begin;

create table if not exists public.csf_auth_trigger_backup (
  id bigserial primary key,
  captured_at timestamptz not null default now(),
  trigger_name text not null,
  trigger_def text not null,
  function_name text not null,
  function_def text not null
);

alter table public.csf_auth_trigger_backup enable row level security;
revoke all on table public.csf_auth_trigger_backup from anon, authenticated;
revoke all on sequence public.csf_auth_trigger_backup_id_seq from anon, authenticated;

create or replace function public.csf_provision_member()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_nickname text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'nickname', '')), '');
begin
  if coalesce(new.raw_user_meta_data ->> 'app', '') <> 'csfmmph' then
    return new;
  end if;
  if v_nickname is null or not public.csf_valid_nickname(v_nickname) then
    raise exception 'CSFMMPH: pseudonyme invalide à la création du compte.'
      using errcode = 'check_violation';
  end if;

  insert into public.csf_members (id, nickname, full_name)
  values (new.id, v_nickname,
          nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''));

  insert into public.csf_member_events (member_id, event_type, label, description)
  values (new.id, 'joined', 'Entrée dans la communauté', 'Création du profil CSFMMPH.');

  return new;
end;
$$;
revoke execute on function public.csf_provision_member() from public, anon, authenticated;

do $$
declare
  v_trg record;
  v_def text;
  v_new_def text;
  v_eligible int := 0;
  v_processed int := 0;
begin
  for v_trg in
    select t.tgname,
           t.tgtype,
           t.oid as tgoid,
           p.proname,
           n.nspname,
           pg_get_triggerdef(t.oid) as trigger_def
    from pg_trigger t
    join pg_proc p on p.oid = t.tgfoid
    join pg_namespace n on n.oid = p.pronamespace
    where t.tgrelid = 'auth.users'::regclass
      and not t.tgisinternal
    order by t.tgname
  loop
    -- seuls les déclencheurs ligne INSERT/UPDATE peuvent porter la clause WHEN
    if (v_trg.tgtype & 1) = 0 or (v_trg.tgtype & 20) = 0 then
      raise notice 'CSFMMPH: déclencheur % ignoré (non ligne INSERT/UPDATE).', v_trg.tgname;
      continue;
    end if;

    v_eligible := v_eligible + 1;
    v_def := v_trg.trigger_def;

    -- déjà cloisonné (notamment notre propre déclencheur lors d'un rejeu)
    if position('csfmmph' in lower(v_def)) > 0 then
      continue;
    end if;

    if position('CONSTRAINT TRIGGER' in upper(v_def)) > 0 then
      raise exception 'CSFMMPH: CONSTRAINT TRIGGER non pris en charge: %', v_def;
    end if;

    if position(' WHEN (' in upper(v_def)) > 0 then
      raise exception 'CSFMMPH: clause WHEN inattendue sur %: %', v_trg.tgname, v_def;
    end if;

    insert into public.csf_auth_trigger_backup
      (trigger_name, trigger_def, function_name, function_def)
    values
      (v_trg.tgname, v_def, v_trg.nspname || '.' || v_trg.proname,
       (select pg_get_functiondef(p.oid)
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = v_trg.nspname and p.proname = v_trg.proname));

    v_new_def := regexp_replace(
      v_def,
      ' EXECUTE (FUNCTION|PROCEDURE)',
      ' WHEN (coalesce(NEW.raw_user_meta_data ->> ''app'', '''') <> ''csfmmph'') EXECUTE \1'
    );
    if v_new_def = v_def then
      raise exception 'CSFMMPH: impossible de réécrire le déclencheur %: %', v_trg.tgname, v_def;
    end if;

    execute format('drop trigger %I on auth.users', v_trg.tgname);
    execute v_new_def;
    v_processed := v_processed + 1;
  end loop;

  if v_eligible = 0 then
    raise exception 'CSFMMPH: aucun déclencheur ligne INSERT/UPDATE sur auth.users. Introspection requise.';
  end if;

  raise notice 'CSFMMPH: % déclencheur(s) ChifPam cloisonné(s).', v_processed;
end $$;

drop trigger if exists csf_provision_member_after on auth.users;
create trigger csf_provision_member_after
  after insert on auth.users
  for each row
  when (coalesce(new.raw_user_meta_data ->> 'app', '') = 'csfmmph')
  execute function public.csf_provision_member();

update public.csf_platform_settings set auth_enabled = true, updated_at = now() where id;

commit;
