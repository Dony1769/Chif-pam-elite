-- CSFMMPH — autorisations, RLS, immutabilité, stockage.
-- Aucune écriture directe depuis le client : tout passe par RPC.

begin;

-- Fonctions de garde --------------------------------------------------------

create or replace function public.csf_is_principal()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.csf_admin_assignments a
    where a.member_id = (select auth.uid()) and a.role = 'principal' and a.revoked_at is null
  );
$$;

create or replace function public.csf_is_council()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.csf_admin_assignments a
    where a.member_id = (select auth.uid()) and a.role = 'council' and a.revoked_at is null
  );
$$;

create or replace function public.csf_is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.csf_is_principal() or public.csf_is_council();
$$;

create or replace function public.csf_can_manage_championship(p_championship_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.csf_is_principal() or exists (
    select 1 from public.csf_admin_assignments a
    where a.member_id = (select auth.uid()) and a.role = 'championship'
      and a.championship_id = p_championship_id and a.revoked_at is null
  );
$$;

create or replace function public.csf_can_manage_season(p_season_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.csf_seasons s
    where s.id = p_season_id and public.csf_can_manage_championship(s.championship_id)
  );
$$;

create or replace function public.csf_season_is_public(p_season_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.csf_seasons s
    where s.id = p_season_id and s.status <> 'draft'
  );
$$;

revoke execute on function public.csf_is_principal() from public, anon;
revoke execute on function public.csf_is_council() from public, anon;
revoke execute on function public.csf_is_staff() from public, anon;
revoke execute on function public.csf_can_manage_championship(uuid) from public, anon;
revoke execute on function public.csf_can_manage_season(uuid) from public, anon;
revoke execute on function public.csf_season_is_public(uuid) from public, anon;
grant execute on function public.csf_is_principal() to authenticated;
grant execute on function public.csf_is_council() to authenticated;
grant execute on function public.csf_is_staff() to authenticated;
grant execute on function public.csf_can_manage_championship(uuid) to authenticated;
grant execute on function public.csf_can_manage_season(uuid) to authenticated;
grant execute on function public.csf_season_is_public(uuid) to authenticated, anon;

-- Immutabilité --------------------------------------------------------------

drop trigger if exists csf_assets_immutable on public.csf_participation_assets;
create trigger csf_assets_immutable
  before update or delete on public.csf_participation_assets
  for each row execute function public.csf_forbid_mutation();

drop trigger if exists csf_archives_immutable on public.csf_season_archives;
create trigger csf_archives_immutable
  before update or delete on public.csf_season_archives
  for each row execute function public.csf_forbid_mutation();

drop trigger if exists csf_audit_immutable on public.csf_audit_logs;
create trigger csf_audit_immutable
  before update or delete on public.csf_audit_logs
  for each row execute function public.csf_forbid_mutation();

create or replace function public.csf_guard_archived_season()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_archived timestamptz;
begin
  select s.archived_at into v_archived
  from public.csf_seasons s
  where s.id = coalesce(new.season_id, old.season_id);

  if v_archived is not null and not public.csf_is_principal() then
    raise exception 'CSFMMPH: saison archivée, modification réservée aux ADM principaux.'
      using errcode = 'restrict_violation';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists csf_matches_guard_archive on public.csf_matches;
create trigger csf_matches_guard_archive
  before insert or update or delete on public.csf_matches
  for each row execute function public.csf_guard_archived_season();

drop trigger if exists csf_participations_guard_archive on public.csf_participations;
create trigger csf_participations_guard_archive
  before insert or update or delete on public.csf_participations
  for each row execute function public.csf_guard_archived_season();

-- Index ---------------------------------------------------------------------

create index if not exists csf_members_status_idx on public.csf_members (status);
create index if not exists csf_identity_history_member_idx on public.csf_member_identity_history (member_id, changed_at desc);
create index if not exists csf_seasons_championship_idx on public.csf_seasons (championship_id, label);
create index if not exists csf_participations_season_idx on public.csf_participations (season_id);
create index if not exists csf_participations_member_idx on public.csf_participations (member_id);
create index if not exists csf_assets_season_idx on public.csf_participation_assets (season_id);
create index if not exists csf_assets_member_idx on public.csf_participation_assets (member_id);
create index if not exists csf_matches_season_matchday_idx on public.csf_matches (season_id, matchday);
create index if not exists csf_matches_season_status_idx on public.csf_matches (season_id, status);
create index if not exists csf_matches_home_idx on public.csf_matches (home_participation_id);
create index if not exists csf_matches_away_idx on public.csf_matches (away_participation_id);
create index if not exists csf_results_match_idx on public.csf_match_results (match_id, version desc);
create index if not exists csf_disputes_match_idx on public.csf_result_disputes (match_id, status);
create index if not exists csf_awards_member_idx on public.csf_trophy_awards (member_id);
create index if not exists csf_awards_season_idx on public.csf_trophy_awards (season_id);
create index if not exists csf_events_member_idx on public.csf_member_events (member_id, occurred_at desc);
create index if not exists csf_notifications_member_idx on public.csf_notifications (member_id, created_at desc);
create index if not exists csf_announcements_status_idx on public.csf_announcements (status, published_at desc);
create index if not exists csf_audit_created_idx on public.csf_audit_logs (created_at desc);
create index if not exists csf_audit_actor_idx on public.csf_audit_logs (actor_id);
create index if not exists csf_admin_member_idx on public.csf_admin_assignments (member_id) where revoked_at is null;

-- RLS -----------------------------------------------------------------------

alter table public.csf_platform_settings enable row level security;
alter table public.csf_members enable row level security;
alter table public.csf_member_identity_history enable row level security;
alter table public.csf_championships enable row level security;
alter table public.csf_championship_formats enable row level security;
alter table public.csf_format_versions enable row level security;
alter table public.csf_seasons enable row level security;
alter table public.csf_participation_assets enable row level security;
alter table public.csf_participations enable row level security;
alter table public.csf_admin_assignments enable row level security;
alter table public.csf_matches enable row level security;
alter table public.csf_match_results enable row level security;
alter table public.csf_result_disputes enable row level security;
alter table public.csf_participation_stats enable row level security;
alter table public.csf_season_stats enable row level security;
alter table public.csf_trophies enable row level security;
alter table public.csf_trophy_awards enable row level security;
alter table public.csf_season_archives enable row level security;
alter table public.csf_records enable row level security;
alter table public.csf_hall_of_fame enable row level security;
alter table public.csf_member_events enable row level security;
alter table public.csf_announcements enable row level security;
alter table public.csf_notifications enable row level security;
alter table public.csf_audit_logs enable row level security;

create policy csf_settings_read on public.csf_platform_settings
  for select to anon, authenticated using (true);

create policy csf_members_read_public on public.csf_members
  for select to anon, authenticated using (status = 'active');
create policy csf_members_read_self on public.csf_members
  for select to authenticated using (id = (select auth.uid()));
create policy csf_members_read_staff on public.csf_members
  for select to authenticated using (public.csf_is_staff());

create policy csf_identity_history_read on public.csf_member_identity_history
  for select to authenticated
  using (member_id = (select auth.uid()) or public.csf_is_staff());

create policy csf_championships_read on public.csf_championships
  for select to anon, authenticated using (true);

create policy csf_formats_read on public.csf_championship_formats
  for select to authenticated using (public.csf_is_staff());
create policy csf_format_versions_read on public.csf_format_versions
  for select to authenticated using (public.csf_is_staff());

create policy csf_seasons_read_anon on public.csf_seasons
  for select to anon using (status <> 'draft');
create policy csf_seasons_read_auth on public.csf_seasons
  for select to authenticated
  using (status <> 'draft' or public.csf_can_manage_season(id));

create policy csf_participations_read_anon on public.csf_participations
  for select to anon using (public.csf_season_is_public(season_id));
create policy csf_participations_read_auth on public.csf_participations
  for select to authenticated
  using (public.csf_season_is_public(season_id) or public.csf_can_manage_season(season_id));

create policy csf_assets_read on public.csf_participation_assets
  for select to anon, authenticated using (true);

create policy csf_admin_assignments_read on public.csf_admin_assignments
  for select to authenticated
  using (member_id = (select auth.uid()) or public.csf_is_staff());

create policy csf_matches_read_anon on public.csf_matches
  for select to anon using (public.csf_season_is_public(season_id));
create policy csf_matches_read_auth on public.csf_matches
  for select to authenticated
  using (public.csf_season_is_public(season_id) or public.csf_can_manage_season(season_id));

create policy csf_results_read_anon on public.csf_match_results
  for select to anon using (validated_at is not null);
create policy csf_results_read_auth on public.csf_match_results
  for select to authenticated
  using (
    validated_at is not null
    or public.csf_can_manage_season(
      (select m.season_id from public.csf_matches m where m.id = match_id)
    )
  );

create policy csf_disputes_read on public.csf_result_disputes
  for select to authenticated
  using (
    public.csf_is_staff()
    or opened_by = (select auth.uid())
    or exists (
      select 1 from public.csf_matches m
      join public.csf_participations p
        on p.id in (m.home_participation_id, m.away_participation_id)
      where m.id = match_id and p.member_id = (select auth.uid())
    )
  );

create policy csf_participation_stats_read on public.csf_participation_stats
  for select to anon, authenticated
  using (exists (
    select 1 from public.csf_participations p
    where p.id = participation_id and public.csf_season_is_public(p.season_id)
  ));

create policy csf_season_stats_read on public.csf_season_stats
  for select to anon, authenticated
  using (public.csf_season_is_public(season_id));

create policy csf_trophies_read on public.csf_trophies
  for select to anon, authenticated using (true);
create policy csf_trophy_awards_read on public.csf_trophy_awards
  for select to anon, authenticated using (true);
create policy csf_archives_read on public.csf_season_archives
  for select to anon, authenticated using (true);
create policy csf_records_read on public.csf_records
  for select to anon, authenticated using (true);
create policy csf_hall_of_fame_read on public.csf_hall_of_fame
  for select to anon, authenticated using (true);

create policy csf_member_events_read_anon on public.csf_member_events
  for select to anon
  using (exists (select 1 from public.csf_members m where m.id = member_id and m.status = 'active'));
create policy csf_member_events_read_auth on public.csf_member_events
  for select to authenticated
  using (
    member_id = (select auth.uid())
    or public.csf_is_staff()
    or exists (select 1 from public.csf_members m where m.id = member_id and m.status = 'active')
  );

create policy csf_announcements_read_anon on public.csf_announcements
  for select to anon using (status = 'published');
create policy csf_announcements_read_auth on public.csf_announcements
  for select to authenticated using (status = 'published' or public.csf_is_staff());

create policy csf_notifications_read on public.csf_notifications
  for select to authenticated using (member_id = (select auth.uid()));

create policy csf_audit_read on public.csf_audit_logs
  for select to authenticated using (public.csf_is_principal());

-- Privilèges ----------------------------------------------------------------

do $$
declare
  v_table text;
  v_readable text[] := array[
    'csf_platform_settings', 'csf_members', 'csf_championships', 'csf_seasons',
    'csf_participation_assets', 'csf_participations', 'csf_matches',
    'csf_match_results', 'csf_participation_stats', 'csf_season_stats',
    'csf_trophies', 'csf_trophy_awards', 'csf_season_archives', 'csf_records',
    'csf_hall_of_fame', 'csf_member_events', 'csf_announcements'
  ];
  v_all text[] := array[
    'csf_platform_settings', 'csf_members', 'csf_member_identity_history',
    'csf_championships', 'csf_championship_formats', 'csf_format_versions',
    'csf_seasons', 'csf_participation_assets', 'csf_participations',
    'csf_admin_assignments', 'csf_matches', 'csf_match_results',
    'csf_result_disputes', 'csf_participation_stats', 'csf_season_stats',
    'csf_trophies', 'csf_trophy_awards', 'csf_season_archives', 'csf_records',
    'csf_hall_of_fame', 'csf_member_events', 'csf_announcements',
    'csf_notifications', 'csf_audit_logs'
  ];
begin
  foreach v_table in array v_all loop
    execute format('revoke all on table public.%I from anon, authenticated', v_table);
  end loop;
  foreach v_table in array v_readable loop
    execute format('grant select on table public.%I to anon, authenticated', v_table);
  end loop;
  execute 'grant select on table public.csf_admin_assignments to authenticated';
  execute 'grant select on table public.csf_result_disputes to authenticated';
  execute 'grant select on table public.csf_notifications to authenticated';
  execute 'grant select on table public.csf_audit_logs to authenticated';
  execute 'grant select on table public.csf_member_identity_history to authenticated';
  execute 'grant select on table public.csf_championship_formats to authenticated';
  execute 'grant select on table public.csf_format_versions to authenticated';
  revoke all on sequence public.csf_member_code_seq from anon, authenticated;
  revoke all on sequence public.csf_audit_logs_id_seq from anon, authenticated;
end $$;

-- Stockage ------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('csf-avatars', 'csf-avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('csf-participation-logos', 'csf-participation-logos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('csf-championship-logos', 'csf-championship-logos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('csf-trophy-assets', 'csf-trophy-assets', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('csf-news-images', 'csf-news-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists csf_public_asset_read on storage.objects;
create policy csf_public_asset_read on storage.objects
  for select to anon, authenticated
  using (bucket_id in (
    'csf-avatars', 'csf-participation-logos', 'csf-championship-logos',
    'csf-trophy-assets', 'csf-news-images'
  ));

commit;
