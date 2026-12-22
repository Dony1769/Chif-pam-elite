-- CSFMMPH — Ballon d'Or : cycle automatique.
--
-- Vérifie que la clôture des votes échus, le dépouillement, la publication et
-- l'ouverture de l'édition suivante se font sans intervention humaine.
--
-- Prérequis : harnais Supabase simulé + migrations CSFMMPH appliquées.
-- Exécution : psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_ballon_dor_auto.sql

\set ON_ERROR_STOP on

insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000005' || lpad(n::text, 2, '0'))::uuid,
       'bda' || n || '@ballon.test'
from generate_series(1, 12) as n
on conflict (id) do nothing;

insert into public.csf_members (id, nickname, status)
select ('00000000-0000-0000-0000-0000000005' || lpad(n::text, 2, '0'))::uuid,
       'BDA' || lpad(n::text, 2, '0'), 'active'
from generate_series(1, 12) as n
on conflict (id) do nothing;

-- 11 = électeur, 12 = ADM principal
insert into public.csf_admin_assignments (member_id, role)
values ('00000000-0000-0000-0000-000000000512', 'principal')
on conflict do nothing;

-- L'électeur doit être engagé dans un championnat principal pour voter.
insert into public.csf_championships (id, slug, name, short_name, kind, category)
values ('00000000-0000-0000-0000-00000000be01', 'ballon-auto-league', 'Ballon Auto League', 'BAL', 'league', 'main')
on conflict (id) do nothing;

insert into public.csf_seasons (id, championship_id, label, edition_no, status)
values ('00000000-0000-0000-0000-00000000be02', '00000000-0000-0000-0000-00000000be01',
        'Ballon Auto S1', 'S1', 'running')
on conflict (id) do nothing;

insert into public.csf_participations (season_id, member_id, status)
values ('00000000-0000-0000-0000-00000000be02', '00000000-0000-0000-0000-000000000511', 'active')
on conflict (season_id, member_id) do nothing;

-- Repère : le test de vote peut avoir laissé des éditions derrière lui.
create temp table if not exists csf_ballon_auto_base as
select coalesce(max(edition_no), 0) as base from public.csf_ballon_dor_editions;

-- 0. Aucune édition ne doit s'ouvrir sans nommés -------------------------------

do $$
declare
  v_report jsonb;
begin
  v_report := public.csf_auto_ballon_dor(null, 'Ballon d''Or auto', null, 7);
  if (v_report ->> 'opened') is not null then
    raise exception 'ECHEC: une édition a été ouverte sans nommés';
  end if;
  if exists (
    select 1 from public.csf_ballon_dor_editions
     where edition_no > (select base from csf_ballon_auto_base)
  ) then
    raise exception 'ECHEC: une édition existe alors que rien ne devait s''ouvrir';
  end if;
end $$;

\echo ' OK — aucune édition ne s''ouvre sans nommés'

-- 1. Ouverture manuelle de secours --------------------------------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000512', false);

select public.csf_open_ballon_dor(
  'Ballon d''Or auto 2026',
  (
    select jsonb_agg(jsonb_build_object(
      'memberId', ('00000000-0000-0000-0000-0000000005' || lpad(n::text, 2, '0'))::uuid,
      'rank', n,
      'rating', 9.4 - n * 0.1,
      'matches', 10,
      'coverage', 0.5
    ))
    from generate_series(1, 10) as n
  ),
  null,
  7
);

\echo ' OK — ouverture de secours par un ADM principal'

-- 2. Un bulletin, puis l'échéance passe ---------------------------------------

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000511', false);

select public.csf_cast_ballon_dor_ballot(
  (select id from public.csf_ballon_dor_editions order by edition_no desc limit 1),
  array['00000000-0000-0000-0000-000000000501'::uuid,
        '00000000-0000-0000-0000-000000000502'::uuid,
        '00000000-0000-0000-0000-000000000503'::uuid]
);

update public.csf_ballon_dor_editions set closes_at = now() - interval '1 minute';

\echo ' OK — bulletin déposé, échéance dépassée'

-- 3. Le cycle automatique ferme le tour des players, puis celui des ADM ------

do $$
declare
  v_report jsonb;
begin
  v_report := public.csf_auto_ballon_dor(null, 'Ballon d''Or auto', null, 7);
  if (v_report ->> 'closed')::int <> 1 then
    raise exception 'ECHEC: le vote échu n''a pas été clos (reçu %)', v_report ->> 'closed';
  end if;
  if (v_report ->> 'published')::int <> 0 then
    raise exception 'ECHEC: publication avant le tour des ADM (reçu %)', v_report ->> 'published';
  end if;
  if (select status from public.csf_ballon_dor_editions order by edition_no desc limit 1)
     <> 'admin_voting' then
    raise exception 'ECHEC: le tour des ADM n''est pas ouvert';
  end if;
end $$;

update public.csf_ballon_dor_editions set admin_closes_at = now() - interval '1 minute';

\echo ' OK — tour des players fermé, tour des ADM ouvert'

-- 4. Dépouillement et publication à la fin du tour des ADM --------------------

do $$
declare
  v_report jsonb;
  v_edition public.csf_ballon_dor_editions;
begin
  v_report := public.csf_auto_ballon_dor(null, 'Ballon d''Or auto', null, 7);
  if (v_report ->> 'published')::int <> 1 then
    raise exception 'ECHEC: l''édition n''a pas été publiée (reçu %)', v_report ->> 'published';
  end if;

  select * into v_edition from public.csf_ballon_dor_editions order by edition_no desc limit 1;
  if v_edition.status <> 'published' then
    raise exception 'ECHEC: statut % au lieu de published', v_edition.status;
  end if;
  if v_edition.winner_member_id is distinct from '00000000-0000-0000-0000-000000000501'::uuid then
    raise exception 'ECHEC: lauréat % au lieu du 1er du bulletin', v_edition.winner_member_id;
  end if;
  if not exists (
    select 1 from public.csf_hall_of_fame
     where member_id = v_edition.winner_member_id and category = 'ballon_dor'
  ) then
    raise exception 'ECHEC: le lauréat n''est pas entré au Hall of Fame';
  end if;
  if not exists (
    select 1 from public.csf_member_events
     where member_id = v_edition.winner_member_id and event_type = 'ballon_dor'
  ) then
    raise exception 'ECHEC: aucun événement de carrière pour le lauréat';
  end if;
  if not exists (
    select 1 from public.csf_audit_logs
     where action = 'ballon_dor.publish'
       and (after_value ->> 'automatic')::boolean is true
  ) then
    raise exception 'ECHEC: la publication automatique n''est pas journalisée';
  end if;
end $$;

\echo ' OK — clôture, dépouillement et publication automatiques'

-- 5. Idempotence : un second passage ne change rien ----------------------------

do $$
declare
  v_report jsonb;
begin
  v_report := public.csf_auto_ballon_dor(null, 'Ballon d''Or auto', null, 7);
  if (v_report ->> 'published')::int <> 0 then
    raise exception 'ECHEC: l''édition publiée a été republiée';
  end if;
  if (select count(*) from public.csf_ballon_dor_editions
       where edition_no > (select base from csf_ballon_auto_base)) <> 1 then
    raise exception 'ECHEC: une édition a été ouverte sans saison terminée';
  end if;
end $$;

\echo ' OK — un second passage ne republie rien'

-- 6. Sans bulletin, l'édition close est annulée après sept jours ---------------

do $$
declare
  v_id uuid;
  v_report jsonb;
begin
  insert into public.csf_ballon_dor_editions
    (edition_no, label, status, closes_at)
  values (
    (select max(edition_no) + 1 from public.csf_ballon_dor_editions),
    'Ballon d''Or sans vote', 'closed', now() - interval '8 days'
  )
  returning id into v_id;

  v_report := public.csf_auto_ballon_dor(null, 'Ballon d''Or auto', null, 7);
  if (v_report ->> 'cancelled')::int <> 1 then
    raise exception 'ECHEC: l''édition sans bulletin n''a pas été annulée';
  end if;
  if (select status from public.csf_ballon_dor_editions where id = v_id) <> 'cancelled' then
    raise exception 'ECHEC: statut % au lieu de cancelled',
      (select status from public.csf_ballon_dor_editions where id = v_id);
  end if;
end $$;

\echo ' OK — édition sans bulletin annulée après sept jours'

-- 7. Une saison inachevée n'ouvre rien -----------------------------------------

do $$
declare
  v_season uuid;
  v_report jsonb;
begin
  insert into public.csf_championships (slug, name, kind, category)
  values ('test-ballon-auto', 'Test Ballon auto', 'league', 'main')
  on conflict (slug) do nothing;

  insert into public.csf_seasons (championship_id, label, status, edition_no)
  select id, 'Saison test auto', 'running', '99'
    from public.csf_championships where slug = 'test-ballon-auto'
  returning id into v_season;

  v_report := public.csf_auto_ballon_dor(
    (
      select jsonb_agg(jsonb_build_object(
        'memberId', ('00000000-0000-0000-0000-0000000005' || lpad(n::text, 2, '0'))::uuid,
        'rank', n,
        'rating', 9.0,
        'matches', 8,
        'coverage', 0.4
      ))
      from generate_series(1, 10) as n
    ),
    'Ballon d''Or saison en cours',
    v_season,
    7
  );

  if (v_report ->> 'opened') is not null then
    raise exception 'ECHEC: une édition s''est ouverte sur une saison en cours';
  end if;
end $$;

\echo ' OK — une saison inachevée n''ouvre aucune édition'

-- 8. La saison terminée ouvre l'édition suivante -------------------------------

do $$
declare
  v_season uuid;
  v_report jsonb;
  v_edition public.csf_ballon_dor_editions;
begin
  select id into v_season from public.csf_seasons where edition_no = '99';
  update public.csf_seasons set status = 'completed' where id = v_season;

  v_report := public.csf_auto_ballon_dor(
    (
      select jsonb_agg(jsonb_build_object(
        'memberId', ('00000000-0000-0000-0000-0000000005' || lpad(n::text, 2, '0'))::uuid,
        'rank', n,
        'rating', 9.0,
        'matches', 8,
        'coverage', 0.4
      ))
      from generate_series(1, 10) as n
    ),
    'Ballon d''Or saison close',
    v_season,
    7
  );

  if (v_report ->> 'opened') is null then
    raise exception 'ECHEC: aucune édition ouverte sur une saison terminée';
  end if;

  select * into v_edition from public.csf_ballon_dor_editions
   where id = (v_report ->> 'opened')::uuid;
  if v_edition.status <> 'voting' then
    raise exception 'ECHEC: l''édition ouverte n''est pas en vote (statut %)', v_edition.status;
  end if;
  if v_edition.anchor_season_id is distinct from v_season then
    raise exception 'ECHEC: l''édition n''est pas rattachée à la saison close';
  end if;
  if (select count(*) from public.csf_ballon_dor_candidates where edition_id = v_edition.id) <> 10 then
    raise exception 'ECHEC: les dix nommés n''ont pas été enregistrés';
  end if;
  if v_edition.closes_at <= now() then
    raise exception 'ECHEC: la date de clôture est déjà passée';
  end if;
end $$;

\echo ' OK — la saison terminée ouvre l''édition suivante'

-- 9. Pas de seconde édition pour la même saison --------------------------------

do $$
declare
  v_season uuid;
  v_report jsonb;
begin
  select id into v_season from public.csf_seasons where edition_no = '99';
  update public.csf_ballon_dor_editions set status = 'cancelled'
   where status in ('voting', 'closed');

  v_report := public.csf_auto_ballon_dor(
    (
      select jsonb_agg(jsonb_build_object(
        'memberId', ('00000000-0000-0000-0000-0000000005' || lpad(n::text, 2, '0'))::uuid,
        'rank', n,
        'rating', 9.0,
        'matches', 8,
        'coverage', 0.4
      ))
      from generate_series(1, 10) as n
    ),
    'Ballon d''Or doublon',
    v_season,
    7
  );

  if (v_report ->> 'opened') is not null then
    raise exception 'ECHEC: deux éditions pour la même saison';
  end if;
end $$;

\echo ' OK — pas de seconde édition pour la même saison'

-- 10. Une compétition encore en inscriptions ne bloque pas l'ouverture ---------

do $$
declare
  v_season uuid;
  v_report jsonb;
  v_edition public.csf_ballon_dor_editions;
begin
  insert into public.csf_championships (slug, name, kind, category)
  values ('test-ballon-ligue-100', 'Test Ligue 100', 'league', 'main'),
         ('test-ballon-barrage', 'Test Barrage', 'cup', 'main')
  on conflict (slug) do nothing;

  insert into public.csf_seasons (championship_id, label, status, edition_no)
  select id, 'Ligue terminée', 'completed', '100'
    from public.csf_championships where slug = 'test-ballon-ligue-100'
  returning id into v_season;

  insert into public.csf_seasons (championship_id, label, status, edition_no)
  select id, 'Barrage non lancé', 'registration', '100'
    from public.csf_championships where slug = 'test-ballon-barrage';

  v_report := public.csf_auto_ballon_dor(
    (
      select jsonb_agg(jsonb_build_object(
        'memberId', ('00000000-0000-0000-0000-0000000005' || lpad(n::text, 2, '0'))::uuid,
        'rank', n,
        'rating', 9.0,
        'matches', 8,
        'coverage', 0.4
      ))
      from generate_series(1, 10) as n
    ),
    'Ballon d''Or barrage en attente',
    v_season,
    7
  );

  if (v_report ->> 'opened') is null then
    raise exception 'ECHEC: une compétition en inscriptions bloque encore l''ouverture';
  end if;

  select * into v_edition from public.csf_ballon_dor_editions
   where id = (v_report ->> 'opened')::uuid;
  if v_edition.status <> 'voting' then
    raise exception 'ECHEC: l''édition ouverte n''est pas en vote';
  end if;
end $$;

\echo ' OK — une compétition en inscriptions ne bloque pas l''ouverture'
