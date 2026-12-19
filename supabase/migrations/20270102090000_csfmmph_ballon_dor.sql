-- CSFMMPH — Ballon d'Or ------------------------------------------------------
--
-- Une édition par saison européenne : dix nommés figés depuis les notes, un
-- vote de la communauté sur sept jours, un dépouillement pondéré et une
-- publication par un ADM principal.
--
-- Pondérations : player 1,00 · ADM 1,40 · ADM principal 1,70. Le poids est
-- figé au moment du vote : une promotion ultérieure ne réécrit pas un bulletin.
-- Le scrutin est secret : aucun bulletin n'est lisible publiquement, seuls les
-- agrégats du dépouillement sortent.

begin;

create table if not exists public.csf_ballon_dor_editions (
  id uuid primary key default gen_random_uuid(),
  edition_no int not null unique,
  label text not null,
  status text not null default 'draft'
    check (status in ('draft', 'voting', 'closed', 'published')),
  anchor_season_id uuid references public.csf_seasons (id) on delete restrict,
  candidates_frozen_at timestamptz,
  opens_at timestamptz,
  closes_at timestamptz,
  winner_member_id uuid references public.csf_members (id) on delete restrict,
  published_at timestamptz,
  published_by uuid references public.csf_members (id),
  note text,
  created_by uuid references public.csf_members (id),
  created_at timestamptz not null default now()
);

create table if not exists public.csf_ballon_dor_candidates (
  edition_id uuid not null references public.csf_ballon_dor_editions (id) on delete cascade,
  member_id uuid not null references public.csf_members (id) on delete restrict,
  seed_rank int not null check (seed_rank between 1 and 10),
  seed_rating numeric(4, 2) not null,
  seed_matches int not null default 0,
  seed_coverage numeric(4, 3) not null default 0,
  primary key (edition_id, member_id),
  unique (edition_id, seed_rank)
);

create table if not exists public.csf_ballon_dor_votes (
  edition_id uuid not null references public.csf_ballon_dor_editions (id) on delete cascade,
  voter_member_id uuid not null references public.csf_members (id) on delete restrict,
  candidate_member_id uuid not null references public.csf_members (id) on delete restrict,
  rank int not null check (rank between 1 and 10),
  weight numeric(3, 2) not null check (weight > 0),
  created_at timestamptz not null default now(),
  primary key (edition_id, voter_member_id, candidate_member_id),
  unique (edition_id, voter_member_id, rank),
  constraint csf_ballon_dor_no_self_vote check (voter_member_id <> candidate_member_id)
);

create index if not exists csf_ballon_dor_votes_candidate
  on public.csf_ballon_dor_votes (edition_id, candidate_member_id);

alter table public.csf_ballon_dor_editions enable row level security;
alter table public.csf_ballon_dor_candidates enable row level security;
alter table public.csf_ballon_dor_votes enable row level security;

drop policy if exists csf_ballon_dor_editions_read on public.csf_ballon_dor_editions;
create policy csf_ballon_dor_editions_read on public.csf_ballon_dor_editions
  for select to anon, authenticated using (true);

drop policy if exists csf_ballon_dor_candidates_read on public.csf_ballon_dor_candidates;
create policy csf_ballon_dor_candidates_read on public.csf_ballon_dor_candidates
  for select to anon, authenticated using (true);

-- Scrutin secret : un voter ne relit que son propre bulletin.
drop policy if exists csf_ballon_dor_votes_own on public.csf_ballon_dor_votes;
create policy csf_ballon_dor_votes_own on public.csf_ballon_dor_votes
  for select to authenticated using (voter_member_id = (select auth.uid()));

revoke all on table public.csf_ballon_dor_editions from anon, authenticated;
revoke all on table public.csf_ballon_dor_candidates from anon, authenticated;
revoke all on table public.csf_ballon_dor_votes from anon, authenticated;
grant select on table public.csf_ballon_dor_editions to anon, authenticated;
grant select on table public.csf_ballon_dor_candidates to anon, authenticated;
grant select on table public.csf_ballon_dor_votes to authenticated;

-- Le trophée du Ballon d'Or rejoint le catalogue.
insert into public.csf_trophies (code, name, description, category)
values ('ballon_dor', 'Ballon d’Or', 'Meilleur player de la saison, élu par la communauté.', 'mvp')
on conflict (code) do nothing;

-- Poids d'un bulletin selon le rôle de l'électeur ----------------------------

create or replace function public.csf_ballot_weight(p_member_id uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select case
    when exists (
      select 1 from public.csf_admin_assignments a
      where a.member_id = p_member_id and a.role = 'principal' and a.revoked_at is null
    ) then 1.70
    when exists (
      select 1 from public.csf_admin_assignments a
      where a.member_id = p_member_id and a.role in ('council', 'championship') and a.revoked_at is null
    ) then 1.40
    else 1.00
  end;
$$;

revoke execute on function public.csf_ballot_weight(uuid) from public, anon;

-- Ouverture d'une édition ----------------------------------------------------

create or replace function public.csf_open_ballon_dor(
  p_label text,
  p_candidates jsonb,
  p_anchor_season_id uuid default null,
  p_days int default 7
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_no int;
  v_days int := greatest(1, least(coalesce(p_days, 7), 30));
  v_count int;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: réservé aux ADM principaux.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_label), '') = '' then
    raise exception 'CSFMMPH: libellé obligatoire.' using errcode = 'check_violation';
  end if;

  v_count := coalesce(jsonb_array_length(p_candidates), 0);
  if v_count <> 10 then
    raise exception 'CSFMMPH: dix nommés sont attendus (reçu %).', v_count using errcode = 'check_violation';
  end if;

  if exists (
    select 1 from public.csf_ballon_dor_editions e where e.status in ('voting', 'closed')
  ) then
    raise exception 'CSFMMPH: une édition est déjà en cours.' using errcode = 'check_violation';
  end if;

  select coalesce(max(e.edition_no), 0) + 1 into v_no from public.csf_ballon_dor_editions e;

  insert into public.csf_ballon_dor_editions
    (edition_no, label, status, anchor_season_id, candidates_frozen_at, opens_at, closes_at, created_by)
  values (
    v_no, btrim(p_label), 'voting', p_anchor_season_id, now(), now(), now() + make_interval(days => v_days),
    (select auth.uid())
  )
  returning id into v_id;

  insert into public.csf_ballon_dor_candidates
    (edition_id, member_id, seed_rank, seed_rating, seed_matches, seed_coverage)
  select v_id,
         (item ->> 'memberId')::uuid,
         (item ->> 'rank')::int,
         (item ->> 'rating')::numeric,
         coalesce((item ->> 'matches')::int, 0),
         coalesce((item ->> 'coverage')::numeric, 0)
  from jsonb_array_elements(p_candidates) as item;

  perform public.csf_log_audit('ballon_dor.open', 'csf_ballon_dor_editions', v_id::text, null,
    jsonb_build_object('label', p_label, 'days', v_days, 'candidates', v_count));

  return v_id;
end;
$$;

grant execute on function public.csf_open_ballon_dor(text, jsonb, uuid, int) to authenticated;

-- Bulletin -------------------------------------------------------------------

create or replace function public.csf_cast_ballon_dor_ballot(p_edition_id uuid, p_ranking uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_edition public.csf_ballon_dor_editions;
  v_voter uuid := (select auth.uid());
  v_weight numeric;
  v_distinct int;
begin
  if v_voter is null then
    raise exception 'CSFMMPH: connexion requise.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_edition from public.csf_ballon_dor_editions where id = p_edition_id;
  if v_edition.id is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;
  if v_edition.status <> 'voting' then
    raise exception 'CSFMMPH: le vote n''est pas ouvert.' using errcode = 'check_violation';
  end if;
  if now() > v_edition.closes_at then
    raise exception 'CSFMMPH: le vote est clos.' using errcode = 'check_violation';
  end if;
  if array_length(p_ranking, 1) <> 10 then
    raise exception 'CSFMMPH: classez les dix nommés.' using errcode = 'check_violation';
  end if;

  select count(distinct value) into v_distinct from unnest(p_ranking) as value;
  if v_distinct <> 10 then
    raise exception 'CSFMMPH: chaque nommé ne peut apparaître qu''une fois.' using errcode = 'check_violation';
  end if;

  if exists (
    select 1 from unnest(p_ranking) as value
    where not exists (
      select 1 from public.csf_ballon_dor_candidates c
      where c.edition_id = p_edition_id and c.member_id = value
    )
  ) then
    raise exception 'CSFMMPH: un voté ne fait pas partie des nommés.' using errcode = 'check_violation';
  end if;

  if v_voter = any(p_ranking) then
    raise exception 'CSFMMPH: vous ne pouvez pas voter pour vous-même.' using errcode = 'check_violation';
  end if;

  if not exists (select 1 from public.csf_members m where m.id = v_voter and m.status = 'active') then
    raise exception 'CSFMMPH: seuls les members actifs votent.' using errcode = 'insufficient_privilege';
  end if;

  v_weight := public.csf_ballot_weight(v_voter);

  delete from public.csf_ballon_dor_votes
   where edition_id = p_edition_id and voter_member_id = v_voter;

  insert into public.csf_ballon_dor_votes
    (edition_id, voter_member_id, candidate_member_id, rank, weight)
  select p_edition_id, v_voter, value, ordinality::int, v_weight
  from unnest(p_ranking) with ordinality as t(value, ordinality);

  perform public.csf_log_audit('ballon_dor.vote', 'csf_ballon_dor_editions', p_edition_id::text, null,
    jsonb_build_object('voter', v_voter, 'weight', v_weight));
end;
$$;

grant execute on function public.csf_cast_ballon_dor_ballot(uuid, uuid[]) to authenticated;

-- Dépouillement --------------------------------------------------------------

create or replace function public.csf_ballon_dor_tally(p_edition_id uuid)
returns table (
  member_id uuid,
  nickname text,
  community_code text,
  points numeric,
  firsts int,
  ballots int,
  player_points numeric,
  admin_points numeric,
  principal_points numeric
) language plpgsql stable security definer set search_path = '' as $$
declare
  v_status text;
begin
  select e.status into v_status from public.csf_ballon_dor_editions e where e.id = p_edition_id;
  if v_status is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;
  if v_status not in ('closed', 'published') and not public.csf_is_principal() then
    raise exception 'CSFMMPH: dépouillement réservé aux ADM principaux avant la clôture.'
      using errcode = 'insufficient_privilege';
  end if;

  return query
  with scored as (
    select v.candidate_member_id as candidate,
           sum((11 - v.rank) * v.weight) as pts,
           count(*) filter (where v.rank = 1) as firsts,
           count(*) as ballots,
           sum((11 - v.rank) * v.weight) filter (where v.weight < 1.2) as player_pts,
           sum((11 - v.rank) * v.weight) filter (where v.weight >= 1.2 and v.weight < 1.55) as admin_pts,
           sum((11 - v.rank) * v.weight) filter (where v.weight >= 1.55) as principal_pts
    from public.csf_ballon_dor_votes v
    where v.edition_id = p_edition_id
    group by v.candidate_member_id
  )
  select s.candidate, m.nickname, m.community_code,
         round(s.pts, 2), s.firsts::int, s.ballots::int,
         round(coalesce(s.player_pts, 0), 2),
         round(coalesce(s.admin_pts, 0), 2),
         round(coalesce(s.principal_pts, 0), 2)
  from scored s
  join public.csf_members m on m.id = s.candidate
  order by s.pts desc, s.firsts desc, s.ballots desc, m.nickname;
end;
$$;

grant execute on function public.csf_ballon_dor_tally(uuid) to anon, authenticated;

-- Clôture et publication -----------------------------------------------------

create or replace function public.csf_close_ballon_dor(p_edition_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_edition public.csf_ballon_dor_editions;
begin
  select * into v_edition from public.csf_ballon_dor_editions where id = p_edition_id;
  if v_edition.id is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;
  if not public.csf_is_principal() and now() < v_edition.closes_at then
    raise exception 'CSFMMPH: clôture réservée aux ADM principaux avant l''échéance.'
      using errcode = 'insufficient_privilege';
  end if;
  if v_edition.status <> 'voting' then
    return;
  end if;

  update public.csf_ballon_dor_editions
     set status = 'closed'
   where id = p_edition_id;

  perform public.csf_log_audit('ballon_dor.close', 'csf_ballon_dor_editions', p_edition_id::text, null, null);
end;
$$;

grant execute on function public.csf_close_ballon_dor(uuid) to authenticated;

create or replace function public.csf_publish_ballon_dor(p_edition_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_edition public.csf_ballon_dor_editions;
  v_winner uuid;
  v_trophy uuid;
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

-- Push à la publication ------------------------------------------------------

create or replace function public.csf_push_on_ballon_dor()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.csf_push_enqueue(
      array[new.winner_member_id],
      'hall',
      'Ballon d’Or',
      'Vous remportez le ' || new.label || '.',
      '/csfmmph/ballon-dor'
    );
  exception when others then null;
  end;
  return new;
end;
$$;

drop trigger if exists csf_push_ballon_dor on public.csf_ballon_dor_editions;
create trigger csf_push_ballon_dor
  after update of status on public.csf_ballon_dor_editions
  for each row
  when (new.status = 'published' and old.status <> 'published' and new.winner_member_id is not null)
  execute function public.csf_push_on_ballon_dor();

commit;
