-- CSFMMPH — vérification fonctionnelle de la hiérarchie administrative.
--
-- À exécuter depuis la racine du dépôt, sur une base locale migrée :
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_admin_hierarchy.sql
--
-- Le test sème ses membres, rejoue la migration de hiérarchie (ce qui vérifie
-- aussi son idempotence), puis contrôle chaque règle. Un écart lève une
-- exception ; la sortie « OK » finale vaut validation.

\set ON_ERROR_STOP on

-- Jeu de données -------------------------------------------------------------

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'head@csfmmph.test'),
  ('00000000-0000-0000-0000-000000000002', 'second@csfmmph.test'),
  ('00000000-0000-0000-0000-000000000003', 'council@csfmmph.test'),
  ('00000000-0000-0000-0000-000000000004', 'outsider@csfmmph.test'),
  ('00000000-0000-0000-0000-000000000005', 'council2@csfmmph.test'),
  ('00000000-0000-0000-0000-000000000006', 'council3@csfmmph.test')
on conflict (id) do nothing;

insert into public.csf_members (id, nickname) values
  ('00000000-0000-0000-0000-000000000001', 'IN_GOD_I_BELIEVE'),
  ('00000000-0000-0000-0000-000000000002', 'HUIKLOM'),
  ('00000000-0000-0000-0000-000000000003', 'Conseiller'),
  ('00000000-0000-0000-0000-000000000004', 'Visiteur'),
  ('00000000-0000-0000-0000-000000000005', 'Conseiller Deux'),
  ('00000000-0000-0000-0000-000000000006', 'Conseiller Trois')
on conflict (id) do nothing;

update public.csf_members set community_code = 'TMP-' || right(id::text, 4);
update public.csf_members set community_code = 'CSF-000002'
 where id = '00000000-0000-0000-0000-000000000001';
update public.csf_members set community_code = 'CSF-000003'
 where id = '00000000-0000-0000-0000-000000000002';
update public.csf_members set community_code = 'CSF-000100'
 where id = '00000000-0000-0000-0000-000000000003';
update public.csf_members set community_code = 'CSF-000101'
 where id = '00000000-0000-0000-0000-000000000004';
update public.csf_members set community_code = 'CSF-000102'
 where id = '00000000-0000-0000-0000-000000000005';
update public.csf_members set community_code = 'CSF-000103'
 where id = '00000000-0000-0000-0000-000000000006';

insert into public.csf_championships (slug, name, short_name)
values ('test-league', 'Test League', 'TL')
on conflict (slug) do nothing;

insert into public.csf_seasons (id, championship_id, label, status)
values ('00000000-0000-0000-0000-0000000000aa',
        (select id from public.csf_championships where slug = 'test-league'),
        'Saison test', 'registration')
on conflict (id) do nothing;

-- Application de la migration (nomination + rangs + arbre) --------------------

\i supabase/migrations/20261212120000_csfmmph_admin_hierarchy.sql
\i supabase/migrations/20261213100000_csfmmph_admin_grant_friendly.sql
\i supabase/migrations/20261213120000_csfmmph_participation_logo_reason.sql

-- Les deux ADM principaux fondateurs ------------------------------------------

do $$
declare
  v_head uuid := '00000000-0000-0000-0000-000000000001';
  v_second uuid := '00000000-0000-0000-0000-000000000002';
  v_rank int;
  v_mentor uuid;
begin
  select hierarchy_rank, mentor_id into v_rank, v_mentor
  from public.csf_admin_assignments
  where member_id = v_head and role = 'principal' and revoked_at is null;

  if v_rank is distinct from 1 then
    raise exception 'ÉCHEC: IN_GOD_I_BELIEVE devrait être rang 1 (obtenu %).', v_rank;
  end if;
  if v_mentor is not null then
    raise exception 'ÉCHEC: la tête de l''arbre ne doit pas avoir de mentor.';
  end if;

  select hierarchy_rank, mentor_id into v_rank, v_mentor
  from public.csf_admin_assignments
  where member_id = v_second and role = 'principal' and revoked_at is null;

  if v_rank is distinct from 2 then
    raise exception 'ÉCHEC: HUIKLOM devrait être rang 2 (obtenu %).', v_rank;
  end if;
  if v_mentor is distinct from v_head then
    raise exception 'ÉCHEC: HUIKLOM devrait être rattaché à IN_GOD_I_BELIEVE.';
  end if;
end $$;

-- Un membre du conseil se rattache au second ADM principal --------------------

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';

select public.csf_grant_role('00000000-0000-0000-0000-000000000003', 'council', null, 'Entrée au conseil');

do $$
declare
  v_rank int;
  v_mentor uuid;
begin
  select hierarchy_rank, mentor_id into v_rank, v_mentor
  from public.csf_admin_assignments
  where member_id = '00000000-0000-0000-0000-000000000003'
    and role = 'council' and revoked_at is null;

  if v_rank is null or v_rank < 3 then
    raise exception 'ÉCHEC: un conseiller doit être classé après les ADM principaux (rang %).', v_rank;
  end if;
  if v_mentor is distinct from '00000000-0000-0000-0000-000000000002' then
    raise exception 'ÉCHEC: un conseiller doit être rattaché à HUIKLOM.';
  end if;
end $$;

-- Un non-membre du conseil ne peut pas devenir ADM de championnat -------------

do $$
declare
  v_champ uuid := (select id from public.csf_championships where slug = 'test-league');
  v_failed boolean := false;
begin
  begin
    perform public.csf_grant_role('00000000-0000-0000-0000-000000000004', 'championship', v_champ, 'Tentative');
  exception when check_violation then
    v_failed := true;
  end;

  if not v_failed then
    raise exception 'ÉCHEC: un non-conseiller a pu devenir ADM de championnat.';
  end if;
end $$;

-- Un conseiller peut devenir ADM de championnat -------------------------------

select public.csf_grant_role(
  '00000000-0000-0000-0000-000000000003', 'championship',
  (select id from public.csf_championships where slug = 'test-league'), 'Gestion du championnat'
);

do $$
declare
  v_count int;
begin
  select count(*) into v_count from public.csf_admin_assignments
  where member_id = '00000000-0000-0000-0000-000000000003'
    and role = 'championship' and revoked_at is null;
  if v_count <> 1 then
    raise exception 'ÉCHEC: la nomination de championnat du conseiller a échoué.';
  end if;
end $$;

-- Participants : ADM principaux uniquement ------------------------------------

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';

do $$
declare
  v_failed boolean := false;
begin
  begin
    perform public.csf_sync_participants(
      '00000000-0000-0000-0000-0000000000aa',
      array['00000000-0000-0000-0000-000000000004']::uuid[]
    );
  exception when insufficient_privilege then
    v_failed := true;
  end;

  if not v_failed then
    raise exception 'ÉCHEC: un ADM de championnat a pu modifier les participants.';
  end if;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';

select public.csf_sync_participants(
  '00000000-0000-0000-0000-0000000000aa',
  array['00000000-0000-0000-0000-000000000004']::uuid[]
);

do $$
declare
  v_count int;
begin
  select count(*) into v_count from public.csf_participations
  where season_id = '00000000-0000-0000-0000-0000000000aa';
  if v_count <> 1 then
    raise exception 'ÉCHEC: l''ADM principal n''a pas pu ajouter un participant.';
  end if;
end $$;

-- Étoile publique -------------------------------------------------------------

do $$
declare
  v_role text;
  v_count int;
begin
  select role into v_role from public.csf_admin_badges
  where member_id = '00000000-0000-0000-0000-000000000001';
  if v_role is distinct from 'principal' then
    raise exception 'ÉCHEC: IN_GOD_I_BELIEVE devrait porter l''étoile principale.';
  end if;

  select role into v_role from public.csf_admin_badges
  where member_id = '00000000-0000-0000-0000-000000000003';
  if v_role is distinct from 'council' then
    raise exception 'ÉCHEC: le conseiller devrait porter l''étoile du conseil.';
  end if;

  select count(*) into v_count from public.csf_admin_badges
  where member_id = '00000000-0000-0000-0000-000000000004';
  if v_count <> 0 then
    raise exception 'ÉCHEC: un simple player ne doit pas porter d''étoile.';
  end if;
end $$;

-- Hiérarchie réservée au conseil ---------------------------------------------

do $$
declare
  v_count int;
  v_failed boolean := false;
begin
  select count(*) into v_count from public.csf_admin_hierarchy();
  if v_count < 3 then
    raise exception 'ÉCHEC: la hiérarchie devrait lister les trois administrateurs (%).', v_count;
  end if;

  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
  begin
    perform * from public.csf_admin_hierarchy();
  exception when insufficient_privilege then
    v_failed := true;
  end;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);

  if not v_failed then
    raise exception 'ÉCHEC: la hiérarchie est accessible à un simple player.';
  end if;
end $$;


-- Plusieurs ADM de championnat sur le même championnat ------------------------

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';

select public.csf_grant_role('00000000-0000-0000-0000-000000000005', 'council', null, 'Entrée au conseil');
select public.csf_grant_role('00000000-0000-0000-0000-000000000006', 'council', null, 'Entrée au conseil');
select public.csf_grant_role(
  '00000000-0000-0000-0000-000000000005', 'championship',
  (select id from public.csf_championships where slug = 'test-league'), 'Co-gestion'
);
select public.csf_grant_role(
  '00000000-0000-0000-0000-000000000006', 'championship',
  (select id from public.csf_championships where slug = 'test-league'), 'Co-gestion'
);

do $$
declare
  v_count int;
begin
  select count(*) into v_count from public.csf_admin_assignments
  where championship_id = (select id from public.csf_championships where slug = 'test-league')
    and role = 'championship' and revoked_at is null;
  if v_count <> 3 then
    raise exception 'ÉCHEC: le championnat devrait compter 3 ADM (obtenu %).', v_count;
  end if;
end $$;

-- Doublon exact : message lisible, pas d'erreur Postgres brute -----------------

do $$
declare
  v_champ uuid := (select id from public.csf_championships where slug = 'test-league');
  v_message text;
begin
  begin
    perform public.csf_grant_role('00000000-0000-0000-0000-000000000005', 'championship', v_champ, 'Doublon');
  exception when unique_violation then
    get stacked diagnostics v_message = message_text;
  end;
  if v_message is null or v_message not like '%déjà ADM de ce championnat%' then
    raise exception 'ÉCHEC: message de doublon de championnat inattendu (%).', coalesce(v_message, 'aucun');
  end if;

  v_message := null;
  begin
    perform public.csf_grant_role('00000000-0000-0000-0000-000000000005', 'council', null, 'Doublon');
  exception when unique_violation then
    get stacked diagnostics v_message = message_text;
  end;
  if v_message is null or v_message not like '%déjà partie du conseil%' then
    raise exception 'ÉCHEC: message de doublon de conseil inattendu (%).', coalesce(v_message, 'aucun');
  end if;
end $$;


-- Signatures des logos : mêmes arguments nommés que le client ----------------

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';

do $$
declare
  v_participation uuid;
  v_asset uuid;
begin
  select id into v_participation from public.csf_participations
  where season_id = '00000000-0000-0000-0000-0000000000aa'
  limit 1;
  if v_participation is null then
    raise exception 'ÉCHEC: participation de test absente.';
  end if;

  v_asset := public.csf_attach_participation_logo(
    p_participation_id => v_participation,
    p_storage_path => 'participations/test/logo.png',
    p_mime_type => 'image/png',
    p_byte_size => 1024,
    p_reason => 'Signature de test'
  );
  if v_asset is null then
    raise exception 'ÉCHEC: le logo de participation n''a pas été enregistré.';
  end if;

  perform public.csf_clear_participation_logo(
    p_participation_id => v_participation,
    p_reason => 'Signature de test'
  );

  if exists (select 1 from public.csf_participations
             where id = v_participation and logo_asset_id is not null) then
    raise exception 'ÉCHEC: le logo de participation n''a pas été retiré.';
  end if;
end $$;

select 'OK — hiérarchie administrative conforme' as resultat;
