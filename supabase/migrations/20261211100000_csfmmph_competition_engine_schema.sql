-- CSFMMPH — moteur de compétitions v2 : schéma additif.
-- Aucune table, colonne ou donnée existante n'est supprimée.
-- Les saisons historiques restent lisibles via les colonnes existantes.
-- Les nouvelles structures sont optionnelles et activées progressivement.

begin;

-- 1. Catégories de championnats ------------------------------------------------

alter table public.csf_championships
  add column if not exists kind text not null default 'league'
    check (kind in ('league', 'cup', 'special')),
  add column if not exists tier int,
  add column if not exists is_permanent boolean not null default true,
  add column if not exists sort_order int not null default 100,
  add column if not exists rules jsonb not null default '{}'::jsonb;

-- 2. Formats : ouverture au constructeur personnalisé -------------------------

alter table public.csf_championship_formats
  drop constraint if exists csf_championship_formats_kind_check;
alter table public.csf_championship_formats
  add constraint csf_championship_formats_kind_check
  check (kind in ('league_single', 'league_double', 'knockout_single', 'groups', 'groups_knockout', 'custom'))
  not valid;
alter table public.csf_championship_formats validate constraint csf_championship_formats_kind_check;

-- 3. Saisons : édition, état de clôture et plan de phases ----------------------

alter table public.csf_seasons
  add column if not exists edition_no text,
  add column if not exists phase_count int not null default 1 check (phase_count >= 1),
  add column if not exists ready_to_close_at timestamptz,
  add column if not exists final_ranking_ready boolean not null default false;

alter table public.csf_seasons
  drop constraint if exists csf_seasons_status_check;
alter table public.csf_seasons
  add constraint csf_seasons_status_check
  check (status in ('draft', 'registration', 'scheduled', 'running', 'ready_to_close', 'suspended', 'completed', 'archived'))
  not valid;
alter table public.csf_seasons validate constraint csf_seasons_status_check;

-- 4. Inscriptions et candidatures ---------------------------------------------

create table if not exists public.csf_season_registration_settings (
  season_id uuid primary key references public.csf_seasons (id) on delete cascade,
  min_participants int not null default 2 check (min_participants >= 2),
  max_participants int check (max_participants is null or max_participants >= 2),
  registration_opens_at timestamptz,
  registration_closes_at timestamptz,
  waitlist_enabled boolean not null default true,
  team_selection_enabled boolean not null default false,
  allow_duplicate_clubs boolean not null default false,
  auto_accept_applications boolean not null default false,
  requires_approval boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint csf_registration_capacity check (
    max_participants is null or max_participants >= min_participants
  ),
  constraint csf_registration_dates check (
    registration_closes_at is null or registration_opens_at is null
    or registration_closes_at >= registration_opens_at
  )
);

drop trigger if exists csf_registration_settings_touch on public.csf_season_registration_settings;
create trigger csf_registration_settings_touch
  before update on public.csf_season_registration_settings
  for each row execute function public.csf_touch_updated_at();

insert into public.csf_season_registration_settings (season_id)
select s.id from public.csf_seasons s
on conflict (season_id) do nothing;

create table if not exists public.csf_season_applications (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.csf_seasons (id) on delete restrict,
  member_id uuid not null references public.csf_members (id) on delete restrict,
  club_id uuid,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'waitlisted', 'withdrawn', 'expired')),
  priority int not null default 0,
  message text,
  decision_reason text,
  decided_by uuid references public.csf_members (id) on delete restrict,
  decided_at timestamptz,
  waitlist_position int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists csf_application_one_active
  on public.csf_season_applications (season_id, member_id)
  where status in ('pending', 'accepted', 'waitlisted');
create index if not exists csf_application_season_status_idx
  on public.csf_season_applications (season_id, status, created_at);
create index if not exists csf_application_member_idx
  on public.csf_season_applications (member_id, created_at desc);

drop trigger if exists csf_application_touch on public.csf_season_applications;
create trigger csf_application_touch
  before update on public.csf_season_applications
  for each row execute function public.csf_touch_updated_at();

-- 5. Catalogue des clubs réels ------------------------------------------------

create table if not exists public.csf_clubs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  short_name text,
  country text,
  league_name text,
  logo_path text,
  primary_color text,
  secondary_color text,
  external_ref text,
  active boolean not null default true,
  created_by uuid references public.csf_members (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint csf_clubs_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

drop trigger if exists csf_clubs_touch on public.csf_clubs;
create trigger csf_clubs_touch
  before update on public.csf_clubs
  for each row execute function public.csf_touch_updated_at();

create table if not exists public.csf_season_clubs (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.csf_seasons (id) on delete cascade,
  club_id uuid not null references public.csf_clubs (id) on delete restrict,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (season_id, club_id)
);

create index if not exists csf_season_clubs_club_idx on public.csf_season_clubs (club_id);

alter table public.csf_season_applications
  add constraint csf_application_club_fk
  foreign key (club_id) references public.csf_clubs (id) on delete restrict;

-- 6. Participations : club et provenance --------------------------------------

alter table public.csf_participations
  add column if not exists club_id uuid references public.csf_clubs (id) on delete restrict,
  add column if not exists club_name_snapshot text,
  add column if not exists club_short_name_snapshot text,
  add column if not exists club_logo_path_snapshot text,
  add column if not exists club_primary_color text,
  add column if not exists club_secondary_color text,
  add column if not exists application_id uuid references public.csf_season_applications (id) on delete set null,
  add column if not exists entry_source text not null default 'admin'
    check (entry_source in ('admin', 'application', 'qualification_direct', 'qualification_playoff', 'replacement'));

create index if not exists csf_participations_season_club_idx
  on public.csf_participations (season_id, club_id)
  where club_id is not null;

-- 7. Phases, groupes, entrées et confrontations --------------------------------

create table if not exists public.csf_season_phases (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.csf_seasons (id) on delete restrict,
  ordinal int not null check (ordinal > 0),
  code text not null,
  name text not null,
  phase_type text not null
    check (phase_type in ('league', 'group', 'knockout', 'playoff', 'placement')),
  settings jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'ready', 'running', 'complete', 'cancelled')),
  auto_advance boolean not null default false,
  source_phase_id uuid references public.csf_season_phases (id) on delete restrict,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  completed_at timestamptz,
  unique (season_id, ordinal),
  unique (season_id, code)
);

create index if not exists csf_phases_season_status_idx
  on public.csf_season_phases (season_id, status, ordinal);

create table if not exists public.csf_phase_groups (
  id uuid primary key default gen_random_uuid(),
  phase_id uuid not null references public.csf_season_phases (id) on delete cascade,
  code text not null,
  name text not null,
  ordinal int not null check (ordinal > 0),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (phase_id, code),
  unique (phase_id, ordinal)
);

create table if not exists public.csf_phase_entries (
  id uuid primary key default gen_random_uuid(),
  phase_id uuid not null references public.csf_season_phases (id) on delete cascade,
  participation_id uuid not null references public.csf_participations (id) on delete restrict,
  group_id uuid references public.csf_phase_groups (id) on delete set null,
  seed int,
  entry_type text not null default 'direct'
    check (entry_type in ('direct', 'qualified', 'bye', 'playoff', 'replacement')),
  source_phase_id uuid references public.csf_season_phases (id) on delete restrict,
  source_position int,
  status text not null default 'active'
    check (status in ('active', 'withdrawn', 'disqualified')),
  created_at timestamptz not null default now(),
  unique (phase_id, participation_id)
);

create index if not exists csf_phase_entries_group_idx on public.csf_phase_entries (phase_id, group_id);

create table if not exists public.csf_ties (
  id uuid primary key default gen_random_uuid(),
  phase_id uuid not null references public.csf_season_phases (id) on delete restrict,
  round_no int not null check (round_no > 0),
  bracket_slot int not null check (bracket_slot > 0),
  home_participation_id uuid references public.csf_participations (id) on delete restrict,
  away_participation_id uuid references public.csf_participations (id) on delete restrict,
  aggregate_home int not null default 0 check (aggregate_home >= 0),
  aggregate_away int not null default 0 check (aggregate_away >= 0),
  winner_participation_id uuid references public.csf_participations (id) on delete restrict,
  status text not null default 'pending'
    check (status in ('pending', 'running', 'complete', 'cancelled')),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (phase_id, round_no, bracket_slot),
  constraint csf_ties_distinct_sides check (
    home_participation_id is null or away_participation_id is null
    or home_participation_id <> away_participation_id
  )
);

-- 8. Matchs et résultats : rattachement aux phases, clubs et penalties ---------

alter table public.csf_matches
  add column if not exists phase_id uuid references public.csf_season_phases (id) on delete restrict,
  add column if not exists group_id uuid references public.csf_phase_groups (id) on delete set null,
  add column if not exists tie_id uuid references public.csf_ties (id) on delete set null,
  add column if not exists round_no int,
  add column if not exists managed_by uuid references public.csf_members (id) on delete set null,
  add column if not exists closed_at timestamptz;

alter table public.csf_matches
  drop constraint if exists csf_matches_stage_check;
alter table public.csf_matches
  add constraint csf_matches_stage_check
  check (stage in ('league', 'group', 'knockout', 'playoff', 'placement'))
  not valid;
alter table public.csf_matches validate constraint csf_matches_stage_check;

create index if not exists csf_matches_phase_idx on public.csf_matches (phase_id, round_no, bracket_slot);
create index if not exists csf_matches_tie_idx on public.csf_matches (tie_id, leg);

alter table public.csf_match_results
  add column if not exists win_method text not null default 'regular'
    check (win_method in ('regular', 'extra_time', 'penalties', 'forfeit', 'aggregate', 'draw'));

-- 9. Classement final, qualifications et incidents ----------------------------

create table if not exists public.csf_season_final_ranking (
  season_id uuid not null references public.csf_seasons (id) on delete restrict,
  participation_id uuid not null references public.csf_participations (id) on delete restrict,
  position int not null check (position > 0),
  group_name text,
  phase_reached text,
  played int not null default 0,
  wins int not null default 0,
  draws int not null default 0,
  losses int not null default 0,
  goals_for int not null default 0,
  goals_against int not null default 0,
  points int not null default 0,
  is_champion boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (season_id, participation_id),
  unique (season_id, position)
);

create table if not exists public.csf_championship_qualification_rules (
  id uuid primary key default gen_random_uuid(),
  source_championship_id uuid not null references public.csf_championships (id) on delete restrict,
  position_from int not null check (position_from > 0),
  position_to int not null check (position_to >= position_from),
  qualification_type text not null
    check (qualification_type in ('direct', 'playoff', 'other')),
  target_championship_id uuid not null references public.csf_championships (id) on delete restrict,
  target_phase_code text,
  priority int not null default 100,
  active boolean not null default true,
  notes text,
  created_by uuid references public.csf_members (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (source_championship_id, position_from, position_to, qualification_type, target_championship_id)
);

create index if not exists csf_qualification_rules_source_idx
  on public.csf_championship_qualification_rules (source_championship_id, active, priority);

create table if not exists public.csf_qualifications (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.csf_members (id) on delete restrict,
  source_participation_id uuid not null references public.csf_participations (id) on delete restrict,
  source_season_id uuid not null references public.csf_seasons (id) on delete restrict,
  source_championship_id uuid not null references public.csf_championships (id) on delete restrict,
  final_position int not null check (final_position > 0),
  rule_id uuid references public.csf_championship_qualification_rules (id) on delete restrict,
  rule_snapshot jsonb not null default '{}'::jsonb,
  qualification_type text not null
    check (qualification_type in ('direct', 'playoff', 'other')),
  target_championship_id uuid not null references public.csf_championships (id) on delete restrict,
  target_season_id uuid references public.csf_seasons (id) on delete restrict,
  target_phase_id uuid references public.csf_season_phases (id) on delete restrict,
  status text not null default 'pending'
    check (status in ('pending', 'placed', 'waitlisted', 'withdrawn', 'rejected', 'expired')),
  placed_at timestamptz,
  decided_by uuid references public.csf_members (id) on delete restrict,
  decision_reason text,
  created_at timestamptz not null default now(),
  unique (source_participation_id, target_championship_id, qualification_type)
);

create unique index if not exists csf_qualification_one_placement
  on public.csf_qualifications (target_season_id, member_id)
  where target_season_id is not null and status = 'placed';
create index if not exists csf_qualifications_target_idx
  on public.csf_qualifications (target_championship_id, status, target_season_id);

create table if not exists public.csf_competition_incidents (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.csf_seasons (id) on delete restrict,
  phase_id uuid references public.csf_season_phases (id) on delete set null,
  match_id uuid references public.csf_matches (id) on delete set null,
  incident_type text not null,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'resolved', 'ignored')),
  resolved_by uuid references public.csf_members (id) on delete restrict,
  resolved_at timestamptz,
  resolution text,
  created_at timestamptz not null default now()
);

create index if not exists csf_incidents_season_status_idx
  on public.csf_competition_incidents (season_id, status, created_at desc);

-- 10. Corrections historiques exceptionnelles ---------------------------------

create table if not exists public.csf_season_archive_revisions (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.csf_seasons (id) on delete restrict,
  version int not null check (version > 0),
  payload jsonb not null,
  content_hash text not null,
  reason text not null,
  created_by uuid not null references public.csf_members (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (season_id, version)
);

-- 11. RLS et privilèges --------------------------------------------------------

alter table public.csf_season_registration_settings enable row level security;
alter table public.csf_season_applications enable row level security;
alter table public.csf_clubs enable row level security;
alter table public.csf_season_clubs enable row level security;
alter table public.csf_season_phases enable row level security;
alter table public.csf_phase_groups enable row level security;
alter table public.csf_phase_entries enable row level security;
alter table public.csf_ties enable row level security;
alter table public.csf_season_final_ranking enable row level security;
alter table public.csf_championship_qualification_rules enable row level security;
alter table public.csf_qualifications enable row level security;
alter table public.csf_competition_incidents enable row level security;
alter table public.csf_season_archive_revisions enable row level security;

drop policy if exists csf_registration_settings_read_anon on public.csf_season_registration_settings;
create policy csf_registration_settings_read_anon on public.csf_season_registration_settings
  for select to anon
  using (public.csf_season_is_public(season_id));
drop policy if exists csf_registration_settings_read_auth on public.csf_season_registration_settings;
create policy csf_registration_settings_read_auth on public.csf_season_registration_settings
  for select to authenticated
  using (public.csf_season_is_public(season_id) or public.csf_can_manage_season(season_id));

drop policy if exists csf_applications_read on public.csf_season_applications;
create policy csf_applications_read on public.csf_season_applications
  for select to authenticated
  using (
    member_id = (select auth.uid())
    or public.csf_is_staff()
    or public.csf_can_manage_season(season_id)
  );

drop policy if exists csf_clubs_read_anon on public.csf_clubs;
create policy csf_clubs_read_anon on public.csf_clubs
  for select to anon using (active);
drop policy if exists csf_clubs_read_auth on public.csf_clubs;
create policy csf_clubs_read_auth on public.csf_clubs
  for select to authenticated using (active or public.csf_is_staff());

drop policy if exists csf_season_clubs_read on public.csf_season_clubs;
create policy csf_season_clubs_read on public.csf_season_clubs
  for select to anon, authenticated using (public.csf_season_is_public(season_id));

drop policy if exists csf_phases_read on public.csf_season_phases;
create policy csf_phases_read on public.csf_season_phases
  for select to anon, authenticated using (public.csf_season_is_public(season_id));

drop policy if exists csf_groups_read on public.csf_phase_groups;
create policy csf_groups_read on public.csf_phase_groups
  for select to anon, authenticated
  using (exists (
    select 1 from public.csf_season_phases p
    where p.id = phase_id and public.csf_season_is_public(p.season_id)
  ));

drop policy if exists csf_entries_read on public.csf_phase_entries;
create policy csf_entries_read on public.csf_phase_entries
  for select to anon, authenticated
  using (exists (
    select 1 from public.csf_season_phases p
    where p.id = phase_id and public.csf_season_is_public(p.season_id)
  ));

drop policy if exists csf_ties_read on public.csf_ties;
create policy csf_ties_read on public.csf_ties
  for select to anon, authenticated
  using (exists (
    select 1 from public.csf_season_phases p
    where p.id = phase_id and public.csf_season_is_public(p.season_id)
  ));

drop policy if exists csf_final_ranking_read on public.csf_season_final_ranking;
create policy csf_final_ranking_read on public.csf_season_final_ranking
  for select to anon, authenticated using (public.csf_season_is_public(season_id));

drop policy if exists csf_qualification_rules_read_anon on public.csf_championship_qualification_rules;
create policy csf_qualification_rules_read_anon on public.csf_championship_qualification_rules
  for select to anon using (active);
drop policy if exists csf_qualification_rules_read_auth on public.csf_championship_qualification_rules;
create policy csf_qualification_rules_read_auth on public.csf_championship_qualification_rules
  for select to authenticated using (active or public.csf_is_staff());

drop policy if exists csf_qualifications_read on public.csf_qualifications;
create policy csf_qualifications_read on public.csf_qualifications
  for select to anon, authenticated
  using (public.csf_season_is_public(source_season_id) or public.csf_is_staff());

drop policy if exists csf_incidents_read on public.csf_competition_incidents;
create policy csf_incidents_read on public.csf_competition_incidents
  for select to authenticated
  using (public.csf_is_staff() or public.csf_can_manage_season(season_id));

drop policy if exists csf_archive_revisions_read on public.csf_season_archive_revisions;
create policy csf_archive_revisions_read on public.csf_season_archive_revisions
  for select to authenticated using (public.csf_is_principal());

do $$
declare
  v_table text;
  v_tables text[] := array[
    'csf_season_registration_settings', 'csf_season_applications', 'csf_clubs',
    'csf_season_clubs', 'csf_season_phases', 'csf_phase_groups',
    'csf_phase_entries', 'csf_ties', 'csf_season_final_ranking',
    'csf_championship_qualification_rules', 'csf_qualifications',
    'csf_competition_incidents', 'csf_season_archive_revisions'
  ];
begin
  foreach v_table in array v_tables loop
    execute format('revoke all on table public.%I from anon, authenticated', v_table);
    execute format('grant select on table public.%I to anon, authenticated', v_table);
  end loop;
  revoke all on table public.csf_season_applications from anon;
  revoke all on table public.csf_competition_incidents from anon;
  revoke all on table public.csf_season_archive_revisions from anon;
end $$;

-- 12. Stockage des logos de clubs ---------------------------------------------

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('csf-club-logos', 'csf-club-logos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update
      set public = excluded.public,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;

    drop policy if exists csf_club_asset_read on storage.objects;
    create policy csf_club_asset_read on storage.objects
      for select to anon, authenticated
      using (bucket_id in (
        'csf-avatars', 'csf-participation-logos', 'csf-championship-logos',
        'csf-trophy-assets', 'csf-news-images', 'csf-club-logos'
      ));
  end if;
end $$;

alter table public.csf_platform_settings
  add column if not exists competition_engine_v2 boolean not null default true;

commit;
