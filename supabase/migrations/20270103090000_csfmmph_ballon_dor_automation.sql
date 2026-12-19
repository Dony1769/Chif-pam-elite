-- CSFMMPH — Ballon d'Or : cycle automatique ----------------------------------
--
-- Seul le vote reste manuel. Une fois la saison européenne terminée, l'édition
-- s'ouvre seule avec ses dix nommés ; à l'échéance elle se clôt, se dépouille
-- et publie son lauréat (trophée, Hall of Fame, événement, notification).
--
-- `csf_auto_ballon_dor` est la seule porte d'entrée : elle est réservée au
-- service role, donc jamais appelable par un navigateur. Les RPC manuelles
-- (`csf_open_ballon_dor`, `csf_close_ballon_dor`, `csf_publish_ballon_dor`)
-- restent disponibles comme secours pour un ADM principal.
--
-- Une édition sans aucun bulletin au bout de sept jours est annulée : sans
-- vote il n'y a pas de lauréat, et l'annulation libère l'édition suivante.

begin;

alter table public.csf_ballon_dor_editions
  drop constraint if exists csf_ballon_dor_editions_status_check;
alter table public.csf_ballon_dor_editions
  add constraint csf_ballon_dor_editions_status_check
  check (status in ('draft', 'voting', 'closed', 'published', 'cancelled'));

create or replace function public.csf_auto_ballon_dor(
  p_candidates jsonb default null,
  p_label text default null,
  p_anchor_season_id uuid default null,
  p_days int default 7
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_closed int := 0;
  v_published int := 0;
  v_cancelled int := 0;
  v_opened uuid;
  v_edition public.csf_ballon_dor_editions;
  v_winner uuid;
  v_trophy uuid;
  v_no int;
  v_days int := greatest(1, least(coalesce(p_days, 7), 30));
  v_count int := coalesce(jsonb_array_length(p_candidates), 0);
  v_ready boolean := false;
begin
  -- 1. Clôture des votes échus.
  update public.csf_ballon_dor_editions
     set status = 'closed'
   where status = 'voting' and closes_at <= now();
  get diagnostics v_closed = row_count;

  -- 2. Dépouillement et publication des éditions closes qui ont des bulletins.
  for v_edition in
    select e.* from public.csf_ballon_dor_editions e
     where e.status = 'closed'
       and exists (select 1 from public.csf_ballon_dor_votes v where v.edition_id = e.id)
     order by e.edition_no
  loop
    select t.member_id into v_winner from public.csf_ballon_dor_tally(v_edition.id) t limit 1;
    if v_winner is null then continue; end if;

    update public.csf_ballon_dor_editions
       set status = 'published', winner_member_id = v_winner, published_at = now()
     where id = v_edition.id;

    select t.id into v_trophy from public.csf_trophies t where t.code = 'ballon_dor';
    if v_trophy is not null and v_edition.anchor_season_id is not null then
      insert into public.csf_trophy_awards (trophy_id, season_id, member_id, note)
      values (v_trophy, v_edition.anchor_season_id, v_winner, v_edition.label)
      on conflict (season_id, trophy_id, member_id) do nothing;
    end if;

    insert into public.csf_hall_of_fame (member_id, category, induction_year, justification)
    values (v_winner, 'ballon_dor', extract(year from now())::int, v_edition.label)
    on conflict (member_id, category) do update
      set induction_year = excluded.induction_year,
          justification = excluded.justification;

    insert into public.csf_member_events (member_id, event_type, label, description)
    values (v_winner, 'ballon_dor', 'Ballon d’Or', v_edition.label);

    perform public.csf_notify(v_winner, 'honor', 'Ballon d’Or',
      'Vous remportez le ' || v_edition.label || '.', '/csfmmph/ballon-dor');

    perform public.csf_log_audit('ballon_dor.publish', 'csf_ballon_dor_editions', v_edition.id::text, null,
      jsonb_build_object('winner', v_winner, 'label', v_edition.label, 'automatic', true));

    v_published := v_published + 1;
  end loop;

  -- 3. Annulation des éditions closes restées sans aucun bulletin.
  update public.csf_ballon_dor_editions e
     set status = 'cancelled',
         note = coalesce(e.note || ' ', '') || 'Annulée : aucun bulletin.'
   where e.status = 'closed'
     and e.closes_at <= now() - interval '7 days'
     and not exists (select 1 from public.csf_ballon_dor_votes v where v.edition_id = e.id);
  get diagnostics v_cancelled = row_count;

  -- 4. Ouverture de l'édition suivante : la saison européenne doit être close,
  --    aucune édition ne doit être en cours, et chaque saison de l'édition doit
  --    être terminée (la Ligue des Champions ferme la marche).
  if v_count = 10 and p_anchor_season_id is not null then
    select exists (
      select 1
        from public.csf_seasons anchor
       where anchor.id = p_anchor_season_id
         and anchor.status in ('completed', 'archived')
         and not exists (
           select 1 from public.csf_seasons sibling
            where sibling.edition_no = anchor.edition_no
              and sibling.status not in ('completed', 'archived')
         )
    ) into v_ready;
  end if;

  if v_ready
     and not exists (select 1 from public.csf_ballon_dor_editions where status in ('voting', 'closed'))
     and not exists (select 1 from public.csf_ballon_dor_editions where anchor_season_id = p_anchor_season_id)
  then
    select coalesce(max(e.edition_no), 0) + 1 into v_no from public.csf_ballon_dor_editions e;

    insert into public.csf_ballon_dor_editions
      (edition_no, label, status, anchor_season_id, candidates_frozen_at, opens_at, closes_at, note)
    values (
      v_no,
      coalesce(nullif(btrim(p_label), ''), 'Ballon d’Or ' || v_no),
      'voting', p_anchor_season_id, now(), now(), now() + make_interval(days => v_days),
      'Ouverture automatique.'
    )
    returning id into v_opened;

    insert into public.csf_ballon_dor_candidates
      (edition_id, member_id, seed_rank, seed_rating, seed_matches, seed_coverage)
    select v_opened,
           (item ->> 'memberId')::uuid,
           (item ->> 'rank')::int,
           (item ->> 'rating')::numeric,
           coalesce((item ->> 'matches')::int, 0),
           coalesce((item ->> 'coverage')::numeric, 0)
    from jsonb_array_elements(p_candidates) as item;

    perform public.csf_log_audit('ballon_dor.open', 'csf_ballon_dor_editions', v_opened::text, null,
      jsonb_build_object('label', p_label, 'days', v_days, 'candidates', v_count, 'automatic', true));
  end if;

  return jsonb_build_object(
    'closed', v_closed,
    'published', v_published,
    'cancelled', v_cancelled,
    'opened', v_opened
  );
end;
$$;

revoke all on function public.csf_auto_ballon_dor(jsonb, text, uuid, int) from public, anon, authenticated;
grant execute on function public.csf_auto_ballon_dor(jsonb, text, uuid, int) to service_role;

commit;
