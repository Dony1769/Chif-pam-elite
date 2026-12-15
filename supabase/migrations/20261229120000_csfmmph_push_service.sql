-- CSFMMPH — service de notifications push : état de la file, relance, règlement.
--
-- L'envoi réseau reste dans src/server/csfmmph/push.ts : la base ne parle jamais
-- au service de push. Elle conserve en revanche le sort de chaque ligne, pour
-- que l'administration puisse répondre à « pourquoi cette notification n'est
-- jamais arrivée ? ».
--
--   csf_push_settle : écrit le sort d'un lot d'envois (service_role uniquement) ;
--   csf_push_status : compteurs de la file (ADM principaux) ;
--   csf_push_recent : dernières lignes de la file (ADM principaux) ;
--   csf_push_retry  : remet une ligne en attente après un échec (ADM principaux).

begin;

-- Nombre de tentatives avant abandon. Miroir de MAX_ATTEMPTS dans push.ts.
create or replace function public.csf_push_max_attempts()
returns int language sql immutable set search_path = '' as $$ select 5 $$;

revoke all on function public.csf_push_max_attempts() from public, anon;
grant execute on function public.csf_push_max_attempts() to authenticated, service_role;

-- Règlement de la file ------------------------------------------------------
-- p_rows : [{"id": 12, "delivered": true, "attempts": 0, "last_error": null}]
-- Une ligne livrée reçoit `sent_at` ; une ligne en échec garde `sent_at` à null,
-- incrémente `attempts` et conserve la dernière erreur, donc elle sera rejouée.

create or replace function public.csf_push_settle(p_rows jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
begin
  with payload as (
    select (r ->> 'id')::bigint as id,
           coalesce((r ->> 'delivered')::boolean, false) as delivered,
           greatest(coalesce((r ->> 'attempts')::int, 0), 0) as attempts,
           nullif(left(coalesce(r ->> 'last_error', ''), 300), '') as last_error
      from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) as r
  )
  update public.csf_push_outbox o
     set sent_at = case when payload.delivered then now() else o.sent_at end,
         attempts = payload.attempts,
         last_error = payload.last_error
    from payload
   where o.id = payload.id;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.csf_push_settle(jsonb) from public, anon, authenticated;
grant execute on function public.csf_push_settle(jsonb) to service_role;

-- État du service ------------------------------------------------------------

create or replace function public.csf_push_status()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_max int := public.csf_push_max_attempts();
begin
  if not public.csf_is_principal() then
    raise exception 'csf_push_forbidden';
  end if;

  return jsonb_build_object(
    'subscriptions', (select count(*) from public.csf_push_subscriptions),
    'pending', (
      select count(*) from public.csf_push_outbox
      where sent_at is null and attempts < v_max
    ),
    'retrying', (
      select count(*) from public.csf_push_outbox
      where sent_at is null and attempts > 0 and attempts < v_max
    ),
    'abandoned', (
      select count(*) from public.csf_push_outbox
      where sent_at is null and attempts >= v_max
    ),
    'sent_24h', (
      select count(*) from public.csf_push_outbox
      where sent_at >= now() - interval '24 hours'
    ),
    'sent_7d', (
      select count(*) from public.csf_push_outbox
      where sent_at >= now() - interval '7 days'
    ),
    'max_attempts', v_max,
    'last_sent_at', (select max(sent_at) from public.csf_push_outbox),
    'last_error', (
      select o.last_error from public.csf_push_outbox o
      where o.last_error is not null
      order by o.created_at desc, o.id desc
      limit 1
    ),
    'last_error_at', (
      select o.created_at from public.csf_push_outbox o
      where o.last_error is not null
      order by o.created_at desc, o.id desc
      limit 1
    )
  );
end;
$$;

revoke all on function public.csf_push_status() from public, anon;
grant execute on function public.csf_push_status() to authenticated;

create or replace function public.csf_push_recent(p_limit int default 25)
returns table (
  id bigint,
  kind text,
  title text,
  body text,
  url text,
  member_nickname text,
  created_at timestamptz,
  sent_at timestamptz,
  attempts int,
  last_error text
) language plpgsql security definer set search_path = '' as $$
begin
  if not public.csf_is_principal() then
    raise exception 'csf_push_forbidden';
  end if;

  return query
    select o.id, o.kind, o.title, o.body, o.url, m.nickname,
           o.created_at, o.sent_at, o.attempts, o.last_error
      from public.csf_push_outbox o
      left join public.csf_members m on m.id = o.member_id
     order by o.created_at desc, o.id desc
     limit greatest(least(coalesce(p_limit, 25), 100), 1);
end;
$$;

revoke all on function public.csf_push_recent(int) from public, anon;
grant execute on function public.csf_push_recent(int) to authenticated;

-- Relance d'une ligne -------------------------------------------------------

create or replace function public.csf_push_retry(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_before jsonb;
  v_after jsonb;
begin
  if not public.csf_is_principal() then
    raise exception 'csf_push_forbidden';
  end if;

  select to_jsonb(o) into v_before from public.csf_push_outbox o where o.id = p_id;
  if v_before is null then
    raise exception 'csf_push_row_missing';
  end if;

  update public.csf_push_outbox o
     set attempts = 0, last_error = null, sent_at = null
   where o.id = p_id
   returning to_jsonb(o) into v_after;

  perform public.csf_log_audit(
    'push.retry',
    'csf_push_outbox',
    p_id::text,
    v_before,
    v_after,
    'Relance manuelle depuis l’administration'
  );
end;
$$;

revoke all on function public.csf_push_retry(bigint) from public, anon;
grant execute on function public.csf_push_retry(bigint) to authenticated;

commit;
