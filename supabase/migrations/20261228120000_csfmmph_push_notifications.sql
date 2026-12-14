-- CSFMMPH — notifications push (Web Push).
--
-- Trois objets :
--   csf_push_subscriptions : un abonnement par appareil, rattaché au player ;
--   csf_push_outbox        : file d'envoi alimentée par des déclencheurs ;
--   csf_push_enqueue       : unique porte d'entrée dans la file.
--
-- Les déclencheurs n'écrivent que dans la file : l'envoi réseau se fait côté
-- serveur applicatif, avec la clé privée VAPID, jamais depuis la base.

begin;

-- Abonnements ---------------------------------------------------------------

create table if not exists public.csf_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.csf_members (id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  failure_count int not null default 0,
  constraint csf_push_subscriptions_shape
    check (subscription ? 'endpoint' and subscription ? 'keys')
);

create index if not exists csf_push_subscriptions_member
  on public.csf_push_subscriptions (member_id);

-- File d'envoi --------------------------------------------------------------

create table if not exists public.csf_push_outbox (
  id bigint generated always as identity primary key,
  -- null : diffusion à tous les abonnés
  member_id uuid references public.csf_members (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  url text not null default '/csfmmph',
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  attempts int not null default 0,
  last_error text
);

create index if not exists csf_push_outbox_pending
  on public.csf_push_outbox (created_at) where sent_at is null;

-- Accès ---------------------------------------------------------------------

alter table public.csf_push_subscriptions enable row level security;
alter table public.csf_push_outbox enable row level security;

create policy csf_push_subscriptions_read_self on public.csf_push_subscriptions
  for select to authenticated using (member_id = (select auth.uid()));

-- Aucune écriture directe : abonnement et désabonnement passent par RPC.
grant select on public.csf_push_subscriptions to authenticated;
revoke all on public.csf_push_subscriptions from anon;
revoke all on public.csf_push_outbox from anon, authenticated;
grant all on public.csf_push_subscriptions to service_role;
grant all on public.csf_push_outbox to service_role;

-- Abonnement / désabonnement -------------------------------------------------

create or replace function public.csf_push_subscribe(
  p_subscription jsonb,
  p_user_agent text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_member uuid := (select auth.uid());
  v_endpoint text := p_subscription ->> 'endpoint';
begin
  if v_member is null then
    raise exception 'csf_push_anonymous';
  end if;
  if not exists (
    select 1 from public.csf_members m where m.id = v_member and m.status = 'active'
  ) then
    raise exception 'csf_push_member_required';
  end if;
  if v_endpoint is null or length(v_endpoint) < 12 or p_subscription -> 'keys' is null then
    raise exception 'csf_push_invalid_subscription';
  end if;

  insert into public.csf_push_subscriptions (member_id, endpoint, subscription, user_agent)
  values (
    v_member,
    v_endpoint,
    p_subscription,
    nullif(left(coalesce(p_user_agent, ''), 400), '')
  )
  on conflict (endpoint) do update
    set member_id = excluded.member_id,
        subscription = excluded.subscription,
        user_agent = excluded.user_agent,
        last_seen_at = now(),
        failure_count = 0;
end;
$$;

create or replace function public.csf_push_unsubscribe(p_endpoint text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_member uuid := (select auth.uid());
begin
  if v_member is null then
    raise exception 'csf_push_anonymous';
  end if;
  delete from public.csf_push_subscriptions s
  where s.endpoint = p_endpoint and s.member_id = v_member;
end;
$$;

revoke all on function public.csf_push_subscribe(jsonb, text) from public, anon;
revoke all on function public.csf_push_unsubscribe(text) from public, anon;
grant execute on function public.csf_push_subscribe(jsonb, text) to authenticated;
grant execute on function public.csf_push_unsubscribe(text) to authenticated;

-- Mise en file ---------------------------------------------------------------

create or replace function public.csf_push_enqueue(
  p_member_ids uuid[],
  p_kind text,
  p_title text,
  p_body text,
  p_url text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_member_ids is null or cardinality(p_member_ids) = 0 then
    insert into public.csf_push_outbox (member_id, kind, title, body, url)
    values (null, p_kind, p_title, p_body, p_url);
  else
    insert into public.csf_push_outbox (member_id, kind, title, body, url)
    select distinct m, p_kind, p_title, p_body, p_url
    from unnest(p_member_ids) as m;
  end if;
end;
$$;

revoke all on function public.csf_push_enqueue(uuid[], text, text, text, text)
  from public, anon, authenticated;

-- Déclencheurs ---------------------------------------------------------------
-- Chacun avale ses erreurs : une notification manquée ne doit jamais faire
-- échouer la clôture d'une saison ou la validation d'un résultat.

create or replace function public.csf_push_on_announcement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    if new.status = 'published'
       and (tg_op = 'INSERT' or old.status is distinct from 'published') then
      perform public.csf_push_enqueue(
        null,
        'news',
        'Communiqué officiel',
        new.title,
        '/csfmmph/news/' || new.slug
      );
    end if;
  exception when others then null;
  end;
  return new;
end;
$$;

drop trigger if exists csf_push_announcement on public.csf_announcements;
create trigger csf_push_announcement
  after insert or update of status on public.csf_announcements
  for each row execute function public.csf_push_on_announcement();

create or replace function public.csf_push_on_championship()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    if new.status = 'registration_open'
       and (tg_op = 'INSERT' or old.status is distinct from 'registration_open') then
      perform public.csf_push_enqueue(
        null,
        'registration',
        'Inscriptions ouvertes',
        new.name || ' ouvre ses inscriptions.',
        '/csfmmph/championships/' || new.slug
      );
    end if;
  exception when others then null;
  end;
  return new;
end;
$$;

drop trigger if exists csf_push_championship on public.csf_championships;
create trigger csf_push_championship
  after insert or update of status on public.csf_championships
  for each row execute function public.csf_push_on_championship();

create or replace function public.csf_push_on_result()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_match public.csf_matches;
  v_slug text;
  v_members uuid[];
  v_home text;
  v_away text;
begin
  begin
    if new.validated_at is null then
      return new;
    end if;
    if tg_op = 'UPDATE' and old.validated_at is not null then
      return new;
    end if;

    select * into v_match from public.csf_matches where id = new.match_id;
    if v_match.id is null then
      return new;
    end if;

    select c.slug into v_slug
    from public.csf_seasons s
    join public.csf_championships c on c.id = s.championship_id
    where s.id = v_match.season_id;

    select coalesce(array_agg(distinct p.member_id), '{}') into v_members
    from public.csf_participations p
    where p.id in (v_match.home_participation_id, v_match.away_participation_id)
      and p.member_id is distinct from new.validated_by;

    select coalesce(p.display_name, m.nickname, '?') into v_home
    from public.csf_participations p
    left join public.csf_members m on m.id = p.member_id
    where p.id = v_match.home_participation_id;

    select coalesce(p.display_name, m.nickname, '?') into v_away
    from public.csf_participations p
    left join public.csf_members m on m.id = p.member_id
    where p.id = v_match.away_participation_id;

    perform public.csf_push_enqueue(
      v_members,
      'result',
      'Résultat validé',
      coalesce(v_home, '?') || ' ' || new.home_score || '–' || new.away_score || ' '
        || coalesce(v_away, '?'),
      case when v_slug is null then '/csfmmph' else '/csfmmph/championships/' || v_slug end
    );
  exception when others then null;
  end;
  return new;
end;
$$;

drop trigger if exists csf_push_result on public.csf_match_results;
create trigger csf_push_result
  after insert or update of validated_at on public.csf_match_results
  for each row execute function public.csf_push_on_result();

create or replace function public.csf_push_on_season_closed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_slug text;
  v_members uuid[];
  v_champion text;
begin
  begin
    if new.status <> 'completed' or old.status = 'completed' then
      return new;
    end if;

    select c.slug into v_slug
    from public.csf_championships c where c.id = new.championship_id;

    select coalesce(array_agg(distinct p.member_id), '{}') into v_members
    from public.csf_participations p
    where p.season_id = new.id;

    select coalesce(p.display_name, m.nickname) into v_champion
    from public.csf_participations p
    left join public.csf_members m on m.id = p.member_id
    where p.id = new.champion_participation_id;

    perform public.csf_push_enqueue(
      v_members,
      'season',
      'Saison clôturée',
      new.label || case when v_champion is null then '' else ' — champion : ' || v_champion end,
      case when v_slug is null then '/csfmmph' else '/csfmmph/championships/' || v_slug end
    );
  exception when others then null;
  end;
  return new;
end;
$$;

create or replace function public.csf_push_on_trophy()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_trophy text;
  v_season text;
begin
  begin
    select t.name into v_trophy from public.csf_trophies t where t.id = new.trophy_id;
    select s.label into v_season from public.csf_seasons s where s.id = new.season_id;
    perform public.csf_push_enqueue(
      array[new.member_id],
      'trophy',
      'Nouveau trophée',
      coalesce(v_trophy, 'Trophée') || ' — ' || coalesce(v_season, 'saison'),
      '/csfmmph/trophies'
    );
  exception when others then null;
  end;
  return new;
end;
$$;

drop trigger if exists csf_push_trophy on public.csf_trophy_awards;
create trigger csf_push_trophy
  after insert on public.csf_trophy_awards
  for each row execute function public.csf_push_on_trophy();

create or replace function public.csf_push_on_hall_of_fame()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.csf_push_enqueue(
      array[new.member_id],
      'hall',
      'Hall of Fame',
      'Vous entrez au Hall of Fame CSFMMPH (' || new.induction_year || ').',
      '/csfmmph/hall-of-fame'
    );
  exception when others then null;
  end;
  return new;
end;
$$;

drop trigger if exists csf_push_hall_of_fame on public.csf_hall_of_fame;
create trigger csf_push_hall_of_fame
  after insert on public.csf_hall_of_fame
  for each row execute function public.csf_push_on_hall_of_fame();

drop trigger if exists csf_push_season_closed on public.csf_seasons;
create trigger csf_push_season_closed
  after update of status on public.csf_seasons
  for each row execute function public.csf_push_on_season_closed();

commit;
