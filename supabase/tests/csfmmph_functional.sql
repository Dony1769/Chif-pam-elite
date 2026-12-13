-- CSFMMPH — tests fonctionnels et RLS sur PostgreSQL 15.
-- Prérequis : harnais Supabase simulé + migrations CSFMMPH appliquées.
-- Exécution : psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_functional.sql

\set ON_ERROR_STOP on

-- 1. Inscription ChifPam : profil ChifPam uniquement
insert into auth.users (email, raw_user_meta_data)
values ('alice@chifpam.test', '{"username":"alice","phone":"+50911111111"}'::jsonb);
do $$ begin
  if (select count(*) from public.profiles) <> 1 then raise exception 'ECHEC: profil ChifPam attendu'; end if;
  if (select count(*) from public.csf_members) <> 0 then raise exception 'ECHEC: membre CSF inattendu'; end if;
end $$;

-- 2. Inscription CSFMMPH : membre CSF uniquement
insert into auth.users (email, raw_user_meta_data)
values ('huiklom@csf.test', '{"app":"csfmmph","nickname":"HUIKLOM","full_name":"Jean H"}'::jsonb)
returning id as huiklom \gset
insert into auth.users (email, raw_user_meta_data)
values ('bob@csf.test', '{"app":"csfmmph","nickname":"BOB"}'::jsonb) returning id as bob \gset
insert into auth.users (email, raw_user_meta_data)
values ('carl@csf.test', '{"app":"csfmmph","nickname":"CARL"}'::jsonb) returning id as carl \gset
insert into auth.users (email, raw_user_meta_data)
values ('dina@csf.test', '{"app":"csfmmph","nickname":"DINA"}'::jsonb) returning id as dina \gset

do $$ begin
  if (select count(*) from public.profiles) <> 1 then
    raise exception 'ECHEC: profil ChifPam cree pour un compte CSF';
  end if;
  if (select count(*) from public.csf_members) <> 4 then
    raise exception 'ECHEC: 4 membres CSF attendus';
  end if;
  if (select community_code from public.csf_members where nickname = 'HUIKLOM') <> 'CSF-000001' then
    raise exception 'ECHEC: code communautaire';
  end if;
end $$;

-- 3. Pseudonyme dupliqué refusé
do $$ begin
  begin
    insert into auth.users (email, raw_user_meta_data)
    values ('dup@csf.test', '{"app":"csfmmph","nickname":"huiklom"}'::jsonb);
    raise exception 'ECHEC: doublon accepte';
  exception when unique_violation then null;
  end;
end $$;

-- 4. Bootstrap du premier ADM principal (exploitation, une seule fois)
insert into public.csf_admin_assignments (member_id, role, note)
values (:'huiklom', 'principal', 'Bootstrap propriétaire');

-- 5. Parcours complet en tant qu'ADM principal
select set_config('test.huiklom', :'huiklom', false);
set role authenticated;
set request.jwt.claim.sub = :'huiklom';

select public.csf_create_championship('csfmmph-ligue-1', 'CSFMMPH Ligue 1') as champ \gset
select public.csf_create_format('Ligue aller simple', 'league_single',
  '{"points_win":3,"points_draw":1,"points_loss":0,"tiebreakers":["points","h2h","goal_diff","goals_for","wins"],"forfeit_score":3}'::jsonb) as fmt \gset
select (select id from public.csf_format_versions where format_id = :'fmt') as fv \gset
select public.csf_create_season(:'champ', '2026', :'fv', '2026-01-01', '2026-06-30') as season \gset
select set_config('test.season', :'season', false);
select public.csf_open_season_registration(:'season');
select public.csf_set_participants(:'season', array[:'huiklom', :'bob', :'carl', :'dina']::uuid[]);

do $$
declare
  v_season uuid := current_setting('test.season')::uuid;
  ids uuid[];
  v_m uuid;
begin
  select array_agg(p.id order by m.nickname) into ids
  from public.csf_participations p
  join public.csf_members m on m.id = p.member_id
  where p.season_id = v_season;

  perform public.csf_replace_fixtures(v_season, jsonb_build_array(
    jsonb_build_object('stage','league','round_label','Journée 1','matchday',1,'home_participation_id',ids[1],'away_participation_id',ids[2]),
    jsonb_build_object('stage','league','round_label','Journée 1','matchday',1,'home_participation_id',ids[3],'away_participation_id',ids[4]),
    jsonb_build_object('stage','league','round_label','Journée 2','matchday',2,'home_participation_id',ids[1],'away_participation_id',ids[3]),
    jsonb_build_object('stage','league','round_label','Journée 2','matchday',2,'home_participation_id',ids[2],'away_participation_id',ids[4]),
    jsonb_build_object('stage','league','round_label','Journée 3','matchday',3,'home_participation_id',ids[1],'away_participation_id',ids[4]),
    jsonb_build_object('stage','league','round_label','Journée 3','matchday',3,'home_participation_id',ids[2],'away_participation_id',ids[3])
  ));

  for v_m in select id from public.csf_matches where season_id = v_season loop
    perform public.csf_submit_result(v_m, 2, 1);
    perform public.csf_validate_result(v_m);
  end loop;

  if (select count(*) from public.csf_matches
      where season_id = v_season and status = 'validated') <> 6 then
    raise exception 'ECHEC: matchs non valides';
  end if;
  if (select sum(played) from public.csf_participation_stats s
      join public.csf_participations p on p.id = s.participation_id
      where p.season_id = v_season) <> 12 then
    raise exception 'ECHEC: total de matchs joues';
  end if;
end $$;

do $$
declare
  v_season uuid := current_setting('test.season')::uuid;
begin
  if (select count(*) from public.csf_season_standings(v_season)) <> 4 then
    raise exception 'ECHEC: classement incomplet';
  end if;
  if (select sum(points) from public.csf_season_standings(v_season)) <> 18 then
    raise exception 'ECHEC: total de points';
  end if;
  if (select nickname from public.csf_season_standings(v_season) where "position" = 1) <> 'BOB' then
    raise exception 'ECHEC: premier du classement';
  end if;
end $$;

-- 6. Clôture et idempotence
select public.csf_close_season(:'season');
do $$ begin
  if (select status from public.csf_seasons where id = current_setting('test.season')::uuid) <> 'archived' then
    raise exception 'ECHEC: saison non archivee';
  end if;
  if (select count(*) from public.csf_season_archives where season_id = current_setting('test.season')::uuid) <> 1 then
    raise exception 'ECHEC: archive absente';
  end if;
  if (select count(*) from public.csf_trophy_awards where season_id = current_setting('test.season')::uuid) <> 6 then
    raise exception 'ECHEC: trophees attendus 6, recu %',
      (select count(*) from public.csf_trophy_awards where season_id = current_setting('test.season')::uuid);
  end if;
  if (select count(*) from public.csf_records) < 7 then
    raise exception 'ECHEC: records incomplets';
  end if;
end $$;

select public.csf_close_season(:'season');
do $$ begin
  if (select count(*) from public.csf_trophy_awards where season_id = current_setting('test.season')::uuid) <> 6 then
    raise exception 'ECHEC: cloture non idempotente (doublons)';
  end if;
end $$;

-- 7. Un membre ordinaire ne peut pas créer de championnat
set request.jwt.claim.sub = :'bob';
do $$ begin
  begin
    perform public.csf_create_championship('interdit', 'Interdit');
    raise exception 'ECHEC: creation de championnat autorisee';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 8. Le conseil ne peut pas créer de format
set request.jwt.claim.sub = :'huiklom';
select public.csf_grant_role(:'carl', 'council', null, 'Test conseil');
set request.jwt.claim.sub = :'carl';
do $$ begin
  begin
    perform public.csf_create_format('Interdit', 'league_single',
      '{"points_win":3,"points_draw":1,"points_loss":0}'::jsonb);
    raise exception 'ECHEC: creation de format autorisee au conseil';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 9. ADM de championnat limité à son championnat
set request.jwt.claim.sub = :'huiklom';
select public.csf_grant_role(:'bob', 'championship', :'champ', 'Test ADM championnat');
select public.csf_create_championship('csfmmph-coupe', 'CSFMMPH Coupe') as champ2 \gset
select public.csf_create_season(:'champ2', '2026', :'fv') as season2 \gset
select set_config('test.season2', :'season2', false);
select public.csf_set_participants(:'season2', array[:'bob', :'carl']::uuid[]);

set request.jwt.claim.sub = :'bob';
do $$
declare
  v_season2 uuid := current_setting('test.season2')::uuid;
  ids uuid[];
begin
  select array_agg(p.id order by m.nickname) into ids
  from public.csf_participations p
  join public.csf_members m on m.id = p.member_id
  where p.season_id = v_season2;
  begin
    perform public.csf_replace_fixtures(v_season2, jsonb_build_array(
      jsonb_build_object('home_participation_id', ids[1], 'away_participation_id', ids[2])));
    raise exception 'ECHEC: calendrier genere hors perimetre';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 10. Saison archivée : correction interdite à l'ADM de championnat
do $$
declare
  v_match uuid;
begin
  select m.id into v_match from public.csf_matches m
  where m.season_id = current_setting('test.season')::uuid order by m.id limit 1;
  begin
    perform public.csf_correct_result(v_match, 9, 0, 'Test correction');
    raise exception 'ECHEC: correction sur archive autorisee';
  exception when restrict_violation then null;
  end;
end $$;

-- 11. RLS : lecture publique, écriture refusée
set role anon;
set request.jwt.claim.sub = '';
do $$ begin
  if (select count(*) from public.csf_members) <> 4 then
    raise exception 'ECHEC: lecture publique des membres';
  end if;
  if (select count(*) from public.csf_seasons) <> 1 then
    raise exception 'ECHEC: une seule saison publique attendue';
  end if;
  begin
    insert into public.csf_members (id, nickname) values (current_setting('test.huiklom')::uuid, 'HACK');
    raise exception 'ECHEC: ecriture anonyme autorisee';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 12. La Champions League refuse les candidatures des players
set role authenticated;
set request.jwt.claim.sub = :'huiklom';
select public.csf_create_championship('csfmmph-champions', 'CSFMMPH Champions League') as champ3 \gset
select public.csf_create_season(:'champ3', '2026', :'fv') as season3 \gset
select set_config('test.season3', :'season3', false);
select public.csf_open_season_registration(:'season3');

set request.jwt.claim.sub = :'dina';
do $$
declare
  v_season3 uuid := current_setting('test.season3')::uuid;
begin
  begin
    perform public.csf_submit_application(v_season3, null, 'Test Champions');
    raise exception 'ECHEC: candidature Champions acceptee';
  exception when check_violation then null;
  end;
end $$;

-- 13. Un club ne peut être choisi que par un seul joueur par saison
set role authenticated;
set request.jwt.claim.sub = :'huiklom';
select public.csf_create_championship('csfmmph-la-liga', 'CSFMMPH La Liga') as champ4 \gset
select public.csf_create_season(:'champ4', '2026', :'fv') as season4 \gset
select public.csf_save_club(null, 'real-madrid', 'Real Madrid', 'Real', 'Espagne', 'CSFMMPH La Liga') as club1 \gset
select public.csf_open_season_registration(:'season4');
select public.csf_set_season_clubs(:'season4', array[:'club1']::uuid[]);
select set_config('test.season4', :'season4', false);
select set_config('test.club1', :'club1', false);

set request.jwt.claim.sub = :'dina';
do $$
declare
  v_season uuid := current_setting('test.season4')::uuid;
  v_club uuid := current_setting('test.club1')::uuid;
begin
  perform public.csf_submit_application(v_season, v_club, 'Je prends le Real Madrid');
end $$;

set request.jwt.claim.sub = :'bob';
do $$
declare
  v_season uuid := current_setting('test.season4')::uuid;
  v_club uuid := current_setting('test.club1')::uuid;
  v_free int;
begin
  select count(*) into v_free from public.csf_season_available_clubs(v_season);
  if v_free <> 0 then
    raise exception 'ECHEC: un club deja reserve reste propose';
  end if;
  begin
    perform public.csf_submit_application(v_season, v_club, 'Moi aussi je veux le Real');
    raise exception 'ECHEC: club deja reserve accepte';
  exception when unique_violation then null;
  end;
end $$;

-- 14. La direction affecte un club à un participant déjà inscrit
set role authenticated;
set request.jwt.claim.sub = :'huiklom';
select set_config('test.dina', :'dina', false);
select set_config('test.bob', :'bob', false);
select public.csf_create_season(:'champ4', '2027', :'fv') as season5 \gset
select set_config('test.season5', :'season5', false);
select public.csf_save_club(null, 'fc-barcelone', 'FC Barcelone', 'Barça', 'Espagne', 'CSFMMPH La Liga') as club2 \gset
select set_config('test.club2', :'club2', false);
select public.csf_open_season_registration(:'season5');
select public.csf_set_season_clubs(:'season5', array[:'club1', :'club2']::uuid[]);
select public.csf_set_participants(:'season5', array[:'dina', :'bob']::uuid[]);

do $$
declare
  v_season uuid := current_setting('test.season5')::uuid;
  v_club1 uuid := current_setting('test.club1')::uuid;
  v_club2 uuid := current_setting('test.club2')::uuid;
  v_dina uuid;
  v_bob uuid;
begin
  select id into v_dina from public.csf_participations
  where season_id = v_season and member_id = current_setting('test.dina')::uuid;
  select id into v_bob from public.csf_participations
  where season_id = v_season and member_id = current_setting('test.bob')::uuid;
  if v_dina is null or v_bob is null then
    raise exception 'ECHEC: participations manquantes';
  end if;

  perform public.csf_set_participation_club(v_dina, v_club1);
  if (select club_name_snapshot from public.csf_participations where id = v_dina) <> 'Real Madrid' then
    raise exception 'ECHEC: club non attribue au participant';
  end if;

  begin
    perform public.csf_set_participation_club(v_bob, v_club1);
    raise exception 'ECHEC: club deja attribue accepte';
  exception when unique_violation then null;
  end;

  perform public.csf_set_participation_club(v_bob, v_club2);
  perform public.csf_set_participation_club(v_dina, null);
  if (select club_id from public.csf_participations where id = v_dina) is not null then
    raise exception 'ECHEC: club non retire du participant';
  end if;

  begin
    perform public.csf_set_season_clubs(v_season, array[v_club1]);
    raise exception 'ECHEC: club attribue retire du championnat';
  exception when check_violation then null;
  end;
end $$;

-- 15. La direction attache puis retire un logo de participation
do $$
declare
  v_season uuid := current_setting('test.season5')::uuid;
  v_bob uuid;
begin
  select id into v_bob from public.csf_participations
  where season_id = v_season and member_id = current_setting('test.bob')::uuid;

  perform public.csf_attach_participation_logo(v_bob, 'participations/test/bob.png', 'image/png', 1024);
  if (select logo_asset_id from public.csf_participations where id = v_bob) is null then
    raise exception 'ECHEC: logo de participation non attache';
  end if;

  perform public.csf_clear_participation_logo(v_bob);
  if (select logo_asset_id from public.csf_participations where id = v_bob) is not null then
    raise exception 'ECHEC: logo de participation non retire';
  end if;
end $$;

-- 16. Club hors saison : autorisation automatique et apercu admin
set role authenticated;
set request.jwt.claim.sub = :'huiklom';
select public.csf_save_club(null, 'fc-nantes', 'FC Nantes', 'FCN', 'France', 'CSFMMPH La Liga') as club3 \gset
select set_config('test.club3', :'club3', false);

do $$
declare
  v_season uuid := current_setting('test.season5')::uuid;
  v_club3 uuid := current_setting('test.club3')::uuid;
  v_bob uuid;
begin
  select id into v_bob from public.csf_participations
  where season_id = v_season and member_id = current_setting('test.bob')::uuid;

  perform public.csf_set_participation_club(v_bob, v_club3);
  if not exists (
    select 1 from public.csf_season_clubs
    where season_id = v_season and club_id = v_club3 and active
  ) then
    raise exception 'ECHEC: club hors saison non autorise automatiquement';
  end if;

  if not exists (
    select 1 from public.csf_admin_participations(v_season) p
    where p.participation_id = v_bob and p.club_id = v_club3
  ) then
    raise exception 'ECHEC: apercu admin sans club';
  end if;

  if not exists (
    select 1 from public.csf_admin_season_clubs(v_season) c
    where c.club_id = v_club3 and c.authorized and c.held_by = v_bob
  ) then
    raise exception 'ECHEC: catalogue admin incorrect';
  end if;

  perform public.csf_set_participation_club(v_bob, null);
end $$;

-- 17. Un player déjà engagé ne peut pas déposer une autre candidature
set role authenticated;
set request.jwt.claim.sub = :'huiklom';
select public.csf_create_championship('csfmmph-coupe-engagement', 'CSFMMPH Coupe Engagement') as champ6 \gset
select public.csf_create_season(:'champ6', '2027', :'fv') as season6 \gset
select public.csf_open_season_registration(:'season6');
select set_config('test.season6', :'season6', false);

set request.jwt.claim.sub = :'bob';
do $$
declare
  v_season6 uuid := current_setting('test.season6')::uuid;
  v_message text;
begin
  begin
    perform public.csf_submit_application(v_season6, null, 'Autre coupe');
    raise exception 'ECHEC: candidature acceptee malgre un engagement actif';
  exception when check_violation then
    get stacked diagnostics v_message = message_text;
    if v_message not ilike '%déjà engagé%' then
      raise exception 'ECHEC: message inattendu: %', v_message;
    end if;
  end;
end $$;

set request.jwt.claim.sub = :'carl';
do $$
declare
  v_season6 uuid := current_setting('test.season6')::uuid;
begin
  perform public.csf_submit_application(v_season6, null, 'Coupe');
end $$;

reset role;
reset request.jwt.claim.sub;
select 'TOUS LES TESTS SONT PASSES' as resultat;
