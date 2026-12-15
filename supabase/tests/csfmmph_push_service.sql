-- CSFMMPH — service de notifications push : règlement de la file, état, relance.
--
-- À exécuter depuis la racine du dépôt, sur une base locale migrée :
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_push_service.sql
--
-- Un écart lève une exception ; la sortie « OK » finale vaut validation.

\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000701', 'push-principal@seed.test'),
  ('00000000-0000-0000-0000-000000000702', 'push-player@seed.test')
on conflict (id) do nothing;

insert into public.csf_members (id, nickname) values
  ('00000000-0000-0000-0000-000000000701', 'PUSH_PRINCIPAL'),
  ('00000000-0000-0000-0000-000000000702', 'PUSH_PLAYER')
on conflict (id) do nothing;

update public.csf_members set community_code = 'PUSH-701'
 where id = '00000000-0000-0000-0000-000000000701';
update public.csf_members set community_code = 'PUSH-702'
 where id = '00000000-0000-0000-0000-000000000702';

insert into public.csf_admin_assignments (member_id, role)
select '00000000-0000-0000-0000-000000000701', 'principal'
where not exists (
  select 1 from public.csf_admin_assignments
  where member_id = '00000000-0000-0000-0000-000000000701'
    and role = 'principal' and revoked_at is null
);

-- Privilèges ----------------------------------------------------------------

do $$
begin
  if has_function_privilege('authenticated', 'public.csf_push_settle(jsonb)', 'execute') then
    raise exception 'ECHEC: csf_push_settle ne doit pas être exécutable par un compte connecté.';
  end if;
  if has_function_privilege('anon', 'public.csf_push_status()', 'execute') then
    raise exception 'ECHEC: csf_push_status ne doit pas être exécutable par anon.';
  end if;
  if not has_function_privilege('service_role', 'public.csf_push_settle(jsonb)', 'execute') then
    raise exception 'ECHEC: le serveur (service_role) doit pouvoir régler la file.';
  end if;
end $$;

-- File de départ ------------------------------------------------------------
-- Une diffusion générale livrée, un résultat refusé, un échec définitif.

delete from public.csf_push_outbox;

select public.csf_push_enqueue(null, 'news', 'Communiqué officiel', 'La saison ouvre.', '/csfmmph/news/saison');
select public.csf_push_enqueue(
  array['00000000-0000-0000-0000-000000000702'::uuid],
  'result', 'Résultat validé', 'PUSH_PLAYER 2–1 RIVAL', '/csfmmph/championships/test'
);
select public.csf_push_enqueue(
  array['00000000-0000-0000-0000-000000000702'::uuid],
  'trophy', 'Nouveau trophée', 'MVP — saison 1', '/csfmmph/trophies'
);

do $$
declare
  v_news bigint;
  v_result bigint;
  v_trophy bigint;
  v_settled int;
begin
  select id into v_news from public.csf_push_outbox where kind = 'news';
  select id into v_result from public.csf_push_outbox where kind = 'result';
  select id into v_trophy from public.csf_push_outbox where kind = 'trophy';

  v_settled := public.csf_push_settle(jsonb_build_array(
    jsonb_build_object('id', v_news, 'delivered', true, 'attempts', 0, 'last_error', null),
    jsonb_build_object(
      'id', v_result, 'delivered', false, 'attempts', 2,
      'last_error', 'Push service responded with 410'
    ),
    jsonb_build_object(
      'id', v_trophy, 'delivered', false, 'attempts', 5,
      'last_error', repeat('x', 900)
    )
  ));

  if v_settled <> 3 then
    raise exception 'ECHEC: règlement — 3 lignes attendues, % obtenues.', v_settled;
  end if;

  if not exists (
    select 1 from public.csf_push_outbox
    where id = v_news and sent_at is not null and last_error is null
  ) then
    raise exception 'ECHEC: une ligne livrée doit être clôturée sans erreur.';
  end if;

  if not exists (
    select 1 from public.csf_push_outbox
    where id = v_result and sent_at is null and attempts = 2
      and last_error = 'Push service responded with 410'
  ) then
    raise exception 'ECHEC: une ligne refusée doit rester en file avec son erreur.';
  end if;

  if not exists (
    select 1 from public.csf_push_outbox
    where id = v_trophy and length(last_error) = 300
  ) then
    raise exception 'ECHEC: l’erreur conservée doit être tronquée à 300 caractères.';
  end if;
end $$;

select 'OK — règlement de la file';

-- État et lignes récentes, vus par un ADM principal -------------------------

begin;

select set_config(
  'csf_test.trophy',
  (select id::text from public.csf_push_outbox where kind = 'trophy'),
  true
);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000701';

do $$
declare
  v_status jsonb;
  v_recent int;
  v_nickname text;
  v_limited int;
begin
  v_status := public.csf_push_status();

  if (v_status ->> 'pending')::int <> 1 then
    raise exception 'ECHEC: état — 1 ligne en file attendue, % obtenue.', v_status ->> 'pending';
  end if;
  if (v_status ->> 'retrying')::int <> 1 then
    raise exception 'ECHEC: état — 1 ligne en échec attendue, % obtenue.', v_status ->> 'retrying';
  end if;
  if (v_status ->> 'abandoned')::int <> 1 then
    raise exception 'ECHEC: état — 1 ligne abandonnée attendue, % obtenue.', v_status ->> 'abandoned';
  end if;
  if (v_status ->> 'sent_24h')::int <> 1 then
    raise exception 'ECHEC: état — 1 ligne livrée attendue, % obtenue.', v_status ->> 'sent_24h';
  end if;
  if (v_status ->> 'max_attempts')::int <> 5 then
    raise exception 'ECHEC: état — 5 tentatives attendues, % obtenues.', v_status ->> 'max_attempts';
  end if;

  select count(*) into v_recent from public.csf_push_recent(25);
  if v_recent <> 3 then
    raise exception 'ECHEC: lignes récentes — 3 attendues, % obtenues.', v_recent;
  end if;

  select r.member_nickname into v_nickname
    from public.csf_push_recent(25) r
   where r.kind = 'result';
  if v_nickname is distinct from 'PUSH_PLAYER' then
    raise exception 'ECHEC: destinataire — PUSH_PLAYER attendu, % obtenu.', v_nickname;
  end if;

  select r.member_nickname into v_nickname
    from public.csf_push_recent(25) r
   where r.kind = 'news';
  if v_nickname is not null then
    raise exception 'ECHEC: une diffusion générale ne doit pas nommer de destinataire.';
  end if;

  select count(*) into v_limited from public.csf_push_recent(0);
  if v_limited <> 1 then
    raise exception 'ECHEC: la limite doit rester au moins 1 (obtenu %).', v_limited;
  end if;
end $$;

-- Relance d'une ligne abandonnée --------------------------------------------

do $$
begin
  perform public.csf_push_retry(current_setting('csf_test.trophy')::bigint);
end $$;

reset role;

do $$
declare
  v_trophy bigint := current_setting('csf_test.trophy')::bigint;
begin
  if not exists (
    select 1 from public.csf_push_outbox
    where id = v_trophy and attempts = 0 and last_error is null and sent_at is null
  ) then
    raise exception 'ECHEC: la relance doit remettre la ligne à zéro.';
  end if;

  if not exists (
    select 1 from public.csf_audit_logs
    where action = 'push.retry' and entity_id = v_trophy::text
  ) then
    raise exception 'ECHEC: la relance doit laisser une trace dans le journal d’audit.';
  end if;
end $$;

rollback;

select 'OK — état du service et relance';

-- Un player ordinaire n’y a pas accès ---------------------------------------

begin;

select set_config(
  'csf_test.trophy',
  (select id::text from public.csf_push_outbox where kind = 'trophy'),
  true
);

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000702';

do $$
declare
  v_status_blocked boolean := false;
  v_retry_blocked boolean := false;
begin
  begin
    perform public.csf_push_status();
  exception when others then
    v_status_blocked := sqlerrm like '%csf_push_forbidden%';
  end;

  begin
    perform public.csf_push_retry(current_setting('csf_test.trophy')::bigint);
  exception when others then
    v_retry_blocked := sqlerrm like '%csf_push_forbidden%';
  end;

  if not v_status_blocked then
    raise exception 'ECHEC: un player ne doit pas lire l’état du service push.';
  end if;
  if not v_retry_blocked then
    raise exception 'ECHEC: un player ne doit pas relancer une notification.';
  end if;
end $$;

rollback;

select 'OK — état du service réservé aux ADM principaux';

delete from public.csf_push_outbox;

select 'OK — service de notifications push';
