-- CSFMMPH — palmarès historique : titres gagnés avant la plateforme.
--
-- La communauté a existé avant les saisons enregistrées. Un titre ancien n'a
-- ni saison ni participation : il se rattache au membre et au championnat, avec
-- un nombre de titres (le même joueur peut avoir gagné trois fois). Les ADM
-- principaux le saisissent depuis l'administration, chaque écriture est auditée.

begin;

-- Le catalogue n'est rempli qu'à la clôture d'une saison : sans lui, aucune
-- distinction historique ne serait saisissable. On l'amorce ici et on ajoute
-- les deux catégories utiles au patrimoine.
select public.csf_ensure_trophy_catalog();

insert into public.csf_trophies (code, name, description, category) values
  ('mvp', 'Meilleur joueur', 'Joueur le plus marquant de la saison.', 'mvp'),
  ('revelation', 'Révélation', 'Révélation de la saison.', 'revelation')
on conflict (code) do nothing;

create table if not exists public.csf_legacy_honours (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.csf_members (id) on delete cascade,
  championship_id uuid not null references public.csf_championships (id) on delete restrict,
  trophy_id uuid not null references public.csf_trophies (id) on delete restrict,
  titles_count int not null default 1 check (titles_count between 1 and 99),
  period_label text,
  note text,
  created_by uuid references public.csf_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint csf_legacy_honours_unique unique (member_id, championship_id, trophy_id)
);

create index if not exists csf_legacy_honours_member_idx
  on public.csf_legacy_honours (member_id);
create index if not exists csf_legacy_honours_championship_idx
  on public.csf_legacy_honours (championship_id);

alter table public.csf_legacy_honours enable row level security;

drop policy if exists csf_legacy_honours_read on public.csf_legacy_honours;
create policy csf_legacy_honours_read on public.csf_legacy_honours
  for select to anon, authenticated using (true);

revoke all on table public.csf_legacy_honours from anon, authenticated;
grant select on table public.csf_legacy_honours to anon, authenticated;

-- Saisie ---------------------------------------------------------------------

create or replace function public.csf_set_legacy_honour(
  p_member_id uuid,
  p_championship_id uuid,
  p_trophy_code text,
  p_titles_count int default 1,
  p_period_label text default null,
  p_note text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_trophy public.csf_trophies;
  v_id uuid;
  v_before jsonb;
  v_after jsonb;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: palmarès historique réservé aux ADM principaux.'
      using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.csf_members m where m.id = p_member_id) then
    raise exception 'CSFMMPH: player introuvable.' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.csf_championships c where c.id = p_championship_id) then
    raise exception 'CSFMMPH: championnat introuvable.' using errcode = 'no_data_found';
  end if;

  select * into v_trophy from public.csf_trophies t where t.code = btrim(coalesce(p_trophy_code, ''));
  if v_trophy.id is null then
    raise exception 'CSFMMPH: distinction inconnue (%).', p_trophy_code using errcode = 'no_data_found';
  end if;
  if p_titles_count is null or p_titles_count < 1 or p_titles_count > 99 then
    raise exception 'CSFMMPH: nombre de titres invalide.' using errcode = 'check_violation';
  end if;

  select to_jsonb(h) into v_before
  from public.csf_legacy_honours h
  where h.member_id = p_member_id
    and h.championship_id = p_championship_id
    and h.trophy_id = v_trophy.id;

  insert into public.csf_legacy_honours
    (member_id, championship_id, trophy_id, titles_count, period_label, note, created_by)
  values (
    p_member_id, p_championship_id, v_trophy.id, p_titles_count,
    nullif(btrim(coalesce(p_period_label, '')), ''),
    nullif(btrim(coalesce(p_note, '')), ''),
    (select auth.uid())
  )
  on conflict (member_id, championship_id, trophy_id) do update
    set titles_count = excluded.titles_count,
        period_label = excluded.period_label,
        note = excluded.note,
        updated_at = now()
  returning id into v_id;

  select to_jsonb(h) into v_after from public.csf_legacy_honours h where h.id = v_id;

  perform public.csf_log_audit(
    'legacy_honour.set', 'csf_legacy_honours', v_id::text, v_before, v_after, null);

  return v_id;
end;
$$;

revoke all on function public.csf_set_legacy_honour(uuid, uuid, text, int, text, text) from public, anon;
grant execute on function public.csf_set_legacy_honour(uuid, uuid, text, int, text, text) to authenticated;

create or replace function public.csf_remove_legacy_honour(p_honour_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_row public.csf_legacy_honours;
begin
  if not public.csf_is_principal() then
    raise exception 'CSFMMPH: palmarès historique réservé aux ADM principaux.'
      using errcode = 'insufficient_privilege';
  end if;

  delete from public.csf_legacy_honours where id = p_honour_id returning * into v_row;
  if v_row.id is null then
    raise exception 'CSFMMPH: titre historique introuvable.' using errcode = 'no_data_found';
  end if;

  perform public.csf_log_audit(
    'legacy_honour.remove', 'csf_legacy_honours', p_honour_id::text,
    to_jsonb(v_row), null, null);
end;
$$;

revoke all on function public.csf_remove_legacy_honour(uuid) from public, anon;
grant execute on function public.csf_remove_legacy_honour(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
