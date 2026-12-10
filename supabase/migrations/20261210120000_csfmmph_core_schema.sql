-- CSFMMPH — schéma de base, isolation stricte des données.
-- Aucune table ChifPam n'est modifiée. Tout est préfixé csf_.

begin;

create extension if not exists pgcrypto;

-- Utilitaires ---------------------------------------------------------------

create or replace function public.csf_normalize_nickname(p_value text)
returns text language sql immutable as $$
  select regexp_replace(
    translate(lower(coalesce(p_value, '')),
      'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ',
      'aaaaaaceeeeiiiinooooouuuuyy'),
    '[^a-z0-9]', '', 'g');
$$;

create or replace function public.csf_valid_nickname(p_value text)
returns boolean language sql immutable as $$
  select p_value is not null
     and char_length(btrim(p_value)) between 3 and 24
     and btrim(p_value) ~ '^[A-Za-z0-9][A-Za-z0-9 ._-]*$'
     and public.csf_normalize_nickname(p_value) <> '';
$$;

create or replace function public.csf_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.csf_forbid_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'CSFMMPH: objet historique immuable (%).', tg_table_name
    using errcode = 'restrict_violation';
end;
$$;

-- Réglages ------------------------------------------------------------------

create table if not exists public.csf_platform_settings (
  id boolean primary key default true check (id),
  auth_enabled boolean not null default false,
  public_indexing boolean not null default false,
  launch_year int not null default extract(year from now())::int,
  updated_at timestamptz not null default now()
);
insert into public.csf_platform_settings (id) values (true) on conflict (id) do nothing;

-- Identité ------------------------------------------------------------------

create sequence if not exists public.csf_member_code_seq start 1;

create table if not exists public.csf_members (
  id uuid primary key references auth.users (id) on delete restrict,
  community_code text not null unique,
  nickname text not null,
  nickname_normalized text not null unique,
  full_name text,
  bio text,
  avatar_path text,
  status text not null default 'active'
    check (status in ('active', 'suspended', 'retired')),
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint csf_members_nickname_valid check (public.csf_valid_nickname(nickname)),
  constraint csf_members_nickname_normalized
    check (nickname_normalized = public.csf_normalize_nickname(nickname))
);

create or replace function public.csf_members_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.nickname := btrim(new.nickname);
  new.nickname_normalized := public.csf_normalize_nickname(new.nickname);
  new.community_code := 'CSF-' || lpad(nextval('public.csf_member_code_seq')::text, 6, '0');
  return new;
end;
$$;

drop trigger if exists csf_members_before_insert on public.csf_members;
create trigger csf_members_before_insert
  before insert on public.csf_members
  for each row execute function public.csf_members_before_insert();

drop trigger if exists csf_members_touch on public.csf_members;
create trigger csf_members_touch
  before update on public.csf_members
  for each row execute function public.csf_touch_updated_at();

create table if not exists public.csf_member_identity_history (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.csf_members (id) on delete restrict,
  old_nickname text not null,
  new_nickname text not null,
  changed_by uuid references public.csf_members (id),
  changed_at timestamptz not null default now(),
  reason text
);

-- Championnats, formats, saisons -------------------------------------------

create table if not exists public.csf_championships (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  short_name text,
  description text,
  logo_path text,
  status text not null default 'upcoming'
    check (status in ('upcoming', 'registration_open', 'running', 'suspended', 'completed', 'archived')),
  created_by uuid references public.csf_members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint csf_championships_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

drop trigger if exists csf_championships_touch on public.csf_championships;
create trigger csf_championships_touch
  before update on public.csf_championships
  for each row execute function public.csf_touch_updated_at();

create table if not exists public.csf_championship_formats (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null
    check (kind in ('league_single', 'league_double', 'knockout_single', 'groups', 'groups_knockout')),
  description text,
  created_by uuid references public.csf_members (id),
  created_at timestamptz not null default now()
);

create table if not exists public.csf_format_versions (
  id uuid primary key default gen_random_uuid(),
  format_id uuid not null references public.csf_championship_formats (id) on delete restrict,
  version int not null check (version > 0),
  settings jsonb not null,
  created_by uuid references public.csf_members (id),
  created_at timestamptz not null default now(),
  unique (format_id, version)
);

create table if not exists public.csf_seasons (
  id uuid primary key default gen_random_uuid(),
  championship_id uuid not null references public.csf_championships (id) on delete restrict,
  label text not null,
  format_version_id uuid references public.csf_format_versions (id) on delete restrict,
  settings_snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'draft'
    check (status in ('draft', 'registration', 'scheduled', 'running', 'suspended', 'completed', 'archived')),
  start_date date,
  end_date date,
  participant_count int not null default 0 check (participant_count >= 0),
  match_count int not null default 0 check (match_count >= 0),
  champion_participation_id uuid,
  runner_up_participation_id uuid,
  third_place_participation_id uuid,
  closed_at timestamptz,
  archived_at timestamptz,
  created_by uuid references public.csf_members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (championship_id, label),
  constraint csf_seasons_dates
    check (end_date is null or start_date is null or end_date >= start_date)
);

drop trigger if exists csf_seasons_touch on public.csf_seasons;
create trigger csf_seasons_touch
  before update on public.csf_seasons
  for each row execute function public.csf_touch_updated_at();

create table if not exists public.csf_participation_assets (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.csf_seasons (id) on delete restrict,
  member_id uuid not null references public.csf_members (id) on delete restrict,
  storage_path text not null unique,
  mime_type text,
  byte_size int,
  width int,
  height int,
  sha256 text,
  uploaded_by uuid references public.csf_members (id),
  created_at timestamptz not null default now()
);

create table if not exists public.csf_participations (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.csf_seasons (id) on delete restrict,
  member_id uuid not null references public.csf_members (id) on delete restrict,
  display_name text,
  logo_asset_id uuid references public.csf_participation_assets (id) on delete restrict,
  seed int,
  status text not null default 'active'
    check (status in ('active', 'withdrawn', 'disqualified')),
  joined_at timestamptz not null default now(),
  created_by uuid references public.csf_members (id),
  unique (season_id, member_id)
);

alter table public.csf_seasons
  add constraint csf_seasons_champion_fk foreign key (champion_participation_id)
    references public.csf_participations (id) on delete restrict,
  add constraint csf_seasons_runner_up_fk foreign key (runner_up_participation_id)
    references public.csf_participations (id) on delete restrict,
  add constraint csf_seasons_third_fk foreign key (third_place_participation_id)
    references public.csf_participations (id) on delete restrict;

-- Administration ------------------------------------------------------------

create table if not exists public.csf_admin_assignments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.csf_members (id) on delete restrict,
  role text not null check (role in ('principal', 'council', 'championship')),
  championship_id uuid references public.csf_championships (id) on delete restrict,
  granted_by uuid references public.csf_members (id),
  granted_at timestamptz not null default now(),
  revoked_by uuid references public.csf_members (id),
  revoked_at timestamptz,
  note text,
  constraint csf_admin_scope check ((role = 'championship') = (championship_id is not null))
);

create unique index if not exists csf_admin_one_active_principal
  on public.csf_admin_assignments (member_id)
  where role = 'principal' and revoked_at is null;
create unique index if not exists csf_admin_one_active_council
  on public.csf_admin_assignments (member_id)
  where role = 'council' and revoked_at is null;
create unique index if not exists csf_admin_one_active_championship
  on public.csf_admin_assignments (member_id, championship_id)
  where role = 'championship' and revoked_at is null;

-- Matchs --------------------------------------------------------------------

create table if not exists public.csf_matches (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.csf_seasons (id) on delete restrict,
  stage text not null default 'league'
    check (stage in ('league', 'group', 'knockout', 'placement')),
  round_label text,
  matchday int,
  group_name text,
  bracket_slot int,
  leg int not null default 1 check (leg in (1, 2)),
  home_participation_id uuid references public.csf_participations (id) on delete restrict,
  away_participation_id uuid references public.csf_participations (id) on delete restrict,
  scheduled_at timestamptz,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'pending', 'live', 'submitted', 'validated', 'disputed', 'postponed', 'forfeit', 'cancelled')),
  winner_participation_id uuid references public.csf_participations (id) on delete restrict,
  created_by uuid references public.csf_members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint csf_matches_distinct_sides check (
    home_participation_id is null or away_participation_id is null
    or home_participation_id <> away_participation_id)
);

drop trigger if exists csf_matches_touch on public.csf_matches;
create trigger csf_matches_touch
  before update on public.csf_matches
  for each row execute function public.csf_touch_updated_at();

create table if not exists public.csf_match_results (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.csf_matches (id) on delete restrict,
  version int not null check (version > 0),
  home_score int not null check (home_score >= 0),
  away_score int not null check (away_score >= 0),
  home_penalties int check (home_penalties is null or home_penalties >= 0),
  away_penalties int check (away_penalties is null or away_penalties >= 0),
  is_current boolean not null default true,
  submitted_by uuid references public.csf_members (id),
  submitted_at timestamptz not null default now(),
  validated_by uuid references public.csf_members (id),
  validated_at timestamptz,
  correction_reason text,
  unique (match_id, version)
);

create unique index if not exists csf_match_results_one_current
  on public.csf_match_results (match_id) where is_current;

create table if not exists public.csf_result_disputes (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.csf_matches (id) on delete restrict,
  opened_by uuid not null references public.csf_members (id),
  reason text not null,
  status text not null default 'open' check (status in ('open', 'accepted', 'rejected')),
  resolution text,
  resolved_by uuid references public.csf_members (id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

-- Statistiques, trophées, mémoire ------------------------------------------

create table if not exists public.csf_participation_stats (
  participation_id uuid primary key references public.csf_participations (id) on delete cascade,
  played int not null default 0,
  wins int not null default 0,
  draws int not null default 0,
  losses int not null default 0,
  goals_for int not null default 0,
  goals_against int not null default 0,
  points int not null default 0,
  goal_diff int generated always as (goals_for - goals_against) stored,
  updated_at timestamptz not null default now()
);

create table if not exists public.csf_season_stats (
  season_id uuid not null references public.csf_seasons (id) on delete restrict,
  participation_id uuid not null references public.csf_participations (id) on delete cascade,
  position int not null,
  played int not null,
  wins int not null,
  draws int not null,
  losses int not null,
  goals_for int not null,
  goals_against int not null,
  goal_diff int not null,
  points int not null,
  primary key (season_id, participation_id)
);

create table if not exists public.csf_trophies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text,
  category text not null
    check (category in ('title', 'runner_up', 'third_place', 'cup', 'mvp', 'top_scorer', 'best_attack', 'best_defense', 'revelation', 'special')),
  image_path text,
  created_at timestamptz not null default now()
);

create table if not exists public.csf_trophy_awards (
  id uuid primary key default gen_random_uuid(),
  trophy_id uuid not null references public.csf_trophies (id) on delete restrict,
  season_id uuid not null references public.csf_seasons (id) on delete restrict,
  participation_id uuid references public.csf_participations (id) on delete restrict,
  member_id uuid not null references public.csf_members (id) on delete restrict,
  awarded_by uuid references public.csf_members (id),
  awarded_at timestamptz not null default now(),
  note text,
  unique (season_id, trophy_id, member_id)
);

create table if not exists public.csf_season_archives (
  season_id uuid primary key references public.csf_seasons (id) on delete restrict,
  payload jsonb not null,
  content_hash text not null,
  frozen_at timestamptz not null default now(),
  frozen_by uuid references public.csf_members (id)
);

create table if not exists public.csf_records (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text not null,
  holder_member_id uuid references public.csf_members (id) on delete restrict,
  value numeric not null,
  unit text,
  season_id uuid references public.csf_seasons (id) on delete restrict,
  match_id uuid references public.csf_matches (id) on delete restrict,
  data jsonb not null default '{}'::jsonb,
  computed_at timestamptz not null default now()
);

create table if not exists public.csf_hall_of_fame (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.csf_members (id) on delete restrict,
  category text not null,
  induction_year int not null,
  justification text not null,
  approved_by uuid references public.csf_members (id),
  inducted_at timestamptz not null default now(),
  unique (member_id, category)
);

create table if not exists public.csf_member_events (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.csf_members (id) on delete restrict,
  event_type text not null,
  label text not null,
  description text,
  championship_id uuid references public.csf_championships (id) on delete restrict,
  season_id uuid references public.csf_seasons (id) on delete restrict,
  occurred_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);

create table if not exists public.csf_announcements (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  excerpt text,
  body text not null,
  image_path text,
  category text not null default 'official'
    check (category in ('official', 'registration', 'schedule', 'result', 'champion', 'rules', 'statement')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  author_id uuid references public.csf_members (id),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists csf_announcements_touch on public.csf_announcements;
create trigger csf_announcements_touch
  before update on public.csf_announcements
  for each row execute function public.csf_touch_updated_at();

create table if not exists public.csf_notifications (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.csf_members (id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.csf_audit_logs (
  id bigserial primary key,
  actor_id uuid,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  before_value jsonb,
  after_value jsonb,
  reason text,
  created_at timestamptz not null default now()
);

commit;
