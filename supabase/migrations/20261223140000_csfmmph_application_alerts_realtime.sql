-- CSFMMPH — alertes de candidature en temps réel.
--
-- Les ADM principaux voient chaque nouvelle candidature en superposition.
-- La table est publiée dans Realtime quand la publication Supabase existe et
-- que le rôle de migration peut la modifier. Sinon (PostgreSQL nu, droits
-- insuffisants) la migration continue : l'interface retombe sur son sondage
-- de secours et la fonctionnalité reste complète.

begin;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'csf_season_applications'
     ) then
    begin
      alter publication supabase_realtime add table public.csf_season_applications;
    exception
      when others then
        raise notice 'CSFMMPH: publication Realtime non modifiable (%), sondage de secours activé.', sqlerrm;
    end;
  end if;
end $$;

commit;
