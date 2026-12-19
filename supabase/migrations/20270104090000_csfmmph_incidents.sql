-- Journal des incidents serveur de la plateforme.
--
-- Un rendu authentifié enchaîne les allers-retours Supabase ; quand l'un d'eux
-- échoue, Next.js renvoie une page d'incident dont la référence (digest) ne dit
-- rien. Cette table reçoit le message réel, écrit par le service role seul.

create table if not exists public.csf_incidents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  scope text not null,
  message text not null,
  stack text,
  context jsonb
);

comment on table public.csf_incidents is
  'Incidents serveur CSFMMPH (lecture réservée au service role).';

create index if not exists csf_incidents_created_at_idx
  on public.csf_incidents (created_at desc);

alter table public.csf_incidents enable row level security;

revoke all on public.csf_incidents from anon, authenticated;
grant select, insert, delete on public.csf_incidents to service_role;
