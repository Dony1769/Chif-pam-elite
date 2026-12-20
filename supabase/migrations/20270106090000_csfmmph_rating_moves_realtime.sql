-- Les mouvements du classement doivent apparaître au moment où un résultat est
-- saisi, sans attendre le sondage de secours. On publie donc les tables qui
-- portent le résultat (et son état) sur le canal temps réel.
--
-- Lecture publique déjà couverte par `csf_results_read_anon` / `csf_matches_read_anon` :
-- le temps réel respecte la RLS, rien de plus n'est exposé.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'csf_match_results'
    ) then
      alter publication supabase_realtime add table public.csf_match_results;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'csf_matches'
    ) then
      alter publication supabase_realtime add table public.csf_matches;
    end if;
  end if;
end $$;
